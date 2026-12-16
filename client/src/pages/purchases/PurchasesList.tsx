import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ShoppingCart,
  Search,
  Barcode,
  Camera,
  Plus,
  Building2,
  Calendar,
  Package,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  X,
  Check,
  Download,
  Printer,
  RotateCcw,
  Eye,
  Pencil,
  Trash2,
} from 'lucide-react';
import { api } from '../../services/api';
import { getPrintableLogoUrl } from '../../utils/printLogo';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { exportToExcel, exportToPdf, formatExportDate } from '../../utils/exports';
import { SearchableSelect } from '../../components/common/SearchableSelect';
import { PurchaseReturnsList } from '../invoices/InvoiceReturns';
import { WhatsappDocumentSendButton } from '../../components/common/WhatsappDocumentSendButton';

export const mergeDuplicatePurchaseRows = (rows: any[]) => {
  const merged: any[] = [];
  const rowTotal = (row: any) => {
    const total = Number(row.total);
    return Number.isFinite(total)
      ? total
      : (Number(row.unitPrice) || 0) * (Number(row.quantity) || 0);
  };

  rows.forEach((row) => {
    if (!row.itemId) {
      merged.push(row);
      return;
    }

    const rowWithoutExpiry = { ...row };
    delete rowWithoutExpiry.expiresAt;
    const existingIndex = merged.findIndex((entry) => entry.itemId === row.itemId);
    if (existingIndex === -1) {
      merged.push({ ...rowWithoutExpiry });
      return;
    }

    const quantity = (Number(merged[existingIndex].quantity) || 0) + (Number(row.quantity) || 0);
    const total = rowTotal(merged[existingIndex]) + rowTotal(row);
    const roundedTotal = Math.round((total + Number.EPSILON) * 100) / 100;
    merged[existingIndex] = {
      ...merged[existingIndex],
      quantity,
      total: roundedTotal,
      unitPrice: quantity > 0 ? roundedTotal / quantity : 0,
    };
  });

  return merged;
};

const escapePrintText = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
  })[character] || character);

