import React, { useCallback, useEffect, Fragment, useState } from 'react';
import { 
  Boxes, ArrowLeftRight, ClipboardCheck, AlertTriangle, 
  Search, Plus, Filter, Warehouse, CheckCircle2, 
  RefreshCw, TrendingDown, DollarSign, PackageCheck, MapPin, Pencil, Save, X, Printer, Barcode, Trash2
} from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { printBarcodeLabels } from '../../utils/barcodePrint';
import type { BarcodeLabelItem } from '../../utils/barcodePrint';
import { BarcodePrintDialog } from '../../components/common/BarcodePrintDialog';
import { getSelectedBlindCountEntries, isBlindCountComplete } from './inventoryCount';

export const InventoryManagement: React.FC = () => {
  const { showToast } = useToast();
  const { hasPermission, user } = useAuth();
  const canManageInventory = hasPermission('manage_inventory');
  const canManageItems = hasPermission('manage_items');
  const canManagePrices = hasPermission('manage_item_prices');
  const [activeTab, setActiveTab] = useState<'balances' | 'transfers' | 'counts' | 'dismantling'>('balances');
  
  // Data states
  const [balances, setBalances] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [transfers, setTransfers] = useState<any[]>([]);
  const [counts, setCounts] = useState<any[]>([]);
  const [dismantlings, setDismantlings] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [savingDismantling, setSavingDismantling] = useState(false);
  const [dismantlingForm, setDismantlingForm] = useState({
    sourceDescription: '', supplierId: '', warehouseId: '', purchaseCost: '',
    items: [{ itemId: '', quantity: 1 }],
  });
  const [expiringLots, setExpiringLots] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingLocationItemId, setEditingLocationItemId] = useState<string | null>(null);
  const [locationDraft, setLocationDraft] = useState('');
  const [savingLocation, setSavingLocation] = useState(false);
  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [editWarehouseId, setEditWarehouseId] = useState('');
  const [editPhysicalQty, setEditPhysicalQty] = useState('');
  const [editCountNotes, setEditCountNotes] = useState('');
  const [editPurchasePrice, setEditPurchasePrice] = useState('');
  const [editSellPrice, setEditSellPrice] = useState('');
  const [savingItemPrices, setSavingItemPrices] = useState(false);
  const [savingStockAdjustment, setSavingStockAdjustment] = useState(false);
  const [barcodePrintItems, setBarcodePrintItems] = useState<BarcodeLabelItem[] | null>(null);
  const [expandedCountId, setExpandedCountId] = useState<string | null>(null);
  const [countItemQtyDrafts, setCountItemQtyDrafts] = useState<Record<string, number>>({});
  const [savingCountItemId, setSavingCountItemId] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedWarehouse, setSelectedWarehouse] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Modals
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [isCountModalOpen, setIsCountModalOpen] = useState(false);
  const [isPriceModalOpen, setIsPriceModalOpen] = useState(false);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [archivingItems, setArchivingItems] = useState(false);
  const [priceForm, setPriceForm] = useState({
    field: 'sellPrice' as 'purchasePrice' | 'sellPrice',
    targetType: 'selected' as 'selected' | 'category' | 'item',
    adjustmentType: 'percentage' as 'percentage' | 'amount',
    operation: 'increase' as 'increase' | 'decrease',
    value: '',
  });
  const [savingPrices, setSavingPrices] = useState(false);

  // Transfer form
  const [transferForm, setTransferForm] = useState({
    fromWarehouseId: '',
    toWarehouseId: '',
    itemId: '',
    quantity: 1,
    notes: ''
  });

  // Count form
  const [countWarehouseId, setCountWarehouseId] = useState('');
  const [countItems, setCountItems] = useState<any[]>([]);
  const [countSearchQuery, setCountSearchQuery] = useState('');
  const [countNotes, setCountNotes] = useState('');

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [bRes, wRes, cRes, tRes, cntRes, expiryRes, dismantlingRes, supplierRes] = await Promise.all([
        api.getStockBalances(),
        api.getWarehouses(),
        api.getCategories(),
        api.getTransfers(),
        api.getCounts(),
        api.getInventoryLotExpiry(),
        api.getDismantlings(),
        api.getSuppliers(),
      ]);
      setBalances(bRes.data);
      setWarehouses(wRes.data);
      setCategories(cRes.data);
      setTransfers(tRes.data);
      setCounts(cntRes.data);
      setExpiringLots(expiryRes);
      setDismantlings(dismantlingRes);
      setSuppliers((supplierRes.data || []).filter((supplier: any) => supplier.active));
    } catch (err: any) {
      showToast(err.message || 'فشل في تحميل بيانات المخزون', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const handleCreateDismantling = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      setSavingDismantling(true);
      await api.createDismantling({
        ...dismantlingForm,
        purchaseCost: Number(dismantlingForm.purchaseCost),
      });
      showToast('تم تسجيل التفكيك وإضافة القطع وربط التكلفة بالمورد', 'success');
      setDismantlingForm({
        sourceDescription: '', supplierId: '', warehouseId: '', purchaseCost: '',
        items: [{ itemId: '', quantity: 1 }],
      });
      await loadData();
    } catch (error: any) {
      showToast(error.response?.data?.error || error.message || 'تعذر تسجيل التفكيك', 'error');
    } finally {
      setSavingDismantling(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveLocation = async (itemId: string) => {
    try {
      setSavingLocation(true);
      await api.inventory.updateItemLocation(itemId, locationDraft);
      showToast('تم تحديث موقع الصنف بنجاح', 'success');
      setEditingLocationItemId(null);
      await loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'فشل تحديث موقع الصنف', 'error');
    } finally {
      setSavingLocation(false);
    }
  };

  const openItemEditor = (item: any) => {
    const warehouseId = selectedWarehouse || item.stockBalances?.[0]?.warehouseId || warehouses[0]?.id || '';
    const balance = item.stockBalances?.find((stock: any) => stock.warehouseId === warehouseId);
    setEditingItem(item);
    setEditWarehouseId(warehouseId);
    setEditPhysicalQty(String(balance?.quantity ?? 0));
    setEditCountNotes('');
    setEditPurchasePrice(String(item.purchasePrice ?? 0));
    setEditSellPrice(String(item.sellPrice ?? 0));
  };

  const handleSaveItemPrices = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingItem) return;

    const purchasePrice = Number(editPurchasePrice);
    const sellPrice = Number(editSellPrice);
    const hasForeignPricing = Number(editingItem.foreignPrice) > 0;
    if (
      !Number.isFinite(purchasePrice) || purchasePrice < 0 ||
      (!hasForeignPricing && (!Number.isFinite(sellPrice) || sellPrice < 0))
    ) {
      showToast('أدخل أسعاراً صحيحة غير سالبة', 'error');
      return;
    }

    try {
      setSavingItemPrices(true);
      await api.updateInventoryItemPrices(editingItem.id, {
        purchasePrice,
        ...(!hasForeignPricing ? { sellPrice } : {}),
      });
      showToast('تم تحديث أسعار الصنف بنجاح', 'success');
      setEditingItem(null);
      await loadData();
    } catch (error: any) {
      showToast(error.message || 'تعذر تحديث أسعار الصنف', 'error');
    } finally {
      setSavingItemPrices(false);
    }
  };

  const handleSubmitStockAdjustment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingItem || !editWarehouseId) {
      showToast('اختر المستودع المطلوب أولاً', 'error');
      return;
    }
    const physicalQty = Number(editPhysicalQty);
    const currentQty = editingItem.stockBalances?.find(
      (stock: any) => stock.warehouseId === editWarehouseId,
    )?.quantity ?? 0;
    if (!Number.isInteger(physicalQty) || physicalQty < 0) {
      showToast('الكمية يجب أن تكون عدداً صحيحاً غير سالب', 'error');
      return;
    }
    if (!editCountNotes.trim()) {
      showToast('اكتب سبب تعديل الكمية', 'error');
      return;
    }
    if (physicalQty === currentQty) {
      showToast('الكمية المدخلة مطابقة للرصيد الحالي', 'error');
      return;
    }

    try {
      setSavingStockAdjustment(true);
      await api.createCount({
        warehouseId: editWarehouseId,
        notes: editCountNotes.trim(),
        items: [{ itemId: editingItem.id, physicalQty }],
      });
      showToast('تم تسجيل طلب تسوية الكمية؛ ستتغير الأرصدة بعد اعتماد مستخدم آخر', 'success');
      setEditingItem(null);
      await loadData();
    } catch (error: any) {
      showToast(error.message || 'تعذر تسجيل تسوية الكمية', 'error');
    } finally {
      setSavingStockAdjustment(false);
    }
  };

  const handlePrintBarcodes = (selectedItems: any[]) => {
    if (selectedItems.length === 0) {
      showToast('لا توجد أصناف لطباعة باركودها', 'error');
      return;
    }
    setBarcodePrintItems(selectedItems);
  };

  const printSelectedBarcodes = (selectedItems: BarcodeLabelItem[]) => {
    try {
      const result = printBarcodeLabels(selectedItems);
      if (result === 'empty') showToast('لا توجد أصناف لطباعة باركودها', 'error');
      if (result === 'blocked') showToast('يرجى السماح بالنوافذ المنبثقة لطباعة ملصقات الباركود', 'error');
      return result === 'opened';
    } catch (printError: any) {
      showToast(printError.message || 'تعذرت طباعة ملصقات الباركود', 'error');
      return false;
    }
  };

  // Filtered Balances
  const filteredBalances = balances.filter(item => {
    const matchesSearch = !searchQuery || 
      item.nameAr.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.partNumber?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.sku?.toLowerCase().includes(searchQuery.toLowerCase());
    
    const matchesCategory = !selectedCategory || item.categoryId === selectedCategory;
    const matchesLowStock = !lowStockOnly || item.isLowStock;

    if (selectedWarehouse) {
      const hasStockInWh = item.stockBalances.some((b: any) => b.warehouseId === selectedWarehouse);
      return matchesSearch && matchesCategory && matchesLowStock && hasStockInWh;
    }

    return matchesSearch && matchesCategory && matchesLowStock;
  });
  const filteredCountItems = countItems.filter((item) => {
    const query = countSearchQuery.trim().toLocaleLowerCase();
    if (!query) return true;
    return [item.nameAr, item.partNumber, item.sku, item.barcode]
      .some((value) => typeof value === 'string' && value.toLocaleLowerCase().includes(query));
  });
  const selectedCountItems = getSelectedBlindCountEntries(countItems);
  const transferableItems = transferForm.fromWarehouseId
    ? balances.filter((item) => {
        const sourceBalance = item.stockBalances.find(
          (balance: any) => balance.warehouseId === transferForm.fromWarehouseId
        );
        return sourceBalance && sourceBalance.quantity - sourceBalance.reservedQty > 0;
      })
    : [];
  const selectedTransferItem = transferableItems.find((item) => item.id === transferForm.itemId);
  const selectedTransferBalance = selectedTransferItem?.stockBalances.find(
    (balance: any) => balance.warehouseId === transferForm.fromWarehouseId
  );
  const transferAvailableQuantity = selectedTransferBalance
    ? selectedTransferBalance.quantity - selectedTransferBalance.reservedQty
    : 0;

  // Top KPIs
  const totalItemsCount = balances.length;
  const lowStockCount = balances.filter(b => b.isLowStock).length;
  const totalStockValuation = balances.reduce((sum, b) => sum + (b.totalValue || 0), 0);
  const hasItemSelection = canManageItems || canManagePrices;
  const balanceColumnCount = 7 + (hasItemSelection ? 1 : 0) + (canManagePrices ? 3 : 0) + (canManageItems ? 1 : 0);

  const toggleSelectedItem = (itemId: string, selected: boolean) => {
    setSelectedItemIds((current) => selected
      ? [...new Set([...current, itemId])]
      : current.filter((id) => id !== itemId));
  };

  const toggleAllVisibleItems = (selected: boolean) => {
    setSelectedItemIds((current) => {
      const visibleIds = new Set(filteredBalances.map((item) => item.id));
      const remaining = current.filter((id) => !visibleIds.has(id));
      return selected ? [...remaining, ...visibleIds] : remaining;
    });
  };

  const handleArchiveItems = async (itemIds: string[]) => {
    if (!itemIds.length) {
      showToast('حدد صنفاً واحداً على الأقل من الجدول', 'error');
      return;
    }
    if (!window.confirm(
      `سيتم حذف ${itemIds.length} صنف من قائمة الأصناف النشطة عن طريق الأرشفة. لن تُحذف الفواتير أو سجل الحركات، والأصناف التي لها رصيد أو كمية محجوزة ستُتجاوز. هل تريد المتابعة؟`,
    )) return;

    try {
      setArchivingItems(true);
      const result = await api.archiveItems(itemIds);
      setSelectedItemIds((current) => current.filter((id) => !itemIds.includes(id)));
      await loadData();
      if (result.skipped.length) {
        const skippedDetails = result.skipped
          .slice(0, 3)
          .map((item) => `${item.nameAr}: ${item.reason}`)
          .join('؛ ');
        const remainingSkipped = result.skipped.length - 3;
        showToast(
          `تمت أرشفة ${result.archivedCount} صنف وتجاوز ${result.skipped.length}: ${skippedDetails}${remainingSkipped > 0 ? `، و${remainingSkipped} أصناف أخرى` : ''}`,
          result.archivedCount ? 'warning' : 'error',
        );
      } else {
        showToast(`تمت أرشفة ${result.archivedCount} صنف بنجاح`, 'success');
      }
    } catch (error: any) {
      showToast(error.message || 'تعذر حذف الأصناف المحددة من القائمة النشطة', 'error');
    } finally {
      setArchivingItems(false);
    }
  };

  const handleBulkPriceUpdate = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = Number(priceForm.value);
    if (!Number.isFinite(value) || value <= 0) {
      showToast('أدخل نسبة أو مبلغاً أكبر من صفر', 'error');
      return;
    }

    let target:
      | { type: 'category'; categoryId: string }
      | { type: 'items'; itemIds: string[] }
      | { type: 'item'; itemId: string };
    if (priceForm.targetType === 'category') {
      if (!selectedCategory) {
        showToast('حدد تصنيفاً أولاً من قائمة التصنيفات', 'error');
        return;
      }
      target = { type: 'category', categoryId: selectedCategory };
    } else if (priceForm.targetType === 'item') {
      if (selectedItemIds.length !== 1) {
        showToast('حدد صنفاً واحداً فقط من الجدول', 'error');
        return;
      }
      target = { type: 'item', itemId: selectedItemIds[0] };
    } else {
      if (selectedItemIds.length === 0) {
        showToast('حدد صنفاً واحداً على الأقل من الجدول', 'error');
        return;
      }
      target = { type: 'items', itemIds: selectedItemIds };
    }

    try {
      setSavingPrices(true);
      const result = await api.updateBulkItemPrices({
        field: priceForm.field,
        target,
        adjustmentType: priceForm.adjustmentType,
        operation: priceForm.operation,
        value,
      });
      showToast(`تم تحديث الأسعار لـ ${result.updatedCount} صنف`, 'success');
      setIsPriceModalOpen(false);
      setSelectedItemIds([]);
      setPriceForm((current) => ({ ...current, value: '' }));
      await loadData();
    } catch (error: any) {
      showToast(error.message || 'فشل تحديث الأسعار', 'error');
    } finally {
      setSavingPrices(false);
    }
  };

  // Execute Transfer
  const handleExecuteTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (transferForm.fromWarehouseId === transferForm.toWarehouseId) {
      showToast('لا يمكن التحويل لنفس المخزن', 'error');
      return;
    }
    if (!transferForm.itemId || transferForm.quantity <= 0) {
      showToast('يرجى تحديد الصنف والكمية بشكل صحيح', 'error');
      return;
    }

    try {
      await api.createTransfer({
        fromWarehouseId: transferForm.fromWarehouseId,
        toWarehouseId: transferForm.toWarehouseId,
        notes: transferForm.notes,
        items: [{ itemId: transferForm.itemId, quantity: transferForm.quantity }]
      });
      showToast('تم إجراء التحويل المخزني بنجاح', 'success');
      setIsTransferModalOpen(false);
      setTransferForm({ fromWarehouseId: '', toWarehouseId: '', itemId: '', quantity: 1, notes: '' });
      loadData();
    } catch (err: any) {
      showToast(err.message || 'فشل تنفيذ التحويل', 'error');
    }
  };

  // Prepare Stocktaking
  const handleStartCount = (warehouseId: string) => {
    setCountWarehouseId(warehouseId);
    setCountSearchQuery('');
    // Keep book quantities out of the counting form so staff count independently.
    const itemsForWh = balances.map(item => {
      return {
        itemId: item.id,
        nameAr: item.nameAr,
        partNumber: item.partNumber,
        sku: item.sku,
        barcode: item.barcode,
        selected: false,
        physicalQty: '',
      };
    });
    setCountItems(itemsForWh);
    setIsCountModalOpen(true);
  };

  // Submit Stocktaking
  const handleSubmitCount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!countWarehouseId) {
      showToast('يرجى اختيار المستودع', 'error');
      return;
    }
    const itemsToCount = getSelectedBlindCountEntries(countItems);
    if (!isBlindCountComplete(itemsToCount)) {
      showToast(
        itemsToCount.length === 0
          ? 'حدد صنفاً واحداً على الأقل للجرد'
          : 'أدخل كمية فعلية صحيحة لكل صنف محدد؛ اكتب صفراً إذا كان الصنف غير موجود',
        'error',
      );
      return;
    }

    try {
      await api.createCount({
        warehouseId: countWarehouseId,
        notes: countNotes,
        items: itemsToCount.map(it => ({
          itemId: it.itemId,
          physicalQty: Number(it.physicalQty),
        }))
      });
      showToast('تم تسجيل الجرد وإرساله للمراجعة؛ لن تتغير الأرصدة قبل الاعتماد', 'success');
      setIsCountModalOpen(false);
      setCountNotes('');
      loadData();
    } catch (err: any) {
      showToast(err.message || 'فشل حفظ الجرد', 'error');
    }
  };

  const handleReviewCount = async (countId: string, action: 'approve' | 'reject') => {
    try {
      if (action === 'approve') {
        await api.approveCount(countId);
        showToast('تم اعتماد الجرد وتسوية الأرصدة', 'success');
      } else {
        const reason = window.prompt('اكتب سبب رفض الجرد');
        if (!reason?.trim()) return;
        await api.rejectCount(countId, reason.trim());
        showToast('تم رفض الجرد دون تغيير أرصدة المخزون', 'success');
      }
      await loadData();
    } catch (err: any) {
      showToast(err.message || 'تعذرت مراجعة الجرد', 'error');
    }
  };

  const handleSaveCountItemQuantity = async (countId: string, entry: any) => {
    const physicalQty = countItemQtyDrafts[entry.id];
    if (!Number.isSafeInteger(physicalQty) || physicalQty < 0) {
      showToast('أدخل كمية فعلية صحيحة وغير سالبة', 'error');
      return;
    }
    try {
      setSavingCountItemId(entry.id);
      await api.reviewCountItem(countId, entry.itemId, { physicalQty });
      showToast(`تم تعديل الكمية الفعلية للصنف ${entry.item?.nameAr || ''}`, 'success');
      await loadData();
    } catch (reviewError: any) {
      showToast(reviewError.response?.data?.error || reviewError.message || 'تعذر تعديل كمية الصنف', 'error');
    } finally {
      setSavingCountItemId(null);
    }
  };

  const handleAskCountItem = async (countId: string, entry: any) => {
    const question = window.prompt(`اكتب استفسارك عن صنف: ${entry.item?.nameAr || 'الصنف'}`);
    if (!question?.trim()) return;
    try {
      setSavingCountItemId(entry.id);
      await api.reviewCountItem(countId, entry.itemId, { question: question.trim() });
      showToast('تم تسجيل الاستفسار وإرساله للمراجعة', 'success');
      await loadData();
    } catch (reviewError: any) {
      showToast(reviewError.response?.data?.error || reviewError.message || 'تعذر تسجيل الاستفسار', 'error');
    } finally {
      setSavingCountItemId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
        <div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2">
            <Boxes className="w-7 h-7 text-blue-600" />
            إدارة المخزون والمستودعات
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            متابعة الأرصدة الحية، التحويلات بين المستودعات، والجرد الفعلي والتسويات
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => handlePrintBarcodes(filteredBalances)}
            disabled={filteredBalances.length === 0}
            className="flex items-center gap-2 rounded-xl bg-blue-50 px-4 py-2.5 text-sm font-bold text-blue-800 shadow-sm transition hover:bg-blue-100 disabled:opacity-50"
          >
            <Barcode className="h-4 w-4" />
            طباعة باركود النتائج
          </button>
          <button
            onClick={() => setIsTransferModalOpen(true)}
            className="flex items-center gap-2 bg-slate-800 hover:bg-slate-900 text-white px-4 py-2.5 rounded-xl font-bold text-sm shadow-sm transition"
          >
            <ArrowLeftRight className="w-4 h-4" />
            تحويل مخزني
          </button>
          <button
            onClick={() => handleStartCount(warehouses[0]?.id || '')}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl font-bold text-sm shadow-md transition"
          >
            <ClipboardCheck className="w-4 h-4" />
            بدء جرد فعلي
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-500">إجمالي الأصناف بالمستودعات</span>
            <div className="text-2xl font-black text-slate-900 mt-1">{totalItemsCount} صنف</div>
            <span className="text-[11px] text-slate-400">موزعة عبر {warehouses.length} مستودعات نشطة</span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <PackageCheck className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-500">أصناف تحت حد الطلب (منخفضة)</span>
            <div className="text-2xl font-black text-amber-600 mt-1">{lowStockCount} صنف</div>
            <span className="text-[11px] text-amber-600 font-medium">تتطلب إعادة الشراء فوراً</span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
        </div>

        {canManagePrices && <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-500">إجمالي القيمة التقديرية للمخزون</span>
            <div className="text-2xl font-black text-emerald-600 mt-1">{totalStockValuation.toLocaleString()} ج.م</div>
            <span className="text-[11px] text-emerald-600 font-medium">محسوبة على متوسط سعر التكلفة</span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>}
      </div>

      <section className="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-amber-100 bg-amber-50 px-5 py-3">
          <div className="flex items-center gap-2 font-bold text-amber-900">
            <AlertTriangle className="h-5 w-5" />
            تنبيهات صلاحية المخزون
          </div>
          <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-amber-800">
            {expiringLots.length} دفعة منتهية أو خلال 30 يوماً
          </span>
        </div>
        {expiringLots.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-3">الصنف</th>
                  <th className="p-3">المستودع</th>
                  <th className="p-3">الكمية المتبقية</th>
                  <th className="p-3">تاريخ الصلاحية</th>
                  <th className="p-3">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {expiringLots.map((lot) => (
                  <tr key={lot.id} className="border-t border-slate-100">
                    <td className="p-3 font-semibold">
                      {lot.item.nameAr}
                      <span className="mr-2 text-xs text-slate-500">{lot.item.partNumber || lot.item.sku}</span>
                    </td>
                    <td className="p-3">{lot.warehouse.name}</td>
                    <td className="p-3 font-mono">{lot.remainingQuantity}</td>
                    <td className="p-3">{new Date(lot.expiresAt).toLocaleDateString('ar-EG')}</td>
                    <td className="p-3">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                        lot.expired ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {lot.expired ? 'منتهية الصلاحية' : 'قريبة الانتهاء'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-5 text-sm text-slate-500">لا توجد دفعات منتهية أو قريبة من الانتهاء خلال 30 يوماً.</p>
        )}
      </section>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 bg-white px-6 pt-2 rounded-t-2xl">
        <button
          onClick={() => setActiveTab('balances')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 transition ${
            activeTab === 'balances' 
              ? 'border-blue-600 text-blue-600' 
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Boxes className="w-4 h-4" />
          أرصدة المستودعات الحية
        </button>
        <button
          onClick={() => setActiveTab('transfers')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 transition ${
            activeTab === 'transfers' 
              ? 'border-blue-600 text-blue-600' 
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ArrowLeftRight className="w-4 h-4" />
          التحويلات المخزنية ({transfers.length})
        </button>
        <button
          onClick={() => setActiveTab('counts')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 transition ${
            activeTab === 'counts' 
              ? 'border-blue-600 text-blue-600' 
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ClipboardCheck className="w-4 h-4" />
          سجل الجرد والتسويات ({counts.length})
        </button>
        <button
          onClick={() => setActiveTab('dismantling')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 transition ${
            activeTab === 'dismantling' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <PackageCheck className="w-4 h-4" />
          تفكيك محركات/سيارات ({dismantlings.length})
        </button>
      </div>

      {/* Tab 1: Live Balances */}
      {activeTab === 'balances' && (
        <div className="bg-white rounded-b-2xl border border-slate-200 border-t-0 p-6 space-y-4">
          {/* Filter Bar */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 absolute right-3 top-3 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث بالاسم، رقم القطعة، الباركود..."
                className="w-full pr-9 pl-3 py-2 border rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <select
              value={selectedWarehouse}
              onChange={(e) => setSelectedWarehouse(e.target.value)}
              className="border rounded-xl px-3 py-2 text-sm bg-white outline-none"
            >
              <option value="">جميع المستودعات</option>
              {warehouses.map(w => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="border rounded-xl px-3 py-2 text-sm bg-white outline-none"
            >
              <option value="">جميع التصنيفات</option>
              {categories.map(c => (
                <option key={c.id} value={c.id}>{c.nameAr}</option>
              ))}
            </select>

            <button
              onClick={() => setLowStockOnly(!lowStockOnly)}
              className={`flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold border transition ${
                lowStockOnly 
                  ? 'bg-amber-500 text-white border-amber-600' 
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
              أصناف تحت حد الطلب فقط
            </button>
          </div>

          {hasItemSelection && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs text-slate-500">
                  الأصناف المحددة: {selectedItemIds.length}
                </span>
                {hasItemSelection && filteredBalances.length > 0 && (
                  <button
                    type="button"
                    onClick={() => toggleAllVisibleItems(
                      !filteredBalances.every((item) => selectedItemIds.includes(item.id)),
                    )}
                    className="text-xs font-bold text-blue-700 underline underline-offset-2"
                  >
                    {filteredBalances.every((item) => selectedItemIds.includes(item.id))
                      ? 'إلغاء تحديد الأصناف الظاهرة'
                      : 'تحديد كل الأصناف الظاهرة'}
                  </button>
                )}
                {canManageItems && (
                  <button
                    type="button"
                    onClick={() => void handleArchiveItems(selectedItemIds)}
                    disabled={selectedItemIds.length === 0 || archivingItems}
                    className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                    {archivingItems ? 'جارٍ الحذف...' : 'حذف الأصناف المحددة'}
                  </button>
                )}
              </div>
              {canManagePrices && (
                <button
                  type="button"
                  onClick={() => setIsPriceModalOpen(true)}
                  disabled={selectedItemIds.length === 0}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50"
                >
                  تحديث أسعار الأصناف
                </button>
              )}
            </div>
          )}

          {/* Table */}
          <div className="overflow-x-auto border rounded-xl">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b text-xs">
                <tr>
                  {hasItemSelection && (
                    <th className="py-3 px-3 text-center">
                      <input
                        type="checkbox"
                        aria-label="تحديد كل الأصناف الظاهرة"
                        checked={filteredBalances.length > 0 && filteredBalances.every((item) => selectedItemIds.includes(item.id))}
                        onChange={(event) => toggleAllVisibleItems(event.target.checked)}
                        className="accent-blue-600"
                      />
                    </th>
                  )}
                  <th className="py-3 px-4">رقم القطعة / الصنف</th>
                  <th className="py-3 px-4">التصنيف</th>
                  <th className="py-3 px-4">التوزيع بالمستودعات</th>
                  <th className="py-3 px-4">موقع التخزين</th>
                  <th className="py-3 px-4 text-center">الرصيد الكلي</th>
                  <th className="py-3 px-4 text-center">حد الطلب</th>
                  {canManagePrices && (
                    <>
                      <th className="py-3 px-4 text-left">سعر الشراء</th>
                      <th className="py-3 px-4 text-left">سعر البيع</th>
                      <th className="py-3 px-4 text-left">إجمالي القيمة</th>
                    </>
                  )}
                  <th className="py-3 px-4">طباعة</th>
                  {canManageItems && <th className="py-3 px-4">حذف</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={balanceColumnCount} className="text-center py-8 text-slate-400">جاري تحميل بيانات المخزون...</td>
                  </tr>
                ) : filteredBalances.length === 0 ? (
                  <tr>
                    <td colSpan={balanceColumnCount} className="text-center py-8 text-slate-400">لا توجد أصناف تطابق شروط البحث</td>
                  </tr>
                ) : (
                  filteredBalances.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition">
                      {hasItemSelection && (
                        <td className="py-3 px-3 text-center">
                          <input
                            type="checkbox"
                            aria-label={`تحديد ${item.nameAr}`}
                            checked={selectedItemIds.includes(item.id)}
                            onChange={(event) => toggleSelectedItem(item.id, event.target.checked)}
                            className="accent-blue-600"
                          />
                        </td>
                      )}
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{item.nameAr}</div>
                        <div className="text-xs font-mono text-slate-500">{item.partNumber || item.sku}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                          {item.category?.nameAr || '-'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {item.stockBalances?.map((sb: any) => (
                            <span 
                              key={sb.id}
                              className="text-[11px] bg-blue-50 border border-blue-200 text-blue-800 px-1.5 py-0.5 rounded"
                            >
                              {sb.warehouse?.name}: <b>{sb.quantity}</b>
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {editingLocationItemId === item.id ? (
                          <div className="flex min-w-48 items-center gap-1">
                            <input
                              type="text"
                              maxLength={120}
                              autoFocus
                              value={locationDraft}
                              onChange={(e) => setLocationDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleSaveLocation(item.id);
                                }
                                if (e.key === 'Escape') setEditingLocationItemId(null);
                              }}
                              aria-label={`موقع تخزين ${item.nameAr}`}
                              placeholder="ممر، رف، صندوق..."
                              className="w-full rounded-lg border px-2 py-1 text-xs outline-none focus:ring-2 focus:ring-blue-500"
                            />
                            <button
                              type="button"
                              onClick={() => void handleSaveLocation(item.id)}
                              disabled={savingLocation}
                              aria-label="حفظ موقع الصنف"
                              className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                            >
                              <Save className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingLocationItemId(null)}
                              disabled={savingLocation}
                              aria-label="إلغاء تعديل الموقع"
                              className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLocationItemId(item.id);
                              setLocationDraft(item.defaultLocation || '');
                            }}
                            aria-label={`تعديل موقع ${item.nameAr}`}
                            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                            <span>{item.defaultLocation || 'تحديد الموقع'}</span>
                            <Pencil className="h-3 w-3" />
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center font-mono">
                        <span className={`px-2 py-1 rounded-full text-xs font-bold ${
                          item.isLowStock ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                        }`}>
                          {item.totalQuantity} {item.unit?.nameAr || 'قطعة'}
                        </span>
                        {canManageInventory && (
                          <button
                            type="button"
                            onClick={() => openItemEditor(item)}
                            aria-label={`تعديل كمية ${item.nameAr}`}
                            title="تسجيل تسوية كمية"
                            className="mr-1 rounded-lg p-1 text-blue-700 hover:bg-blue-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-xs text-slate-500">
                        {item.minStock}
                      </td>
                      {canManagePrices && (
                        <>
                          <td className="py-3 px-4 text-left font-mono text-xs">
                            <span className="inline-flex items-center gap-1">
                              {(item.purchasePrice || 0).toLocaleString()} ج.م
                              <button
                                type="button"
                                onClick={() => openItemEditor(item)}
                                aria-label={`تعديل سعر شراء ${item.nameAr}`}
                                title="تعديل الأسعار"
                                className="rounded-lg p-1 text-blue-700 hover:bg-blue-50"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            </span>
                          </td>
                          <td className="py-3 px-4 text-left font-mono font-bold text-slate-800">
                            <span className="inline-flex items-center gap-1">
                              {(item.sellPrice || 0).toLocaleString()} ج.م
                              <button
                                type="button"
                                onClick={() => openItemEditor(item)}
                                aria-label={`تعديل سعر بيع ${item.nameAr}`}
                                title="تعديل الأسعار"
                                className="rounded-lg p-1 text-blue-700 hover:bg-blue-50"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            </span>
                          </td>
                          <td className="py-3 px-4 text-left font-mono font-bold text-emerald-700">
                            {(item.totalValue || 0).toLocaleString()} ج.م
                          </td>
                        </>
                      )}
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => handlePrintBarcodes([item])}
                          aria-label={`طباعة باركود ${item.nameAr}`}
                          className="rounded-lg p-2 text-blue-700 hover:bg-blue-50"
                        >
                          <Printer className="h-4 w-4" />
                        </button>
                      </td>
                      {canManageItems && (
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => void handleArchiveItems([item.id])}
                            disabled={archivingItems}
                            aria-label={`حذف ${item.nameAr} من الأصناف النشطة`}
                            title="حذف من القائمة النشطة مع الاحتفاظ بالسجلات التاريخية"
                            className="rounded-lg p-2 text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isPriceModalOpen && canManagePrices && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <form onSubmit={handleBulkPriceUpdate} className="bg-white rounded-2xl shadow-xl max-w-xl w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">تحديث أسعار الأصناف</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs font-bold text-slate-700">
                السعر
                <select
                  value={priceForm.field}
                  onChange={(event) => setPriceForm({ ...priceForm, field: event.target.value as 'purchasePrice' | 'sellPrice' })}
                  className="mt-1 w-full border rounded-xl px-3 py-2 bg-white"
                >
                  <option value="sellPrice">سعر البيع</option>
                  <option value="purchasePrice">سعر الشراء</option>
                </select>
              </label>
              <label className="text-xs font-bold text-slate-700">
                نطاق الأصناف
                <select
                  value={priceForm.targetType}
                  onChange={(event) => setPriceForm({ ...priceForm, targetType: event.target.value as 'selected' | 'category' | 'item' })}
                  className="mt-1 w-full border rounded-xl px-3 py-2 bg-white"
                >
                  <option value="selected">الأصناف المحددة ({selectedItemIds.length})</option>
                  <option value="item">صنف واحد محدد</option>
                  <option value="category">التصنيف المحدد ({categories.find((category) => category.id === selectedCategory)?.nameAr || 'لم يتم اختيار تصنيف'})</option>
                </select>
              </label>
              <label className="text-xs font-bold text-slate-700">
                نوع التعديل
                <select
                  value={priceForm.adjustmentType}
                  onChange={(event) => setPriceForm({ ...priceForm, adjustmentType: event.target.value as 'percentage' | 'amount' })}
                  className="mt-1 w-full border rounded-xl px-3 py-2 bg-white"
                >
                  <option value="percentage">نسبة مئوية</option>
                  <option value="amount">مبلغ ثابت (ج.م)</option>
                </select>
              </label>
              <label className="text-xs font-bold text-slate-700">
                طريقة التعديل
                <select
                  value={priceForm.operation}
                  onChange={(event) => setPriceForm({ ...priceForm, operation: event.target.value as 'increase' | 'decrease' })}
                  className="mt-1 w-full border rounded-xl px-3 py-2 bg-white"
                >
                  <option value="increase">زيادة</option>
                  <option value="decrease">تخفيض</option>
                </select>
              </label>
            </div>
            <label className="block text-xs font-bold text-slate-700">
              {priceForm.adjustmentType === 'percentage' ? 'النسبة المئوية' : 'المبلغ'}
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={priceForm.value}
                onChange={(event) => setPriceForm({ ...priceForm, value: event.target.value })}
                className="mt-1 w-full border rounded-xl px-3 py-2 font-mono"
              />
            </label>
            {priceForm.targetType === 'category' && !selectedCategory && (
              <p className="text-xs text-amber-700">اختر التصنيف المطلوب من قائمة التصنيفات قبل الحفظ.</p>
            )}
            {(priceForm.targetType === 'item' && selectedItemIds.length !== 1) && (
              <p className="text-xs text-amber-700">حدد صنفاً واحداً فقط من الجدول.</p>
            )}
            <div className="flex justify-end gap-2 border-t pt-4">
              <button
                type="button"
                onClick={() => setIsPriceModalOpen(false)}
                className="px-4 py-2 border rounded-xl text-sm font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingPrices}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-sm font-bold"
              >
                {savingPrices ? 'جارٍ التحديث...' : 'تطبيق التحديث'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="inventory-item-editor-title"
            className="max-h-[90vh] w-full max-w-2xl space-y-5 overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="inventory-item-editor-title" className="text-lg font-bold text-slate-900">
                  تعديل بيانات الصنف
                </h3>
                <p className="mt-1 text-sm text-slate-500">{editingItem.nameAr}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                aria-label="إغلاق تعديل الصنف"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {canManagePrices && (
              <form onSubmit={handleSaveItemPrices} className="space-y-3 rounded-xl border border-emerald-100 bg-emerald-50/40 p-4">
                <h4 className="font-bold text-slate-800">أسعار الصنف</h4>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="text-xs font-bold text-slate-700">
                    سعر الشراء المرجعي (ج.م)
                    <input
                      type="number"
                      min="0"
                      max="1000000000"
                      step="0.01"
                      required
                      value={editPurchasePrice}
                      onChange={(event) => setEditPurchasePrice(event.target.value)}
                      className="mt-1 w-full rounded-lg border bg-white px-3 py-2 font-mono"
                    />
                  </label>
                  {Number(editingItem.foreignPrice) > 0 ? (
                    <p className="self-end text-xs text-amber-700">
                      سعر البيع لهذا الصنف محسوب من العملة الأجنبية وهامش الربح؛ عدّله من بيانات الصنف.
                    </p>
                  ) : (
                    <label className="text-xs font-bold text-slate-700">
                      سعر البيع (ج.م)
                      <input
                        type="number"
                        min="0"
                        max="1000000000"
                        step="0.01"
                        required
                        value={editSellPrice}
                        onChange={(event) => setEditSellPrice(event.target.value)}
                        className="mt-1 w-full rounded-lg border bg-white px-3 py-2 font-mono"
                      />
                    </label>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  تعديل سعر الشراء المرجعي لا يغيّر متوسط تكلفة المخزون أو الفواتير السابقة.
                </p>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingItemPrices}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {savingItemPrices ? 'جارٍ حفظ الأسعار...' : 'حفظ الأسعار'}
                  </button>
                </div>
              </form>
            )}

            {canManageInventory && (
              <form onSubmit={handleSubmitStockAdjustment} className="space-y-3 rounded-xl border border-blue-100 bg-blue-50/40 p-4">
                <h4 className="font-bold text-slate-800">تسوية كمية المخزون</h4>
                <p className="text-xs text-slate-600">
                  تُسجّل الكمية كجرد معلّق للمراجعة، ولا يتغير الرصيد قبل اعتماد مستخدم آخر.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-bold text-slate-700">
                    المستودع
                    <select
                      required
                      value={editWarehouseId}
                      onChange={(event) => {
                        const warehouseId = event.target.value;
                        const balance = editingItem.stockBalances?.find(
                          (stock: any) => stock.warehouseId === warehouseId,
                        );
                        setEditWarehouseId(warehouseId);
                        setEditPhysicalQty(String(balance?.quantity ?? 0));
                      }}
                      className="mt-1 w-full rounded-lg border bg-white px-3 py-2"
                    >
                      <option value="">اختر مستودعاً</option>
                      {warehouses.map((warehouse) => (
                        <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs font-bold text-slate-700">
                    الكمية الفعلية
                    <input
                      type="number"
                      min="0"
                      step="1"
                      required
                      value={editPhysicalQty}
                      onChange={(event) => setEditPhysicalQty(event.target.value)}
                      className="mt-1 w-full rounded-lg border bg-white px-3 py-2 font-mono"
                    />
                  </label>
                  <label className="text-xs font-bold text-slate-700">
                    الرصيد الكلي بعد التسوية
                    <input
                      type="text"
                      readOnly
                      value={(() => {
                        const currentQty = editingItem.stockBalances?.find(
                          (stock: any) => stock.warehouseId === editWarehouseId,
                        )?.quantity ?? 0;
                        const physicalQty = Number.isInteger(Number(editPhysicalQty))
                          ? Number(editPhysicalQty)
                          : currentQty;
                        const totalQuantity = Number(editingItem.totalQuantity) || 0;
                        return `${Math.max(0, totalQuantity - currentQty + physicalQty)} ${editingItem.unit?.nameAr || 'قطعة'}`;
                      })()}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 font-mono font-bold text-slate-700"
                    />
                  </label>
                </div>
                <label className="block text-xs font-bold text-slate-700">
                  سبب التسوية
                  <input
                    type="text"
                    required
                    maxLength={500}
                    value={editCountNotes}
                    onChange={(event) => setEditCountNotes(event.target.value)}
                    className="mt-1 w-full rounded-lg border bg-white px-3 py-2"
                    placeholder="مثال: تصحيح نتيجة جرد فعلي"
                  />
                </label>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingStockAdjustment || !editWarehouseId}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {savingStockAdjustment ? 'جارٍ تسجيل الطلب...' : 'تسجيل طلب تسوية الكمية'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Transfers */}
      {activeTab === 'transfers' && (
        <div className="bg-white rounded-b-2xl border border-slate-200 border-t-0 p-6 space-y-4">
          <div className="overflow-x-auto border rounded-xl">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b text-xs">
                <tr>
                  <th className="py-3 px-4">رقم التحويل</th>
                  <th className="py-3 px-4">التاريخ</th>
                  <th className="py-3 px-4">من مستودع</th>
                  <th className="py-3 px-4">إلى مستودع</th>
                  <th className="py-3 px-4">الأصناف المحولة</th>
                  <th className="py-3 px-4">ملاحظات</th>
                  <th className="py-3 px-4 text-center">الحالة</th>
                  <th className="py-3 px-4 text-center">الإجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transfers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-8 text-slate-400">لا توجد عمليات تحويل مسجلة</td>
                  </tr>
                ) : (
                  transfers.map(trf => (
                    <tr key={trf.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono font-bold text-blue-600">{trf.transferNumber}</td>
                      <td className="py-3 px-4 text-xs text-slate-500">{new Date(trf.createdAt).toLocaleDateString('ar-SA')}</td>
                      <td className="py-3 px-4 font-semibold text-rose-700">{trf.fromWarehouse?.name}</td>
                      <td className="py-3 px-4 font-semibold text-emerald-700">{trf.toWarehouse?.name}</td>
                      <td className="py-3 px-4">
                        <div className="text-xs space-y-1">
                          {trf.items?.map((it: any) => (
                            <div key={it.id}>
                              {it.item?.nameAr} - <b className="font-mono">{it.quantity}</b> قطعة
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500">{trf.notes || '-'}</td>
                      <td className="py-3 px-4 text-center">
                        <span className="bg-emerald-100 text-emerald-800 text-xs px-2.5 py-1 rounded-full font-bold">
                          مكتمل
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Stocktaking & Adjustments */}
      {activeTab === 'counts' && (
        <div className="bg-white rounded-b-2xl border border-slate-200 border-t-0 p-6 space-y-4">
          <div className="overflow-x-auto border rounded-xl">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b text-xs">
                <tr>
                  <th className="py-3 px-4">رقم الجرد</th>
                  <th className="py-3 px-4">التاريخ</th>
                  <th className="py-3 px-4">المستودع</th>
                  <th className="py-3 px-4 text-center">عدد الأصناف المجرودة</th>
                  <th className="py-3 px-4 text-center">حالة الفروقات</th>
                  <th className="py-3 px-4">الملاحظات</th>
                  <th className="py-3 px-4 text-center">الحالة</th>
                  <th className="py-3 px-4 text-center">مراجعة الأصناف والفروق</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {counts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-8 text-slate-400">لا توجد سجلات جرد</td>
                  </tr>
                ) : (
                  counts.map(cnt => {
                    const diffCount = cnt.items?.filter((i: any) => i.difference !== 0).length || 0;
                    return (
                      <Fragment key={cnt.id}>
                      <tr className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">{cnt.countNumber}</td>
                        <td className="py-3 px-4 text-xs text-slate-500">{new Date(cnt.createdAt).toLocaleDateString('ar-SA')}</td>
                        <td className="py-3 px-4 font-semibold text-slate-800">{cnt.warehouse?.name}</td>
                        <td className="py-3 px-4 text-center font-mono">{cnt.items?.length || 0}</td>
                        <td className="py-3 px-4 text-center">
                          {diffCount === 0 ? (
                            <span className="text-emerald-700 bg-emerald-50 text-xs px-2 py-0.5 rounded font-bold">
                              مطابق 100%
                            </span>
                          ) : (
                            <span className="text-rose-700 bg-rose-50 text-xs px-2 py-0.5 rounded font-bold">
                              فروقات في {diffCount} صنف
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500">{cnt.notes || '-'}</td>
                        <td className="py-3 px-4 text-center">
                          <span className="bg-blue-100 text-blue-800 text-xs px-2.5 py-1 rounded-full font-bold">
                            {cnt.status === 'PENDING_APPROVAL' ? 'بانتظار الاعتماد' : cnt.status === 'REJECTED' ? 'مرفوض' : 'معتمد ومسوّى'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex flex-col items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setExpandedCountId(expandedCountId === cnt.id ? null : cnt.id)}
                              className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100"
                            >
                              {expandedCountId === cnt.id ? 'إخفاء التفاصيل' : 'عرض الجرد والفروق'}
                            </button>
                            {cnt.status === 'PENDING_APPROVAL' && (user?.role === 'admin' || user?.id !== cnt.createdById) && (
                              <div className="flex justify-center gap-2">
                                <button onClick={() => handleReviewCount(cnt.id, 'approve')} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">اعتماد</button>
                                <button onClick={() => handleReviewCount(cnt.id, 'reject')} className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white">رفض</button>
                              </div>
                            )}
                            {cnt.status === 'REJECTED' && <span className="text-xs text-slate-500">{cnt.rejectionReason}</span>}
                          </div>
                        </td>
                      </tr>
                      {expandedCountId === cnt.id && (
                        <tr>
                          <td colSpan={8} className="bg-slate-50/70 p-4">
                            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                              <table className="w-full text-right text-xs">
                                <thead className="border-b bg-slate-100 text-slate-700">
                                  <tr>
                                    <th className="p-3">الصنف</th>
                                    <th className="p-3 text-center">الكمية الدفترية</th>
                                    <th className="p-3 text-center">الكمية الفعلية</th>
                                    <th className="p-3 text-center">فرق الجرد</th>
                                    <th className="p-3">ملاحظات الصنف</th>
                                    {user?.role === 'admin' && cnt.status === 'PENDING_APPROVAL' && (
                                      <th className="p-3 text-center">مراجعة المدير</th>
                                    )}
                                  </tr>
                                </thead>
                                <tbody className="divide-y">
                                  {(cnt.items || []).map((entry: any) => (
                                    <tr key={entry.id}>
                                      <td className="p-3 font-bold text-slate-900">
                                        {entry.item?.nameAr || '-'}
                                        <div className="mt-0.5 font-mono text-[10px] text-slate-500">{entry.item?.partNumber || entry.item?.sku || ''}</div>
                                      </td>
                                      <td className="p-3 text-center font-mono">{entry.bookQty}</td>
                                      <td className="p-3 text-center font-mono">{entry.physicalQty}</td>
                                      <td className="p-3 text-center">
                                        <span className={`rounded-full px-2 py-1 font-mono font-bold ${
                                          Number(entry.difference) > 0
                                            ? 'bg-emerald-100 text-emerald-800'
                                            : Number(entry.difference) < 0
                                              ? 'bg-rose-100 text-rose-800'
                                              : 'bg-slate-100 text-slate-700'
                                        }`}>
                                          {Number(entry.difference) > 0 ? '+' : ''}{entry.difference}
                                        </span>
                                      </td>
                                      <td className="p-3 text-slate-500">{entry.notes || cnt.notes || '-'}</td>
                                       {user?.role === 'admin' && cnt.status === 'PENDING_APPROVAL' && (
                                         <td className="p-3">
                                           <div className="flex min-w-52 items-center justify-end gap-2">
                                             <input
                                               type="number"
                                               min="0"
                                               step="1"
                                               value={countItemQtyDrafts[entry.id] ?? entry.physicalQty}
                                               onChange={(event) => setCountItemQtyDrafts((current) => ({
                                                 ...current,
                                                 [entry.id]: Math.max(0, Number.parseInt(event.target.value, 10) || 0),
                                               }))}
                                               aria-label={`الكمية المعدلة لـ ${entry.item?.nameAr || 'الصنف'}`}
                                               className="w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-center font-mono"
                                             />
                                             <button
                                               type="button"
                                               onClick={() => handleSaveCountItemQuantity(cnt.id, entry)}
                                               disabled={savingCountItemId === entry.id}
                                               className="rounded-lg bg-blue-600 px-2 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                                             >
                                               حفظ الكمية
                                             </button>
                                             <button
                                               type="button"
                                               onClick={() => handleAskCountItem(cnt.id, entry)}
                                               disabled={savingCountItemId === entry.id}
                                               className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1.5 text-xs font-bold text-amber-800 disabled:opacity-50"
                                             >
                                               استفسار
                                             </button>
                                           </div>
                                         </td>
                                       )}
                                    </tr>
                                  ))}
                                  {(!cnt.items || cnt.items.length === 0) && (
                                    <tr><td colSpan={user?.role === 'admin' && cnt.status === 'PENDING_APPROVAL' ? 6 : 5} className="p-5 text-center text-slate-500">لا توجد أصناف مسجلة لهذا الجرد.</td></tr>
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                      </Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'dismantling' && (
        <div className="grid gap-5 rounded-b-2xl border border-slate-200 border-t-0 bg-white p-6 lg:grid-cols-2">
          <form onSubmit={handleCreateDismantling} className="space-y-3">
            <h2 className="font-bold text-slate-800">تسجيل شراء للتفكيك</h2>
            <input required maxLength={200} value={dismantlingForm.sourceDescription}
              onChange={(event) => setDismantlingForm({ ...dismantlingForm, sourceDescription: event.target.value })}
              placeholder="وصف المصدر (مثال: موتور استيراد)" className="w-full rounded-lg border p-2" />
            <div className="grid grid-cols-2 gap-3">
              <select required value={dismantlingForm.supplierId}
                onChange={(event) => setDismantlingForm({ ...dismantlingForm, supplierId: event.target.value })}
                className="rounded-lg border p-2">
                <option value="">اختر المورد</option>
                {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
              </select>
              <select required value={dismantlingForm.warehouseId}
                onChange={(event) => setDismantlingForm({ ...dismantlingForm, warehouseId: event.target.value })}
                className="rounded-lg border p-2">
                <option value="">اختر المستودع</option>
                {warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
              </select>
            </div>
            <input required type="number" min="0.01" step="0.01" value={dismantlingForm.purchaseCost}
              onChange={(event) => setDismantlingForm({ ...dismantlingForm, purchaseCost: event.target.value })}
              placeholder="تكلفة الشراء الآجلة (ج.م)" className="w-full rounded-lg border p-2" />
            {dismantlingForm.items.map((line, index) => (
              <div key={index} className="grid grid-cols-[1fr_100px] gap-2">
                <select required value={line.itemId} onChange={(event) => setDismantlingForm({
                  ...dismantlingForm,
                  items: dismantlingForm.items.map((entry, row) => row === index ? { ...entry, itemId: event.target.value } : entry),
                })} className="rounded-lg border p-2">
                  <option value="">اختر القطعة الناتجة</option>
                  {balances.map((item) => <option key={item.id} value={item.id}>{item.nameAr} ({item.sku})</option>)}
                </select>
                <input required type="number" min="1" step="1" value={line.quantity} onChange={(event) => setDismantlingForm({
                  ...dismantlingForm,
                  items: dismantlingForm.items.map((entry, row) => row === index ? { ...entry, quantity: Number(event.target.value) } : entry),
                })} className="rounded-lg border p-2" />
              </div>
            ))}
            <div className="flex gap-2">
              <button type="button" onClick={() => setDismantlingForm({
                ...dismantlingForm, items: [...dismantlingForm.items, { itemId: '', quantity: 1 }],
              })} className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-bold">إضافة قطعة</button>
              <button disabled={savingDismantling} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
                {savingDismantling ? 'جارٍ الحفظ...' : 'تسجيل التفكيك'}
              </button>
            </div>
            <p className="text-xs text-slate-500">توزع التكلفة تلقائيًا حسب قيمة البيع التقديرية، وتُحمّل آجلًا على حساب المورد.</p>
          </form>
          <div className="space-y-2">
            <h2 className="font-bold text-slate-800">آخر عمليات التفكيك</h2>
            {dismantlings.length === 0 ? <p className="text-sm text-slate-500">لا توجد عمليات مسجلة.</p> : dismantlings.slice(0, 20).map((record) => (
              <article key={record.id} className="rounded-lg border p-3 text-sm">
                <div className="font-bold">{record.sourceDescription} · {record.supplier.name}</div>
                <div className="text-slate-500">{record.warehouse.name} · {new Date(record.createdAt).toLocaleDateString('ar-EG')}</div>
                <div>{record.items.map((line: any) => `${line.item.nameAr} × ${line.quantity}`).join('، ')}</div>
                {canManagePrices && <div className="font-semibold">{record.purchaseCost.toLocaleString('ar-EG')} ج.م</div>}
              </article>
            ))}
          </div>
        </div>
      )}

      {/* Transfer Modal */}
      {isTransferModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6 border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
              <ArrowLeftRight className="w-5 h-5 text-blue-600" />
              إجراء تحويل مخزني بين المستودعات
            </h3>

            <form onSubmit={handleExecuteTransfer} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">من مستودع:</label>
                  <select
                    required
                    value={transferForm.fromWarehouseId}
                    onChange={(e) => setTransferForm({
                      ...transferForm,
                      fromWarehouseId: e.target.value,
                      toWarehouseId: transferForm.toWarehouseId === e.target.value ? '' : transferForm.toWarehouseId,
                      itemId: '',
                      quantity: 1,
                    })}
                    className="w-full border rounded-xl px-3 py-2 text-sm bg-white outline-none"
                  >
                    <option value="">اختر المستودع المصدر</option>
                    {warehouses.map(w => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">إلى مستودع:</label>
                  <select
                    required
                    value={transferForm.toWarehouseId}
                    onChange={(e) => setTransferForm({ ...transferForm, toWarehouseId: e.target.value })}
                    className="w-full border rounded-xl px-3 py-2 text-sm bg-white outline-none"
                  >
                    <option value="">اختر المستودع الوجهة</option>
                    {warehouses.map(w => (
                      <option key={w.id} value={w.id} disabled={w.id === transferForm.fromWarehouseId}>{w.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">الصنف المراد تحويله:</label>
                <select
                  required
                  value={transferForm.itemId}
                  onChange={(e) => setTransferForm({ ...transferForm, itemId: e.target.value })}
                  className="w-full border rounded-xl px-3 py-2 text-sm bg-white outline-none"
                >
                  <option value="">اختر الصنف</option>
                  {transferableItems.map(b => (
                    <option key={b.id} value={b.id}>
                      {b.nameAr} - ({b.partNumber || b.sku}) - متاح بالمصدر: {
                        b.stockBalances.find((balance: any) => balance.warehouseId === transferForm.fromWarehouseId)?.quantity
                        - b.stockBalances.find((balance: any) => balance.warehouseId === transferForm.fromWarehouseId)?.reservedQty
                      }
                    </option>
                  ))}
                </select>
                {transferForm.fromWarehouseId && transferableItems.length === 0 && (
                  <p className="mt-1 text-xs text-amber-700">لا توجد أصناف متاحة للتحويل من المستودع المحدد.</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">الكمية المحولة:</label>
                <input
                  type="number"
                  min="1"
                  max={transferAvailableQuantity}
                  required
                  disabled={!transferForm.itemId}
                  value={transferForm.quantity}
                  onChange={(e) => setTransferForm({
                    ...transferForm,
                    quantity: Math.min(parseInt(e.target.value) || 1, transferAvailableQuantity),
                  })}
                  className="w-full border rounded-xl px-3 py-2 text-sm outline-none"
                />
                {transferForm.itemId && (
                  <p className="mt-1 text-xs text-slate-500">الكمية المتاحة للتحويل من المصدر: {transferAvailableQuantity}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">ملاحظات / سبب التحويل:</label>
                <input
                  type="text"
                  value={transferForm.notes}
                  onChange={(e) => setTransferForm({ ...transferForm, notes: e.target.value })}
                  placeholder="مثال: تلبية طلب أمر إصلاح بالورشة"
                  className="w-full border rounded-xl px-3 py-2 text-sm outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setIsTransferModalOpen(false)}
                  className="px-4 py-2 border rounded-xl text-sm font-semibold hover:bg-slate-100"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold shadow-md"
                >
                  تأكيد التحويل الآن
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stocktaking Modal */}
      {isCountModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col p-6 border border-slate-200">
            <div className="flex justify-between items-center pb-4 border-b">
              <div>
                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <ClipboardCheck className="w-5 h-5 text-blue-600" />
                  الجرد الأعمى للمستودع
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  حدد الأصناف المطلوب جردها فقط. الأصناف غير المحددة ستظل بأرصدتها الحالية.
                </p>
              </div>
              <select
                value={countWarehouseId}
                onChange={(e) => handleStartCount(e.target.value)}
                className="border rounded-xl px-3 py-1.5 text-xs font-bold bg-slate-50"
              >
                {warehouses.map(w => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </div>

            <form onSubmit={handleSubmitCount} className="flex-1 flex flex-col overflow-hidden pt-4">
              <div className="mb-3 flex items-center gap-3">
                <label className="relative block min-w-0 flex-1">
                  <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={countSearchQuery}
                    onChange={(event) => setCountSearchQuery(event.target.value)}
                    placeholder="ابحث باسم الصنف أو رقم القطعة أو SKU أو الباركود..."
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-10 pl-10 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                  />
                  {countSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setCountSearchQuery('')}
                      aria-label="مسح البحث"
                      className="absolute left-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </label>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const visibleIds = new Set(filteredCountItems.map((item) => item.itemId));
                      setCountItems((current) => current.map((item) => (
                        visibleIds.has(item.itemId) ? { ...item, selected: true } : item
                      )));
                    }}
                    disabled={filteredCountItems.length === 0}
                    className="rounded-lg border px-2 py-1 text-[11px] font-bold text-blue-700 disabled:opacity-40"
                  >
                    تحديد الظاهر
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const visibleIds = new Set(filteredCountItems.map((item) => item.itemId));
                      setCountItems((current) => current.map((item) => (
                        visibleIds.has(item.itemId) ? { ...item, selected: false, physicalQty: '' } : item
                      )));
                    }}
                    disabled={filteredCountItems.length === 0}
                    className="rounded-lg border px-2 py-1 text-[11px] font-bold text-slate-600 disabled:opacity-40"
                  >
                    إلغاء تحديد الظاهر
                  </button>
                  <span className="text-xs text-slate-500">
                    المحدد {selectedCountItems.length}؛ الظاهر {filteredCountItems.length} من {countItems.length}
                  </span>
                </div>
              </div>
              <div className="overflow-y-auto flex-1 border rounded-xl mb-4">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 text-slate-700 sticky top-0 border-b">
                    <tr>
                      <th className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          aria-label="تحديد كل الأصناف الظاهرة للجرد"
                          checked={filteredCountItems.length > 0 && filteredCountItems.every((item) => item.selected)}
                          onChange={(event) => {
                            const selected = event.target.checked;
                            const visibleIds = new Set(filteredCountItems.map((item) => item.itemId));
                            setCountItems((current) => current.map((item) => (
                              visibleIds.has(item.itemId)
                                ? { ...item, selected, ...(selected ? {} : { physicalQty: '' }) }
                                : item
                            )));
                          }}
                          className="accent-blue-600"
                        />
                      </th>
                      <th className="py-2.5 px-3">الصنف / رقم القطعة</th>
                      <th className="py-2.5 px-3 text-center">الكمية الفعلية للأصناف المحددة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCountItems.map((item) => (
                      <tr key={item.itemId} className="hover:bg-slate-50">
                        <td className="py-2 px-3 text-center">
                          <input
                            type="checkbox"
                            aria-label={`تحديد ${item.nameAr} للجرد`}
                            checked={item.selected === true}
                            onChange={(event) => {
                              const selected = event.target.checked;
                              setCountItems((current) => current.map((countItem) => (
                                countItem.itemId === item.itemId
                                  ? { ...countItem, selected, ...(selected ? {} : { physicalQty: '' }) }
                                  : countItem
                              )));
                            }}
                            className="accent-blue-600"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-semibold text-slate-800">{item.nameAr}</div>
                          <div className="font-mono text-[10px] text-slate-400">{item.partNumber}</div>
                        </td>
                        <td className="py-2 px-3 text-center">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={item.physicalQty}
                            disabled={!item.selected}
                            onChange={(e) => {
                              const newItems = [...countItems];
                              const itemIndex = newItems.findIndex((countItem) => countItem.itemId === item.itemId);
                              if (itemIndex < 0) return;
                              newItems[itemIndex] = { ...newItems[itemIndex], physicalQty: e.target.value };
                              setCountItems(newItems);
                            }}
                            aria-label={`الكمية الفعلية: ${item.nameAr}`}
                            className="w-24 text-center border rounded-lg py-1 font-mono font-bold bg-white text-sm outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-400"
                          />
                        </td>
                      </tr>
                    ))}
                    {filteredCountItems.length === 0 && (
                      <tr>
                        <td colSpan={3} className="py-10 text-center text-sm text-slate-400">
                          لا توجد أصناف تطابق البحث
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mb-4">
                <input
                  type="text"
                  value={countNotes}
                  onChange={(e) => setCountNotes(e.target.value)}
                  placeholder="ملاحظات محضر الجرد (مثال: جرد ربع سنوي - فرع القاهرة)..."
                  className="w-full border rounded-xl px-3 py-2 text-xs outline-none"
                />
              </div>

              <div className="flex justify-between items-center border-t pt-4">
                <div className="text-xs text-slate-500">
                  ستظهر الفروقات للمراجع فقط بعد إرسال الجرد؛ ولن تتغير الأرصدة قبل الاعتماد.
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setIsCountModalOpen(false)}
                    className="px-4 py-2 border rounded-xl text-xs font-semibold hover:bg-slate-100"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={selectedCountItems.length === 0}
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md"
                  >
                    إرسال الجرد للمراجعة
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
      {barcodePrintItems && (
        <BarcodePrintDialog
          items={barcodePrintItems}
          onClose={() => setBarcodePrintItems(null)}
          onPrint={printSelectedBarcodes}
        />
      )}
    </div>
  );
};