const printPurchaseReceipt = (supplierName: string, warehouseName: string, items: any[], company: any = {}) => {
  const validItems = items.filter((item) => item.itemId && Number(item.quantity) > 0);
  const companyName = company.name || 'مركز الأصلي لصيانة السيارات وقطع الغيار';
  const logoUrl = getPrintableLogoUrl(company.logoUrl);
  const printWindow = window.open('', '_blank');
  if (!printWindow) return false;
  printWindow.document.open();
  printWindow.document.write(`<!doctype html>
    <html lang="ar" dir="rtl">
      <head>
        <meta charset="utf-8">
        <title>إذن استلام بضاعة</title>
        <style>
          body { font-family: Arial, sans-serif; max-width: 210mm; margin: 20px auto; color: #111827; }
          header { text-align: center; border-bottom: 2px solid #111827; padding-bottom: 12px; }
          .company-logo { max-width: 90px; max-height: 70px; object-fit: contain; margin-bottom: 6px; }
          .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 18px 0; }
          .meta div { border: 1px solid #d1d5db; border-radius: 8px; padding: 10px; }
          table { width: 100%; border-collapse: collapse; }
          th, td { border: 1px solid #d1d5db; padding: 8px; text-align: right; }
          th { background: #f3f4f6; }
          .quantity { text-align: center; font-weight: bold; font-family: monospace; }
          footer { margin-top: 28px; display: grid; grid-template-columns: 1fr 1fr; gap: 40px; }
          .sign { border-top: 1px solid #374151; text-align: center; padding-top: 8px; }
          @media print { body { margin: 8mm; } }
        </style>
      </head>
      <body>
        <header>
          ${logoUrl ? `<img class="company-logo" src="${escapePrintText(logoUrl)}" alt="شعار المنشأة">` : ''}
          <h1>${escapePrintText(companyName)}</h1>
          <h2>إذن استلام بضاعة</h2>
          <div>تاريخ الاستلام: ${escapePrintText(new Date().toLocaleDateString('ar-EG'))}</div>
        </header>
        <section class="meta">
          <div><strong>المورد:</strong> ${escapePrintText(supplierName || '-')}</div>
          <div><strong>المستودع:</strong> ${escapePrintText(warehouseName || '-')}</div>
        </section>
        <table>
          <thead><tr><th style="width:60px">م</th><th>الصنف</th><th style="width:100px">الكمية المستلمة</th><th style="width:150px">ملاحظات الاستلام</th></tr></thead>
          <tbody>
            ${validItems.map((row, index) => `
              <tr>
                <td class="quantity">${index + 1}</td>
                <td>${escapePrintText(row.nameAr || row.itemName || '-')}</td>
                <td class="quantity">${escapePrintText(row.quantity)}</td>
                <td></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        <footer><div class="sign">توقيع المستلم</div><div class="sign">توقيع مندوب المورد</div></footer>
        <script>window.addEventListener('load', () => setTimeout(() => window.print(), 200));</script>
      </body>
    </html>`);
  printWindow.document.close();
  return true;
};

export const PurchasesList: React.FC = () => {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [purchaseRequests, setPurchaseRequests] = useState<any[]>([]);
  const [editingPurchaseRequest, setEditingPurchaseRequest] = useState<any>(null);
  const [purchaseRequestEditSupplierId, setPurchaseRequestEditSupplierId] = useState('');
  const [purchaseRequestEditReason, setPurchaseRequestEditReason] = useState('');
  const [purchaseRequestEditItems, setPurchaseRequestEditItems] = useState<any[]>([]);
  const [savingPurchaseRequest, setSavingPurchaseRequest] = useState(false);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [units, setUnits] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedInvoiceId, setExpandedInvoiceId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [shortageModalOpen, setShortageModalOpen] = useState(false);
  const [shortageQuantities, setShortageQuantities] = useState<Record<string, number>>({});
  const [shortageSelectedItems, setShortageSelectedItems] = useState<Record<string, boolean>>({});
  const [shortageSubmitting, setShortageSubmitting] = useState(false);
  const [shortageSearchQuery, setShortageSearchQuery] = useState('');
  const [shortageSupplierId, setShortageSupplierId] = useState('');
  const [shortageSupplierValue, setShortageSupplierValue] = useState('');
  const [shortageWarehouseId, setShortageWarehouseId] = useState('');
  const [shortageWarehouseValue, setShortageWarehouseValue] = useState('');
  const [priceHistory, setPriceHistory] = useState<any>(null);
  const [priceHistoryLoading, setPriceHistoryLoading] = useState(false);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [cameraScannerOpen, setCameraScannerOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');

  // New Invoice Form
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [selectedSupplierName, setSelectedSupplierName] = useState('');
  const [selectedWarehouseId, setSelectedWarehouseId] = useState('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CREDIT');
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [invoiceItems, setInvoiceItems] = useState<any[]>([
    { itemId: '', quantity: 10, unitPrice: 0, total: 0 },
  ]);
  const [autoFocusItemRow, setAutoFocusItemRow] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerControlsRef = useRef<{ stop: () => void } | null>(null);
  const barcodeReadRef = useRef(false);

  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { success, error } = useToast();
  const { user } = useAuth();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [invRes, supRes, whRes, itRes, requestRes, catRes, unitRes] = await Promise.all([
        api.getPurchaseInvoices(),
        api.getSuppliers(),
        api.getWarehouses(),
        api.getItems(),
        api.getPurchaseRequests(),
        api.getCategories(),
        api.getUnits(),
      ]);
      setInvoices(invRes.data);
      setSuppliers(supRes.data);
      setWarehouses(whRes.data);
      setItems(itRes.data);
      setPurchaseRequests(requestRes.data);
      setCategories(catRes.data);
      setUnits(unitRes.data);
      setSelectedWarehouseId((current) =>
        whRes.data.some((warehouse: any) => warehouse.id === current)
          ? current
          : whRes.data[0]?.id || '',
      );
    } catch (err) {
      console.error(err);
      error(err instanceof Error ? err.message : 'تعذر تحميل بيانات المشتريات');
    } finally {
      setLoading(false);
    }
  }, [error]);

  useEffect(() => {
    if (searchParams.get('tab') !== 'returns') void loadData();
    if (searchParams.get('action') === 'new') {
      setModalOpen(true);
    }
  }, [loadData, searchParams]);

  useEffect(() => {
    if (!loading && searchParams.get('tab') === 'shortages') {
      document.getElementById('purchase-shortage-requests')?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [loading, searchParams]);

  const startEditingPurchaseRequest = (request: any) => {
    if (request.status !== 'PENDING' || request.supplierResponse) {
      error('لا يمكن تعديل طلب سجّل المورد ردًا عليه أو تغيّرت حالته');
      return;
    }
    setEditingPurchaseRequest(request);
    setPurchaseRequestEditSupplierId(request.supplierId || '');
    setPurchaseRequestEditReason(request.reason || '');
    setPurchaseRequestEditItems((request.items || []).map((row: any) => ({
      itemId: row.itemId || row.item?.id || '',
      quantity: Number(row.quantity) || 1,
      estimatedPrice: Number(row.estimatedPrice) || 0,
      notes: row.notes || '',
    })));
  };

  const updatePurchaseRequestItem = (index: number, patch: Record<string, unknown>) => {
    setPurchaseRequestEditItems((current) => current.map((row, rowIndex) =>
      rowIndex === index ? { ...row, ...patch } : row,
    ));
  };

  const savePurchaseRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingPurchaseRequest) return;
    if (!purchaseRequestEditSupplierId || !purchaseRequestEditItems.length
      || purchaseRequestEditItems.some((row) => !row.itemId
        || !Number.isSafeInteger(Number(row.quantity)) || Number(row.quantity) < 1
        || !Number.isFinite(Number(row.estimatedPrice)) || Number(row.estimatedPrice) < 0)) {
      error('حدد المورد وأكمل الأصناف والكميات الصحيحة');
      return;
    }
    const itemIds = purchaseRequestEditItems.map((row) => row.itemId);
    if (new Set(itemIds).size !== itemIds.length) {
      error('لا تكرر الصنف نفسه في الطلب؛ اجمع الكمية في سطر واحد');
      return;
    }

    setSavingPurchaseRequest(true);
    try {
      const updated = await api.updatePurchaseRequest(editingPurchaseRequest.id, {
        supplierId: purchaseRequestEditSupplierId,
        reason: purchaseRequestEditReason,
        items: purchaseRequestEditItems,
      });
      setEditingPurchaseRequest(null);
      success(updated.whatsappNotification?.queued
        ? 'تم تحديث الطلب وإضافته إلى قائمة إرسال WhatsApp'
        : 'تم تحديث طلب النواقص');
      await loadData();
    } catch (requestError: any) {
      error(requestError.message || 'تعذر تعديل طلب النواقص');
    } finally {
      setSavingPurchaseRequest(false);
    }
  };

  const cancelShortageRequest = async (request: any) => {
    if (!window.confirm(`هل تريد إلغاء طلب النواقص ${request.requestNumber}؟ سيبقى محفوظًا في السجل.`)) return;
    try {
      await api.cancelPurchaseRequest(request.id);
      success('تم إلغاء طلب النواقص وإبطال رابط المورد');
      await loadData();
    } catch (requestError: any) {
      error(requestError.message || 'تعذر إلغاء طلب النواقص');
    }
  };

  const handleAddItemRow = () => {
    setAutoFocusItemRow(invoiceItems.length);
    setInvoiceItems((prev) => [...prev, { itemId: '', quantity: 1, unitPrice: 0, total: 0 }]);
  };

  const handleCustomItem = async (idx: number, name: string) => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    const existing = items.find((item) =>
      item.nameAr.trim().toLocaleLowerCase() === trimmedName.toLocaleLowerCase());
    if (existing) {
      handleExistingItemChange(idx, existing.id);
      return;
    }
    if (!categories.length || !units.length) {
      error('يلزم وجود تصنيف ووحدة على الأقل لإنشاء صنف جديد');
      return;
    }
    try {
      const response = await api.createItem({
        nameAr: trimmedName,
        nameEn: trimmedName,
        categoryId: categories[0].id,
        unitId: units[0].id,
        purchasePrice: 0,
        sellPrice: 0,
        initialWarehouseId: selectedWarehouseId || undefined,
        initialStock: 0,
      });
      const item = response.data;
      setItems((current) => [item, ...current]);
      setInvoiceItems((current) => {
        const next = current.map((row, rowIndex) =>
          rowIndex === idx
            ? {
              ...row,
              itemId: item.id,
              unitPrice: Number(item.purchasePrice) || 0,
              total: (Number(item.purchasePrice) || 0) * (Number(row.quantity) || 0),
            }
            : row
        );
        if (idx === current.length - 1) {
          next.push({ itemId: '', quantity: 1, unitPrice: 0, total: 0 });
        }
        return next;
      });
      if (idx === invoiceItems.length - 1) setAutoFocusItemRow(idx + 1);
      success(`تمت إضافة الصنف ${item.nameAr}`);
    } catch (err: any) {
      error(err.message || 'تعذر إضافة الصنف');
    }
  };

  const handleRemoveItemRow = (idx: number) => {
    setInvoiceItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleItemChange = (idx: number, field: string, val: any) => {
    setInvoiceItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        if (field === 'itemId') {
          const found = items.find((it) => it.id === val);
          const unitPrice = found ? Number(found.purchasePrice) || 0 : row.unitPrice;
          return {
            ...row,
            itemId: val,
            unitPrice,
            total: Math.round((unitPrice * (Number(row.quantity) || 0) + Number.EPSILON) * 100) / 100,
          };
        }
        if (field === 'total') {
          const total = Math.round(((Number(val) || 0) + Number.EPSILON) * 100) / 100;
          const quantity = Number(row.quantity) || 0;
          return { ...row, total: val, unitPrice: quantity > 0 ? total / quantity : 0 };
        }
        if (field === 'quantity') {
          const quantity = Number(val) || 1;
          const unitPrice = Number(row.unitPrice) || 0;
          return {
            ...row,
            quantity,
            total: Math.round((unitPrice * quantity + Number.EPSILON) * 100) / 100,
          };
        }
        if (field === 'unitPrice') {
          const unitPrice = Number(val) || 0;
          return {
            ...row,
            unitPrice,
            total: Math.round((unitPrice * (Number(row.quantity) || 0) + Number.EPSILON) * 100) / 100,
          };
        }
        return { ...row, [field]: val };
      })
    );
  };

  const handleSupplierChange = (value: string) => {
    if (suppliers.some((supplier) => supplier.id === value)) {
      setSelectedSupplierId(value);
      setSelectedSupplierName(suppliers.find((supplier) => supplier.id === value)?.name || '');
      return;
    }
    setSelectedSupplierId('');
    setSelectedSupplierName(value);
  };

  const handleSupplierSearchBlur = (query: string) => {
    if (!query) {
      setSelectedSupplierName('');
      setSelectedSupplierId('');
      return;
    }
    const normalizedQuery = query.toLocaleLowerCase();
    const matchingSupplier = suppliers.find(
      (supplier) => supplier.name.trim().toLocaleLowerCase() === normalizedQuery,
    );
    if (matchingSupplier) {
      setSelectedSupplierId(matchingSupplier.id);
      setSelectedSupplierName(matchingSupplier.name);
    } else {
      setSelectedSupplierId('');
      setSelectedSupplierName(query.trim());
    }
  };

  const handleCustomSupplier = async (name: string) => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    const existing = suppliers.find((supplier) =>
      supplier.name.trim().toLocaleLowerCase() === trimmedName.toLocaleLowerCase());
    if (existing) {
      setSelectedSupplierId(existing.id);
      setSelectedSupplierName(existing.name);
      return;
    }
    try {
      const response = await api.createSupplier({
        name: trimmedName,
        active: true,
      });
      const supplier = response.data || response;
      setSuppliers((current) => [supplier, ...current]);
      setSelectedSupplierId(supplier.id);
      setSelectedSupplierName(supplier.name);
      success(`تمت إضافة المورد ${supplier.name}`);
    } catch (err: any) {
      error(err.message || 'تعذر إضافة المورد');
    }
  };

  const handleExistingItemChange = (idx: number, value: string) => {
    const existing = items.find((item) => item.id === value);
    if (!existing) {
      handleItemChange(idx, 'itemId', value);
      return;
    }
    setInvoiceItems((current) => {
      const existingRowIndex = current.findIndex((row) =>
        row.itemId === existing.id && row !== current[idx],
      );

      if (existingRowIndex !== -1) {
        const quantity = (Number(current[existingRowIndex].quantity) || 0)
          + (Number(current[idx].quantity) || 0);
        const total = Math.round((
          (Number(current[existingRowIndex].total) || 0)
          + (Number(current[idx].total) || 0)
          + Number.EPSILON
        ) * 100) / 100;
        const next = current
          .map((row, rowIndex) => rowIndex === existingRowIndex
            ? {
              ...row,
              itemId: existing.id,
              quantity,
              total,
              unitPrice: quantity > 0 ? total / quantity : 0,
            }
            : row)
          .filter((_, rowIndex) => rowIndex !== idx);

        setAutoFocusItemRow(next.length > 0 ? next.findIndex((row) => !row.itemId) : null);
        if (next.every((row) => row.itemId)) {
          next.push({ itemId: '', quantity: 1, unitPrice: 0, total: 0 });
          setAutoFocusItemRow(next.length - 1);
        }
        return next;
      }

      const next = current.map((row, rowIndex) =>
        rowIndex === idx
          ? {
            ...row,
            itemId: existing.id,
            unitPrice: Number(existing.purchasePrice) || 0,
            total: (Number(existing.purchasePrice) || 0) * (Number(row.quantity) || 0),
          }
          : row,
      );
      if (idx === current.length - 1) {
        next.push({ itemId: '', quantity: 1, unitPrice: 0, total: 0 });
        setAutoFocusItemRow(next.length - 1);
      }
      return next;
    });
  };

  const handleBarcodeValue = useCallback(async (value: string) => {
    const code = value.trim();
    if (!code) return;

    try {
      const item = await api.lookupItemByBarcode(code);
      setInvoiceItems((current) => {
        const existingRow = current.find((row) => row.itemId === item.id);
        if (existingRow) {
          return current.map((row) =>
            row.itemId === item.id
              ? {
                ...row,
                quantity: (Number(row.quantity) || 0) + 1,
                total: Math.round(((Number(row.total) || 0) + (Number(row.unitPrice) || 0) + Number.EPSILON) * 100) / 100,
              }
              : row,
          );
        }

        const emptyRowIndex = current.findIndex((row) => !row.itemId);
        const newRow = {
          itemId: item.id,
          quantity: 1,
          unitPrice: Number(item.purchasePrice) || 0,
          total: Number(item.purchasePrice) || 0,
        };
        if (emptyRowIndex === -1) return [...current, newRow];
        return current.map((row, index) => index === emptyRowIndex ? newRow : row);
      });
      setBarcodeInput('');
      success(`تمت إضافة ${item.nameAr} إلى الفاتورة`);
    } catch (err: any) {
      error(err.message || 'لم يتم العثور على صنف بهذا الباركود أو كود SKU');
    }
  }, [error, success]);

  useEffect(() => {
    if (!cameraScannerOpen || !videoRef.current) return;

    let cancelled = false;
    barcodeReadRef.current = false;
    setCameraError('');
    const reader = new BrowserMultiFormatReader();

    reader.decodeFromConstraints(
      { video: { facingMode: { ideal: 'environment' } } },
      videoRef.current,
      (result, _scanError, controls) => {
        if (cancelled || !result || barcodeReadRef.current) return;
        barcodeReadRef.current = true;
        controls.stop();
        scannerControlsRef.current = null;
        setCameraScannerOpen(false);
        void handleBarcodeValue(result.getText());
      },
    ).then((controls) => {
      if (cancelled) {
        controls.stop();
      } else {
        scannerControlsRef.current = controls;
      }
    }).catch((scanError: unknown) => {
      if (!cancelled) {
        setCameraError(
          scanError instanceof Error
            ? scanError.message
            : 'تعذر تشغيل الكاميرا. تحقق من السماح باستخدامها ومن اتصال آمن (HTTPS).',
        );
      }
    });

    return () => {
      cancelled = true;
      scannerControlsRef.current?.stop();
      scannerControlsRef.current = null;
    };
  }, [cameraScannerOpen, handleBarcodeValue]);

  const closeCameraScanner = () => {
    scannerControlsRef.current?.stop();
    scannerControlsRef.current = null;
    setCameraScannerOpen(false);
  };

  const closeInvoiceModal = () => {
    closeCameraScanner();
    setModalOpen(false);
  };

  const openInvoiceModal = () => {
    setSelectedSupplierId('');
    setSelectedSupplierName('');
    setSupplierInvoiceNo('');
    setPaymentMethod('CREDIT');
    setPaidAmount(0);
    setInvoiceItems([{ itemId: '', quantity: 10, unitPrice: 0, total: 0 }]);
    setModalOpen(true);
  };

  const handlePrintReceipt = () => {
    if (!selectedSupplierName.trim() && !selectedSupplierId) {
      error('اختر المورد أولاً قبل طباعة إذن الاستلام');
      return;
    }
    const receiptItems = invoiceItems.map((row) => {
      const item = items.find((entry) => entry.id === row.itemId);
      return {
        ...row,
        nameAr: item?.nameAr || '',
      };
    }).filter((row) => row.itemId && Number(row.quantity) > 0);
    if (receiptItems.length === 0) {
      error('أضف صنفًا وكمية صحيحة قبل طباعة إذن الاستلام');
      return;
    }
    const supplierName = selectedSupplierName.trim()
      || suppliers.find((supplier) => supplier.id === selectedSupplierId)?.name
      || '';
    const warehouseName = warehouses.find((warehouse) => warehouse.id === selectedWarehouseId)?.name
      || '';
    let company: any = {};
    try {
      const cachedCompany = JSON.parse(localStorage.getItem('alasly-print-company') || '{}');
      company = cachedCompany;
    } catch {
      // Keep the default company name if no cached company settings exist.
    }
    if (!printPurchaseReceipt(supplierName, warehouseName, receiptItems, company)) {
      error('يرجى السماح بالنوافذ المنبثقة لطباعة إذن الاستلام');
    }
  };

  const subtotal = Math.round((
    invoiceItems.reduce((sum, item) => sum + (Number(item.total) || 0), 0) + Number.EPSILON
  ) * 100) / 100;
  const grandTotal = subtotal;

  const handleSaveInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!selectedSupplierId && !selectedSupplierName.trim()) || invoiceItems.length === 0) {
      error('يرجى اختيار المورد وإضافة الأصناف');
      return;
    }

    const validItems = mergeDuplicatePurchaseRows(
      invoiceItems.filter((i) => i.itemId && i.quantity > 0),
    );
    if (validItems.length === 0) {
      error('يرجى اختيار صنف صالح وكمية صحيحة');
      return;
    }

    setSubmitting(true);
    try {
      let supplierId = selectedSupplierId;
      if (!supplierId && selectedSupplierName.trim()) {
        const existing = suppliers.find((supplier) =>
          supplier.name.trim().toLocaleLowerCase() === selectedSupplierName.trim().toLocaleLowerCase());
        if (existing) {
          supplierId = existing.id;
        } else {
          const supplierResponse = await api.createSupplier({
            name: selectedSupplierName.trim(),
            active: true,
          });
          const supplier = supplierResponse.data || supplierResponse;
          supplierId = supplier.id;
          setSuppliers((current) => [supplier, ...current]);
        }
      }
      const createdInvoice = await api.createPurchaseInvoice({
        supplierId,
        supplierInvoiceNumber: supplierInvoiceNo,
        paymentMethod,
        paidAmount,
        items: validItems,
      });

      success(`تم حفظ الفاتورة ${createdInvoice.invoiceNumber} كمسودة؛ المخزون والحسابات لن يتغيرا قبل اعتماد مستخدم آخر`);
      setModalOpen(false);
      setSelectedSupplierId('');
      setSelectedSupplierName('');
      setInvoiceItems([{ itemId: '', quantity: 10, unitPrice: 0, total: 0 }]);
      setSupplierInvoiceNo('');
      setPaymentMethod('CREDIT');
      setPaidAmount(0);
      loadData();
    } catch (err: any) {
      error(err.message || 'فشل اعتماد فاتورة المشتريات');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveInvoice = async (invoiceId: string) => {
    try {
      const approvedInvoice = await api.approvePurchaseInvoice(invoiceId);
      success(`تم اعتماد الفاتورة ${approvedInvoice.invoiceNumber} وتحديث المخزون والحسابات`);
      if (approvedInvoice.whatsappNotification?.sent) {
        success('تم إرسال نسخة PDF للمورد عبر واتساب');
      } else if (approvedInvoice.whatsappNotification?.queued) {
        success('تمت إضافة نسخة الفاتورة إلى قائمة إرسال WhatsApp');
      } else if (approvedInvoice.whatsappNotification?.error) {
        error(`تعذر إرسال فاتورة المورد عبر واتساب: ${approvedInvoice.whatsappNotification.error}`);
      }
      setExpandedInvoiceId(null);
      await loadData();
    } catch (err: any) {
      error(err.message || 'تعذر اعتماد فاتورة المشتريات');
    }
  };

  const handleRejectInvoice = async (invoiceId: string) => {
    const reason = window.prompt('اكتب سبب رفض فاتورة المشتريات');
    if (!reason?.trim()) return;
    try {
      await api.rejectPurchaseInvoice(invoiceId, reason.trim());
      success('تم رفض الفاتورة دون التأثير على المخزون أو الحسابات');
      setExpandedInvoiceId(null);
      await loadData();
    } catch (err: any) {
      error(err.message || 'تعذر رفض فاتورة المشتريات');
    }
  };

  const lowStockItems = items.filter((item) =>
    item.isLowStock || (Number(item.totalQuantity) || 0) <= (Number(item.minStock) || 0),
  );
  const normalizedShortageSearch = shortageSearchQuery.trim().toLocaleLowerCase();
  const shortageItems = lowStockItems.filter((item) =>
    !normalizedShortageSearch
    || `${item.nameAr || ''} ${item.nameEn || ''} ${item.sku || ''} ${item.barcode || ''} ${item.partNumber || ''} ${item.manufacturer || ''}`
      .toLocaleLowerCase()
      .includes(normalizedShortageSearch),
  );

  const shortageRequestsBySupplier = new Map<string, { name: string; requests: any[] }>();
  purchaseRequests
    .filter((request) => (request.requestType || 'SHORTAGE') === 'SHORTAGE')
    .forEach((request) => {
      const supplierId = request.supplier?.id || 'unassigned';
      const group = shortageRequestsBySupplier.get(supplierId);
      if (group) {
        group.requests.push(request);
      } else {
        shortageRequestsBySupplier.set(supplierId, {
          name: request.supplier?.name || 'مورد غير محدد',
          requests: [request],
        });
      }
    });

  const openShortageRequest = () => {
    setShortageQuantities(Object.fromEntries(lowStockItems.map((item) => [
      item.id,
      0,
    ])));
    setShortageSelectedItems({});
    setShortageSearchQuery('');
    setShortageSupplierId('');
    setShortageSupplierValue('');
    setShortageWarehouseId('');
    setShortageWarehouseValue('');
    setShortageModalOpen(true);
  };

  const handleShortageSupplierChange = (value: string) => {
    const matchingSupplier = suppliers.find((supplier) =>
      supplier.id === value
      || supplier.name.trim().toLocaleLowerCase() === value.trim().toLocaleLowerCase(),
    );
    if (matchingSupplier) {
      setShortageSupplierId(matchingSupplier.id);
      setShortageSupplierValue(matchingSupplier.id);
    } else {
      setShortageSupplierId('');
      setShortageSupplierValue(value);
    }
  };

  const handleCustomShortageSupplier = async (name: string) => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    const existing = suppliers.find((supplier) =>
      supplier.name.trim().toLocaleLowerCase() === trimmedName.toLocaleLowerCase(),
    );
    if (existing) {
      setShortageSupplierId(existing.id);
      setShortageSupplierValue(existing.id);
      return;
    }
    try {
      const response = await api.createSupplier({ name: trimmedName, active: true });
      const supplier = response.data || response;
      setSuppliers((current) => [supplier, ...current]);
      setShortageSupplierId(supplier.id);
      setShortageSupplierValue(supplier.id);
      success(`تمت إضافة المورد ${supplier.name}`);
    } catch (err: any) {
      error(err.message || 'تعذر إضافة المورد');
    }
  };

  const handleShortageWarehouseChange = (value: string) => {
    const matchingWarehouse = warehouses.find((warehouse) =>
      warehouse.id === value
      || warehouse.name.trim().toLocaleLowerCase() === value.trim().toLocaleLowerCase(),
    );
    if (matchingWarehouse) {
      setShortageWarehouseId(matchingWarehouse.id);
      setShortageWarehouseValue(matchingWarehouse.id);
    } else {
      setShortageWarehouseId('');
      setShortageWarehouseValue(value);
    }
  };

  const handleCustomShortageWarehouse = async (name: string) => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    const existing = warehouses.find((warehouse) =>
      warehouse.name.trim().toLocaleLowerCase() === trimmedName.toLocaleLowerCase(),
    );
    if (existing) {
      setShortageWarehouseId(existing.id);
      setShortageWarehouseValue(existing.id);
      return;
    }
    try {
      const response = await api.createWarehouse({
        name: trimmedName,
        code: `WH-${Date.now().toString(36).toUpperCase()}`,
        active: true,
      });
      const warehouse = response.data || response;
      setWarehouses((current) => [warehouse, ...current]);
      setShortageWarehouseId(warehouse.id);
      setShortageWarehouseValue(warehouse.id);
      success(`تمت إضافة المستودع ${warehouse.name}`);
    } catch (err: any) {
      error(err.message || 'تعذر إضافة المستودع');
    }
  };

  const handleCreateShortageRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    const selectedItems = lowStockItems.filter((item) => shortageSelectedItems[item.id]);
    if (!shortageSupplierValue.trim() || !shortageWarehouseValue.trim()) {
      error('اختر المورد والمخزن');
      return;
    }
    if (selectedItems.length === 0) {
      error('حدد صنفًا واحدًا على الأقل لإرساله للمورد');
      return;
    }
    if (selectedItems.some((item) =>
      !Number.isInteger(shortageQuantities[item.id]) || shortageQuantities[item.id] < 1,
    )) {
      error('أدخل كمية صحيحة موجبة لكل صنف محدد');
      return;
    }

    const requestItems = selectedItems.map((item) => ({
        itemId: item.id,
        quantity: shortageQuantities[item.id],
        estimatedPrice: item.purchasePrice || 0,
      }));

    setShortageSubmitting(true);
    try {
      let supplierId = shortageSupplierId;
      const supplierName = shortageSupplierValue.trim();
      if (!supplierId && supplierName) {
        const existingSupplier = suppliers.find((supplier) =>
          supplier.name.trim().toLocaleLowerCase() === supplierName.toLocaleLowerCase(),
        );
        if (existingSupplier) {
          supplierId = existingSupplier.id;
        } else {
          const response = await api.createSupplier({ name: supplierName, active: true });
          const supplier = response.data || response;
          supplierId = supplier.id;
          setSuppliers((current) => [supplier, ...current]);
        }
      }

      let warehouseId = shortageWarehouseId;
      const warehouseName = shortageWarehouseValue.trim();
      if (!warehouseId && warehouseName) {
        const existingWarehouse = warehouses.find((warehouse) =>
          warehouse.name.trim().toLocaleLowerCase() === warehouseName.toLocaleLowerCase(),
        );
        if (existingWarehouse) {
          warehouseId = existingWarehouse.id;
        } else {
          const response = await api.createWarehouse({
            name: warehouseName,
            code: `WH-${Date.now().toString(36).toUpperCase()}`,
            active: true,
          });
          const warehouse = response.data || response;
          warehouseId = warehouse.id;
          setWarehouses((current) => [warehouse, ...current]);
        }
      }

      const request = await api.createPurchaseRequest({
        supplierId,
        warehouseId,
        reason: 'نواقص المخزون',
        notes: 'طلب نواقص تم إنشاؤه من شاشة المشتريات',
        items: requestItems,
      });
      setShortageModalOpen(false);
      loadData();
      if (request.whatsappNotification?.sent || request.whatsappNotification?.queued) {
        success(`تم إنشاء الطلب وإضافته إلى قائمة إرسال WhatsApp (${request.requestNumber})`);
      } else if (request.whatsappNotification?.reason === 'automatic_delivery_disabled') {
        success(`تم إنشاء الطلب ${request.requestNumber}؛ الإرسال التلقائي معطل من الإعدادات`);
      } else {
        error(`تم إنشاء الطلب ${request.requestNumber} لكن لم يُرسل عبر واتساب: ${
          request.whatsappNotification?.error
          || (request.whatsappNotification?.reason === 'not_configured'
            ? 'إعدادات WhatsApp Cloud API غير مكتملة'
            : 'رقم واتساب المورد أو موافقته على الرسائل غير مسجل')
        }`);
      }
    } catch (err: any) {
      error(err.message || 'فشل إنشاء طلب النواقص');
    } finally {
      setShortageSubmitting(false);
    }
  };

  const openPriceHistory = async (itemId: string) => {
    setPriceHistoryLoading(true);
    try {
      setPriceHistory(await api.getSupplierPriceHistory(itemId));
    } catch (err: any) {
      error(err.message || 'تعذر تحميل مقارنة الأسعار');
    } finally {
      setPriceHistoryLoading(false);
    }
  };

  const filteredInvoices = invoices.filter(
    (inv) =>
      inv.invoiceNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inv.supplier?.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (inv.supplierInvoiceNumber && inv.supplierInvoiceNumber.includes(searchQuery))
  );
  const priceHistoryTrend = (priceHistory?.prices || []).slice(0, 12).reverse();
  const trendPrices = priceHistoryTrend.map((entry: any) => Number(entry.unitPrice) || 0);
  const minTrendPrice = trendPrices.length ? Math.min(...trendPrices) : 0;
  const maxTrendPrice = trendPrices.length ? Math.max(...trendPrices) : 0;

  const exportInvoices = (format: 'excel' | 'pdf') => {
    const headers = ['رقم الفاتورة', 'المورد', 'رقم فاتورة المورد', 'المستودع', 'التاريخ', 'الإجمالي', 'المدفوع', 'المتبقي', 'الحالة'];
    const rows = filteredInvoices.map((invoice) => [
      invoice.invoiceNumber,
      invoice.supplier?.name || '',
      invoice.supplierInvoiceNumber || '',
      invoice.warehouse?.name || '',
      formatExportDate(invoice.date),
      invoice.grandTotal,
      invoice.paidAmount,
      invoice.remainingAmount,
      invoice.status,
    ]);
    if (format === 'excel') {
      exportToExcel('فواتير-المشتريات', rows.map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? '']))));
    } else {
      exportToPdf('فواتير المشتريات', headers, rows);
    }
  };

  if (searchParams.get('tab') === 'returns') return <PurchaseReturnsList />;

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <h1 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <ShoppingCart className="w-5 h-5 text-brand-600" />
            <span>إدارة المشتريات وفواتير الموردين (Purchases & PO)</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            تسجيل شحنات قطع الغيار الواردة، زيادة المخزون تلقائياً، وتحديث متوسط التكلفة وحسابات الموردين
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={openShortageRequest}
            disabled={!lowStockItems.length}
            className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-800 disabled:opacity-50"
          >
            <Package className="h-4 w-4" /> طلب النواقص من مورد
          </button>
          <button onClick={() => exportInvoices('excel')} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-bold text-white">
            <Download className="h-4 w-4" /> Excel
          </button>
          <button onClick={() => exportInvoices('pdf')} className="flex items-center gap-2 rounded-xl bg-slate-800 px-3 py-2.5 text-xs font-bold text-white">
            <Printer className="h-4 w-4" /> PDF
          </button>
          <button
            onClick={openInvoiceModal}
            className="flex items-center gap-2 px-4 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-bold shadow-md shadow-brand-500/20"
          >
            <Plus className="w-4 h-4" />
            <span>فاتورة مشتريات جديدة</span>
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
        <div className="w-full sm:w-80 relative">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث برقم الفاتورة، اسم المورد..."
            className="w-full pl-4 pr-10 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:bg-white focus:border-brand-500 outline-none"
          />
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold">
              <tr>
                <th className="p-3.5">رقم الفاتورة</th>
                <th className="p-3.5">المورد</th>
                <th className="p-3.5">فاتورة المورد</th>
                <th className="p-3.5">المستودع المستلم</th>
                <th className="p-3.5">الإجمالي</th>
                <th className="p-3.5">المدفوع</th>
                <th className="p-3.5">المتبقي</th>
                <th className="p-3.5">طريقة الدفع</th>
                <th className="p-3.5">الحالة</th>
                <th className="p-3.5">التاريخ</th>
                <th className="p-3.5">الإجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-slate-400">
                    جاري تحميل فواتير المشتريات...
                  </td>
                </tr>
              ) : filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-12 text-center text-slate-400">
                    لا توجد فواتير مشتريات
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => (
                  <React.Fragment key={inv.id}>
                    <tr className="hover:bg-slate-50/80 transition-colors">
                      <td className="p-3.5 font-mono font-bold text-brand-700">{inv.invoiceNumber}</td>
                      <td className="p-3.5 font-bold text-slate-900">{inv.supplier?.name}</td>
                      <td className="p-3.5 font-mono text-slate-500">{inv.supplierInvoiceNumber || '-'}</td>
                      <td className="p-3.5 text-slate-600">{inv.warehouse?.name}</td>
                      <td className="p-3.5 font-black text-slate-900 font-mono">
                        {inv.grandTotal.toLocaleString()} ج.م
                      </td>
                      <td className="p-3.5 font-mono text-emerald-600">{inv.paidAmount.toLocaleString()} ج.م</td>
                      <td className="p-3.5 font-mono text-rose-600">{inv.remainingAmount.toLocaleString()} ج.م</td>
                      <td className="p-3.5 font-semibold text-slate-600">{inv.paymentMethod}</td>
                      <td className="p-3.5">
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          {inv.status === 'DRAFT' ? 'مسودة بانتظار الاعتماد' : inv.status}
                        </span>
                      </td>
                      <td className="p-3.5 text-slate-500 font-mono text-[11px]">
                        {new Date(inv.date).toLocaleDateString('ar-SA')}
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-expanded={expandedInvoiceId === inv.id}
                            aria-controls={`purchase-invoice-review-${inv.id}`}
                            onClick={() => setExpandedInvoiceId((current) => current === inv.id ? null : inv.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            {expandedInvoiceId === inv.id ? 'إخفاء المراجعة' : 'عرض ومراجعة'}
                          </button>
                          {!['DRAFT', 'CANCELLED'].includes(inv.status) && (
                            <WhatsappDocumentSendButton type="purchaseInvoice" documentId={inv.id} title="فاتورة المشتريات" />
                          )}
                          {!['DRAFT', 'CANCELLED'].includes(inv.status) && (
                            <button
                              type="button"
                              onClick={() => navigate(`/purchases?tab=returns&invoiceId=${encodeURIComponent(inv.id)}`)}
                              className="rounded-lg bg-amber-50 p-1.5 text-amber-700 hover:bg-amber-100"
                              title="إرجاع أصناف للمورد"
                            >
                              <RotateCcw className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {expandedInvoiceId === inv.id && (
                      <tr>
                        <td id={`purchase-invoice-review-${inv.id}`} colSpan={11} className="bg-slate-50 p-4">
                          <section aria-label={`مراجعة فاتورة ${inv.invoiceNumber}`} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <h3 className="font-bold text-slate-900">مراجعة تفاصيل الفاتورة {inv.invoiceNumber}</h3>
                                <p className="mt-1 text-xs text-slate-500">
                                  المورد: {inv.supplier?.name || '-'} · المستودع: {inv.warehouse?.name || '-'}
                                </p>
                              </div>
                              <div className="text-xs text-slate-600">
                                فاتورة المورد: <span className="font-mono font-bold">{inv.supplierInvoiceNumber || '-'}</span>
                                {' · '}طريقة الدفع: <span className="font-bold">{inv.paymentMethod}</span>
                              </div>
                            </div>
                            <div className="overflow-x-auto rounded-lg border border-slate-200">
                              <table className="w-full text-right text-xs">
                                <thead className="bg-slate-100 text-slate-600">
                                  <tr>
                                    <th className="p-3">الصنف</th>
                                    <th className="p-3">الكود</th>
                                    <th className="p-3">الكمية</th>
                                    <th className="p-3">سعر الوحدة</th>
                                    <th className="p-3">الإجمالي</th>
                                    <th className="p-3">الصلاحية</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {(inv.items || []).map((line: any) => (
                                    <tr key={line.id}>
                                      <td className="p-3 font-bold text-slate-800">{line.item?.nameAr || '-'}</td>
                                      <td className="p-3 font-mono text-slate-500">{line.item?.sku || '-'}</td>
                                      <td className="p-3 font-mono">{Number(line.quantity || 0).toLocaleString('ar-EG')}</td>
                                      <td className="p-3 font-mono">{Number(line.unitPrice || 0).toLocaleString('ar-EG')} ج.م</td>
                                      <td className="p-3 font-mono font-bold">{Number(line.total || line.quantity * line.unitPrice || 0).toLocaleString('ar-EG')} ج.م</td>
                                      <td className="p-3 text-slate-500">
                                        {line.expiresAt ? new Date(line.expiresAt).toLocaleDateString('ar-EG') : '-'}
                                      </td>
                                    </tr>
                                  ))}
                                  {(inv.items || []).length === 0 && (
                                    <tr><td colSpan={6} className="p-4 text-center text-slate-500">لا توجد تفاصيل أصناف لهذه الفاتورة</td></tr>
                                  )}
                                </tbody>
                              </table>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex flex-wrap gap-4 text-xs font-bold">
                                <span>الإجمالي: {Number(inv.grandTotal || 0).toLocaleString('ar-EG')} ج.م</span>
                                <span className="text-emerald-700">المدفوع: {Number(inv.paidAmount || 0).toLocaleString('ar-EG')} ج.م</span>
                                <span className="text-rose-700">المتبقي: {Number(inv.remainingAmount || 0).toLocaleString('ar-EG')} ج.م</span>
                              </div>
                              {inv.status === 'DRAFT' && user?.role === 'admin' ? (
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleApproveInvoice(inv.id)}
                                    className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                                  >
                                    اعتماد الفاتورة وتحديث المخزون والمالية
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRejectInvoice(inv.id)}
                                    className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700"
                                  >
                                    رفض الفاتورة
                                  </button>
                                </div>
                              ) : inv.status === 'DRAFT' ? (
                                <p className="text-xs font-semibold text-amber-700">
                                  اعتماد أو رفض فواتير المشتريات متاح للمدير فقط.
                                </p>
                              ) : null}
                            </div>
                            {inv.notes && <p className="text-xs text-slate-500">ملاحظات: {inv.notes}</p>}
                          </section>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {shortageModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <form onSubmit={handleCreateShortageRequest} className="max-h-[90vh] w-full max-w-3xl space-y-4 overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="font-bold text-slate-900">إرسال طلب نواقص لمورد</h2>
                <p className="mt-1 text-xs text-slate-500">حدد الأصناف التي تريد إرسالها، وأدخل الكمية المطلوبة لكل صنف.</p>
              </div>
              <button type="button" onClick={() => setShortageModalOpen(false)} aria-label="إغلاق" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-700">
                <span className="mb-1 block">المورد</span>
                <SearchableSelect
                  options={suppliers.map((supplier) => ({
                    value: supplier.id,
                    label: supplier.name,
                    searchText: `${supplier.code || ''} ${supplier.company || ''} ${supplier.phone || ''} ${supplier.mobile || ''}`,
                  }))}
                  value={shortageSupplierValue}
                  onChange={handleShortageSupplierChange}
                  onCommit={handleCustomShortageSupplier}
                  placeholder="اكتب أو اختر المورد"
                  allowClear
                  allowCustom
                />
              </label>
              <label className="text-xs font-bold text-slate-700">
                <span className="mb-1 block">المخزن</span>
                <SearchableSelect
                  options={warehouses.map((warehouse) => ({
                    value: warehouse.id,
                    label: warehouse.name,
                    searchText: warehouse.code || '',
                  }))}
                  value={shortageWarehouseValue}
                  onChange={handleShortageWarehouseChange}
                  onCommit={handleCustomShortageWarehouse}
                  placeholder="اكتب أو اختر المستودع"
                  allowClear
                  allowCustom
                />
              </label>
            </div>
            <div>
              <label htmlFor="shortage-part-search" className="mb-1 block text-xs font-bold text-slate-700">
                بحث عن قطعة
              </label>
              <input
                id="shortage-part-search"
                type="text"
                value={shortageSearchQuery}
                onChange={(event) => setShortageSearchQuery(event.target.value)}
                placeholder="ابحث بالاسم أو SKU أو الباركود أو رقم القطعة"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs outline-none focus:border-brand-500"
              />
            </div>
            <div className="max-h-80 overflow-auto rounded-xl border">
              <table className="w-full text-right text-xs">
                <thead className="sticky top-0 bg-slate-50">
                  <tr><th className="p-3">اختيار</th><th className="p-3">الصنف</th><th className="p-3">المتاح</th><th className="p-3">حد الطلب</th><th className="p-3">الكمية المطلوبة</th><th className="p-3">الأسعار</th></tr>
                </thead>
                <tbody className="divide-y">
                  {shortageItems.map((item) => (
                    <tr key={item.id}>
                      <td className="p-3">
                        <input
                          type="checkbox"
                          checked={Boolean(shortageSelectedItems[item.id])}
                          aria-label={`اختيار ${item.nameAr}`}
                          onChange={(event) => setShortageSelectedItems((current) => ({
                            ...current,
                            [item.id]: event.target.checked,
                          }))}
                          className="h-4 w-4 accent-amber-600"
                        />
                      </td>
                      <td className="p-3 font-semibold">{item.nameAr}</td>
                      <td className="p-3">{item.totalQuantity || 0}</td>
                      <td className="p-3">{item.minStock}</td>
                      <td className="p-3">
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={shortageQuantities[item.id] || 0}
                          aria-label={`الكمية المطلوبة لـ ${item.nameAr}`}
                          disabled={!shortageSelectedItems[item.id]}
                          required={Boolean(shortageSelectedItems[item.id])}
                          onChange={(e) => setShortageQuantities((current) => ({
                            ...current,
                            [item.id]: Math.max(0, parseInt(e.target.value, 10) || 0),
                          }))}
                          className="w-24 rounded-lg border px-2 py-1 text-center disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </td>
                      <td className="p-3">
                        <button type="button" onClick={() => void openPriceHistory(item.id)} className="rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-bold text-blue-700">
                          مقارنة الموردين
                        </button>
                      </td>
                    </tr>
                  ))}
                  {shortageItems.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-500">
                        لا توجد قطع مطابقة لبحثك
                      </td>
                    </tr>
                  )}
                  {!lowStockItems.length && <tr><td colSpan={6} className="p-6 text-center text-slate-500">لا توجد أصناف تحت حد الطلب.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2 border-t pt-4">
              <button type="button" onClick={() => setShortageModalOpen(false)} className="rounded-xl border px-4 py-2 text-sm">إلغاء</button>
              <button type="submit" disabled={shortageSubmitting || !lowStockItems.length || !Object.values(shortageSelectedItems).some(Boolean)} className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
                {shortageSubmitting ? 'جارٍ إنشاء وإرسال الطلب...' : 'إنشاء وإرسال الطلب'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editingPurchaseRequest && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <form onSubmit={savePurchaseRequest} className="max-h-[90vh] w-full max-w-3xl space-y-4 overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="font-bold text-slate-900">تعديل طلب النواقص {editingPurchaseRequest.requestNumber}</h2>
                <p className="mt-1 text-xs text-amber-700">التعديل متاح قبل رد المورد فقط، وسيُبطل الرابط السابق.</p>
              </div>
              <button type="button" onClick={() => setEditingPurchaseRequest(null)} aria-label="إغلاق" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <label className="block text-xs font-bold text-slate-700">
              المورد
              <select
                required
                value={purchaseRequestEditSupplierId}
                onChange={(event) => setPurchaseRequestEditSupplierId(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5"
              >
                <option value="">اختر المورد</option>
                {suppliers.filter((supplier) => supplier.active !== false).map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-bold text-slate-700">
              ملاحظات الطلب
              <input
                value={purchaseRequestEditReason}
                onChange={(event) => setPurchaseRequestEditReason(event.target.value)}
                maxLength={500}
                className="mt-1 w-full rounded-xl border border-slate-200 p-2.5"
              />
            </label>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-800">الأصناف والكميات</h3>
                <button
                  type="button"
                  onClick={() => setPurchaseRequestEditItems((current) => [...current, { itemId: '', quantity: 1, estimatedPrice: 0, notes: '' }])}
                  className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700"
                >
                  إضافة صنف
                </button>
              </div>
              {purchaseRequestEditItems.map((row, index) => (
                <div key={`${row.itemId || 'new'}-${index}`} className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[minmax(0,1fr)_110px_130px_auto]">
                  <SearchableSelect
                    value={row.itemId}
                    options={items.filter((item) => item.active !== false).map((item) => ({
                      value: item.id,
                      label: `${item.nameAr} (${item.sku || 'بدون SKU'})`,
                      searchText: `${item.nameEn || ''} ${item.sku || ''} ${item.barcode || ''} ${item.partNumber || ''}`,
                    }))}
                    onChange={(itemId) => {
                      const selectedItem = items.find((item) => item.id === itemId);
                      updatePurchaseRequestItem(index, {
                        itemId,
                        estimatedPrice: selectedItem ? Number(selectedItem.purchasePrice) || 0 : 0,
                      });
                    }}
                    ariaLabel={`الصنف ${index + 1}`}
                    placeholder="اكتب للبحث ثم اختر الصنف"
                    allowClear
                  />
                  <input
                    type="number"
                    min="1"
                    max="10000"
                    step="1"
                    value={row.quantity}
                    onChange={(event) => updatePurchaseRequestItem(index, { quantity: Number(event.target.value) || 0 })}
                    aria-label={`الكمية ${index + 1}`}
                    className="rounded-lg border border-slate-200 p-2 text-center text-xs"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={row.estimatedPrice}
                    onChange={(event) => updatePurchaseRequestItem(index, { estimatedPrice: Number(event.target.value) || 0 })}
                    aria-label={`السعر التقديري ${index + 1}`}
                    className="rounded-lg border border-slate-200 p-2 text-center text-xs"
                    placeholder="سعر تقديري"
                  />
                  <button
                    type="button"
                    onClick={() => setPurchaseRequestEditItems((current) => current.filter((_, rowIndex) => rowIndex !== index))}
                    aria-label={`حذف الصنف ${index + 1}`}
                    className="rounded-lg p-2 text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 border-t pt-3">
              <button type="button" onClick={() => setEditingPurchaseRequest(null)} className="rounded-xl border px-4 py-2 text-xs font-bold text-slate-700">إغلاق</button>
              <button type="submit" disabled={savingPurchaseRequest} className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                {savingPurchaseRequest ? 'جارٍ حفظ التعديلات...' : 'حفظ وإرسال للمورد'}
              </button>
            </div>
          </form>
        </div>
      )}

      {(priceHistory || priceHistoryLoading) && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="max-h-[80vh] w-full max-w-2xl overflow-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="font-black text-slate-900">مقارنة أسعار الموردين</h2>
                {priceHistory?.item && <p className="mt-1 text-xs text-slate-500">{priceHistory.item.nameAr} · {priceHistory.item.sku}</p>}
              </div>
              <button onClick={() => setPriceHistory(null)} aria-label="إغلاق" className="p-2 text-slate-500"><X className="h-5 w-5" /></button>
            </div>
            {priceHistoryLoading ? <p className="p-8 text-center text-slate-500">جارٍ تحميل الأسعار...</p> : (
              <>
              {priceHistory?.summary && (
                <section className="mb-4 space-y-3">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      ['آخر سعر', priceHistory.summary.lastPrice],
                      ['أقل سعر', priceHistory.summary.minPrice],
                      ['أعلى سعر', priceHistory.summary.maxPrice],
                      ['متوسط السعر', priceHistory.summary.averagePrice],
                    ].map(([label, amount]) => (
                      <div key={label} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <div className="text-[10px] font-bold text-slate-500">{label}</div>
                        <div className="mt-1 font-mono text-sm font-black text-slate-900">
                          {Number(amount || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 })} ج.م
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-blue-50 px-3 py-2 text-[11px] text-blue-900">
                    <span>
                      آخر توريد: {priceHistory.summary.lastSupplyDate
                        ? new Date(priceHistory.summary.lastSupplyDate).toLocaleDateString('ar-EG')
                        : '-'}
                      {priceHistory.summary.lastSupplier?.name ? ` · ${priceHistory.summary.lastSupplier.name}` : ''}
                    </span>
                    <span>
                      ائتمان المورد الحالي: {priceHistory.summary.lastSupplier?.paymentTermsDays ?? '-'} يوم
                      {' · '}فرق الأعلى عن الأقل: {Number(priceHistory.summary.spreadPercent || 0).toLocaleString('ar-EG')}%
                      {' · '}عدد الفواتير: {priceHistory.summary.observations}
                    </span>
                  </div>
                  {priceHistoryTrend.length > 1 && (
                    <div className="rounded-xl border border-slate-200 p-3">
                      <div className="mb-2 text-[10px] font-bold text-slate-500">اتجاه آخر {priceHistoryTrend.length} توريدات (من الأقدم إلى الأحدث)</div>
                      <div className="flex h-20 items-end gap-1" role="img" aria-label="رسم اتجاه أسعار آخر التوريدات">
                        {priceHistoryTrend.map((entry: any, index: number) => {
                          const price = Number(entry.unitPrice) || 0;
                          const height = maxTrendPrice === minTrendPrice
                            ? 100
                            : 20 + ((price - minTrendPrice) / (maxTrendPrice - minTrendPrice)) * 80;
                          return (
                            <div
                              key={`${entry.invoiceNumber}-${index}`}
                              title={`${entry.supplier.name}: ${price.toLocaleString('ar-EG')} ج.م`}
                              className="min-w-2 flex-1 rounded-t bg-blue-500"
                              style={{ height: `${height}%` }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>
              )}
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50"><tr><th className="p-3">المورد</th><th className="p-3">رقم الفاتورة</th><th className="p-3">التاريخ</th><th className="p-3">الكمية</th><th className="p-3">سعر الوحدة</th></tr></thead>
                <tbody className="divide-y">
                  {priceHistory?.prices?.map((price: any, index: number) => <tr key={`${price.invoiceNumber}-${index}`}>
                    <td className="p-3 font-bold">{price.supplier.name}</td><td className="p-3 font-mono">{price.invoiceNumber}</td><td className="p-3">{new Date(price.date).toLocaleDateString('ar-EG')}</td><td className="p-3">{price.quantity}</td><td className="p-3 font-bold">{Number(price.unitPrice).toLocaleString()} ج.م</td>
                  </tr>)}
                  {!priceHistory?.prices?.length && <tr><td colSpan={5} className="p-8 text-center text-slate-500">لا توجد فواتير مشتريات معتمدة لهذا الصنف</td></tr>}
                </tbody>
              </table>
              </>
            )}
          </div>
        </div>
      )}

      <section id="purchase-shortage-requests" className="scroll-mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b bg-slate-50 px-4 py-3">
          <h2 className="text-sm font-bold text-slate-800">طلبات النواقص حسب المورد</h2>
        </div>
        <div className="p-4">
          {shortageRequestsBySupplier.size === 0 ? (
            <p className="p-5 text-center text-xs text-slate-500">لا توجد طلبات نواقص مرسلة للموردين بعد.</p>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {Array.from(shortageRequestsBySupplier.entries()).map(([supplierId, group]) => (
                <article key={supplierId} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70">
                  <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
                    <h3 className="text-xs font-black text-slate-900">{group.name}</h3>
                    <span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800">
                      {group.requests.length} طلب
                    </span>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {group.requests.map((request) => (
                      <div key={request.id} className="space-y-2 p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-black text-brand-700">{request.requestNumber}</span>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-slate-500">
                              {new Date(request.createdAt).toLocaleDateString('ar-EG')}
                            </span>
                            <WhatsappDocumentSendButton type="purchaseRequest" documentId={request.id} title="طلب التوريد" />
                          </div>
                        </div>
                        <p className="text-slate-600">
                          {request.warehouse?.name || 'مخزن غير محدد'} · {request.items?.length || 0} أصناف
                        </p>
                        <div className="flex flex-wrap gap-2 text-[10px]">
                          <span className="rounded-full bg-slate-200 px-2 py-1 font-bold text-slate-700">
                            {request.status === 'PENDING' ? 'قيد الانتظار' : request.status}
                          </span>
                          <span className={`rounded-full px-2 py-1 font-bold ${
                            request.supplierResponse === 'ACCEPTED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : request.supplierResponse === 'DECLINED'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                          }`}>
                            {request.supplierResponse === 'ACCEPTED'
                              ? 'وافق المورد'
                              : request.supplierResponse === 'DECLINED'
                                ? 'اعتذر المورد'
                                : 'بانتظار رد المورد'}
                          </span>
                        </div>
                        {request.requestType === 'SHORTAGE' && request.status === 'PENDING' && !request.supplierResponse && (
                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => startEditingPurchaseRequest(request)}
                              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 font-bold text-blue-700 hover:bg-blue-100"
                            >
                              <Pencil className="h-3 w-3" />
                              تعديل الطلب
                            </button>
                            <button
                              type="button"
                              onClick={() => void cancelShortageRequest(request)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-bold text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3 w-3" />
                              إلغاء الطلب
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* New Purchase Invoice Modal (Section 5) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-brand-600" />
                <span>تسجيل فاتورة مشتريات واستلام بضاعة</span>
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintReceipt}
                  className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200"
                >
                  <Printer className="h-4 w-4" />
                  طباعة إذن استلام بدون أسعار
                </button>
                <button type="button" onClick={closeInvoiceModal} className="text-slate-400">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveInvoice} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">المورد *</label>
                  <SearchableSelect
                    options={suppliers.map((supplier) => ({
                      value: supplier.id,
                      label: supplier.name,
                      searchText: `${supplier.code || ''} ${supplier.company || ''} ${supplier.phone || ''} ${supplier.mobile || ''} ${supplier.email || ''} ${supplier.taxNumber || ''}`,
                    }))}
                    value={selectedSupplierId}
                    onChange={handleSupplierChange}
                    onInputBlur={handleSupplierSearchBlur}
                    onCommit={handleCustomSupplier}
                    placeholder="اكتب للبحث ثم اختر المورد"
                    allowClear
                    allowCustom
                  />
                  <p className="mt-1 text-[10px] text-slate-500">اكتب اسم المورد لاختياره من القائمة؛ أضف المورد مرة واحدة من صفحة الموردين إذا لم يظهر.</p>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم فاتورة المورد الخارجية (اختياري)</label>
                  <input
                    type="text"
                    value={supplierInvoiceNo}
                    onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                    placeholder="INV-XXXX"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold"
                  />
                  <p className="mt-1 text-[10px] text-slate-500">رقم فاتورة النظام يُنشأ تلقائيًا بالتسلسل السنوي.</p>
                </div>
              </div>

              {/* Items Rows */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-slate-800">الأصناف المشتراة والكميات:</div>
                  <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                    <div className="relative min-w-48 flex-1 sm:flex-none">
                      <input
                        type="text"
                        value={barcodeInput}
                        onChange={(event) => setBarcodeInput(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            void handleBarcodeValue(barcodeInput);
                          }
                        }}
                        aria-label="إدخال باركود الصنف"
                        placeholder="امسح الباركود ثم اضغط Enter"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-3 pr-9 font-mono text-xs outline-none focus:border-brand-500"
                      />
                      <Barcode className="absolute right-3 top-2 h-4 w-4 text-slate-400" />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleBarcodeValue(barcodeInput)}
                      disabled={!barcodeInput.trim()}
                      className="flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-50"
                    >
                      <Barcode className="h-4 w-4" />
                      إضافة بالكود
                    </button>
                    <button
                      type="button"
                      onClick={() => setCameraScannerOpen(true)}
                      className="flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700"
                    >
                      <Camera className="h-4 w-4" />
                      مسح بالكاميرا
                    </button>
                  </div>
                </div>
                {invoiceItems.map((row, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2">
                    <div className="flex-1">
                      <SearchableSelect
                        value={row.itemId}
                        options={items.map((item) => ({
                          value: item.id,
                          label: item.nameAr,
                          searchText: `${item.nameEn || ''} ${item.sku || ''} ${item.barcode || ''} ${item.partNumber || ''} ${item.manufacturer || ''}`,
                        }))}
                        onChange={(value) => handleExistingItemChange(idx, value)}
                        onCommit={(value) => handleCustomItem(idx, value)}
                        autoFocus={autoFocusItemRow === idx}
                        onInputFocus={() => {
                          if (autoFocusItemRow === idx) setAutoFocusItemRow(null);
                        }}
                        placeholder="اكتب واقترح أو اختر الصنف"
                        allowCustom
                        allowClear
                      />
                    </div>

                    <input
                      type="number"
                      min="1"
                      value={row.quantity}
                      onChange={(e) =>
                        handleItemChange(idx, 'quantity', parseInt(e.target.value) || 1)
                      }
                      placeholder="الكمية"
                      className="w-20 p-2 bg-slate-50 border border-slate-200 rounded-xl text-center font-mono font-bold"
                    />

                    <div className="w-32 space-y-1">
                      {row.itemId && (() => {
                        const selectedItem = items.find((item) => item.id === row.itemId);
                        return (
                          <div className="text-[10px] font-bold text-slate-500">
                            آخر سعر شراء: {Number(selectedItem?.purchasePrice || 0).toLocaleString('ar-EG')} ج.م
                          </div>
                        );
                      })()}
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={row.unitPrice}
                        onChange={(e) =>
                          handleItemChange(idx, 'unitPrice', parseFloat(e.target.value) || 0)
                        }
                        aria-label={`سعر الوحدة ${idx + 1}`}
                        placeholder="سعر الشراء"
                        className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-center font-mono font-bold"
                      />
                    </div>

                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.total ?? ((Number(row.unitPrice) || 0) * (Number(row.quantity) || 0))}
                      onChange={(e) => handleItemChange(idx, 'total', e.target.value)}
                      aria-label={`إجمالي سعر الصنف ${idx + 1}`}
                      placeholder="إجمالي الصنف"
                      className="w-32 p-2 bg-slate-50 border border-slate-200 rounded-xl text-center font-mono font-bold"
                    />

                    <button
                      type="button"
                      onClick={() => handleRemoveItemRow(idx)}
                      className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={handleAddItemRow}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  إضافة سطر صنف آخر
                </button>
              </div>

              {/* Totals & Payment method */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                <div className="flex justify-between">
                  <span>المجموع الفرعي:</span>
                  <span className="font-bold">{subtotal.toLocaleString()} ج.م</span>
                </div>
                <div className="flex justify-between text-brand-700 font-black text-sm pt-2 border-t border-slate-200">
                  <span>الإجمالي النهائي:</span>
                  <span>{grandTotal.toFixed(2)} ج.م</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">طريقة السداد</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    <option value="CREDIT">آجل (على حساب المورد)</option>
                    <option value="CASH">نقداً فوري</option>
                    <option value="BANK">تحويل بنكي</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">المبلغ المسدد الآن (ج.م)</label>
                  <input
                    type="number"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(parseFloat(e.target.value) || 0)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-3 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-md shadow-brand-500/20"
                >
                  {submitting ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>اعتماد الفاتورة وتحديث المخزون والمالية</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {cameraScannerOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b p-4">
              <div>
                <h2 className="font-bold text-slate-900">قراءة باركود صنف المشتريات</h2>
                <p className="mt-1 text-xs text-slate-500">وجّه الكاميرا نحو الباركود حتى تتم إضافته إلى الفاتورة</p>
              </div>
              <button
                type="button"
                onClick={closeCameraScanner}
                aria-label="إغلاق قارئ الكاميرا"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3 p-4">
              <video
                ref={videoRef}
                className="aspect-video w-full rounded-xl bg-black object-cover"
                muted
                playsInline
              />
              {cameraError && (
                <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
                  {cameraError}
                </p>
              )}
              <p className="text-xs text-slate-500">
                يلزم السماح بالوصول للكاميرا، ويجب فتح النظام عبر HTTPS أو localhost.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
