import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Package,
  Search,
  Plus,
  Barcode,
  Tag,
  AlertTriangle,
  Edit2,
  Check,
  X,
  Filter,
  Download,
  FileSpreadsheet,
  Printer,
  Upload,
} from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { exportToExcel, exportToPdf } from '../../utils/exports';
import { readExcelRows } from '../../utils/excelImport';
import { printBarcodeLabels } from '../../utils/barcodePrint';
import type { BarcodeLabelItem } from '../../utils/barcodePrint';
import { BarcodePrintDialog } from '../../components/common/BarcodePrintDialog';

const itemExportColumns = [
  ['SKU', (item: any) => item.sku],
  ['اسم الصنف', (item: any) => item.nameAr],
  ['الاسم الإنجليزي', (item: any) => item.nameEn],
  ['الباركود', (item: any) => item.barcode],
  ['رقم القطعة', (item: any) => item.partNumber],
  ['رقم OEM المرجعي', (item: any) => item.oemPartNumber],
  ['درجة الجودة', (item: any) => item.qualityGrade],
  ['المقاس', (item: any) => item.sizeSpec],
  ['الأمبير', (item: any) => item.amperage],
  ['اللزوجة', (item: any) => item.viscosity],
  ['عدد السنون', (item: any) => item.pinCount],
  ['التصنيف', (item: any) => item.category?.name],
  ['الوحدة', (item: any) => item.unit?.name],
  ['الشركة المصنعة', (item: any) => item.manufacturer],
  ['بلد المنشأ', (item: any) => item.countryOfOrigin],
  ['توافق المركبات', (item: any) => item.fitment],
  ['موقع التخزين', (item: any) => item.defaultLocation],
  ['المخزن الافتتاحي', () => ''],
  ['رصيد افتتاحي', () => ''],
  ['سعر الشراء', (item: any) => item.purchasePrice],
  ['سعر البيع', (item: any) => item.sellPrice],
  ['السعر الخاص', (item: any) => item.specialSellPrice],
  ['سعر الجملة', (item: any) => item.wholesaleSellPrice],
  ['سعر الورش', (item: any) => item.workshopSellPrice],
  ['الحد الأدنى', (item: any) => item.minStock],
  ['الحد الأقصى', (item: any) => item.maxStock],
  ['المخزون المتاح', (item: any) => item.availableQuantity ?? item.totalQuantity],
] as const;

const normalizeItemName = (value: string) => value
  .normalize('NFKC')
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[آأإ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/\s+/g, ' ')
  .trim()
  .toLocaleLowerCase();

const normalizeItemCode = (value: string) => value.normalize('NFKC').trim().toLocaleUpperCase();

export const ItemsCatalog: React.FC = () => {
  const { hasPermission } = useAuth();
  const canManagePrices = hasPermission('manage_item_prices');
  const canManageInventory = hasPermission('manage_inventory');
  const [items, setItems] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [units, setUnits] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [exchangeRates, setExchangeRates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingMinStockItemId, setEditingMinStockItemId] = useState<string | null>(null);
  const [minStockDraft, setMinStockDraft] = useState('');
  const [savingMinStockItemId, setSavingMinStockItemId] = useState<string | null>(null);
  const [barcodePrintItems, setBarcodePrintItems] = useState<BarcodeLabelItem[] | null>(null);
  const [importing, setImporting] = useState(false);
  const [importModeDialogOpen, setImportModeDialogOpen] = useState(false);
  const [importActions, setImportActions] = useState({
    prices: false,
    quantities: false,
    newItems: false,
  });
  const [importReport, setImportReport] = useState<{
    created: number;
    updated: number;
    createdCategories: string[];
    duplicates: { row: number; sku: string; reason: string }[];
    errors: { row: number; sku?: string; reason: string }[];
  } | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  // Form State
  const [formData, setFormData] = useState<any>({
    nameAr: '',
    nameEn: '',
    sku: '',
    barcode: '',
    partNumber: '',
    oemPartNumber: '',
    qualityGrade: '',
    sizeSpec: '',
    amperage: '',
    viscosity: '',
    pinCount: '',
    manufacturer: '',
    countryOfOrigin: '',
    fitment: '',
    categoryId: '',
    unitId: '',
    defaultLocation: '',
    minStock: 5,
    maxStock: 50,
    purchasePrice: 0,
    sellPrice: 0,
    specialSellPrice: 0,
    wholesaleSellPrice: 0,
    workshopSellPrice: 0,
    currency: 'EGP',
    foreignPrice: 0,
    profitMarginPct: 25,
    initialWarehouseId: '',
    initialStock: 0,
  });
  const [submitting, setSubmitting] = useState(false);
  const [itemUnits, setItemUnits] = useState<any[]>([]);
  const [itemUnitForm, setItemUnitForm] = useState({
    unitName: '',
    conversionFactor: 1,
    barcode: '',
    retailPrice: 0,
    wholesalePrice: 0,
    fleetPrice: 0,
  });

  const [searchParams] = useSearchParams();
  const { success, error } = useToast();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [itemsRes, catRes, unitRes, whRes] = await Promise.all([
        api.getItems(),
        api.getCategories(),
        api.getUnits(),
        api.getWarehouses(),
      ]);
      setItems(itemsRes.data);
      setCategories(catRes.data);
      setUnits(unitRes.data);
      setWarehouses(whRes.data);
      if (canManagePrices) {
        try {
          const ratesRes = await api.getExchangeRates();
          setExchangeRates(ratesRes.data);
        } catch (ratesError: any) {
          console.error('Could not load exchange rates for item pricing:', ratesError);
          error(ratesError.message || 'تعذر تحميل أسعار العملات');
        }
      }
      if (catRes.data.length > 0) setFormData((prev: any) => ({ ...prev, categoryId: catRes.data[0].id }));
      if (unitRes.data.length > 0) setFormData((prev: any) => ({ ...prev, unitId: unitRes.data[0].id }));
      if (whRes.data.length > 0) setFormData((prev: any) => ({ ...prev, initialWarehouseId: whRes.data[0].id }));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [canManagePrices, error]);

  useEffect(() => {
    void loadData();
    if (searchParams.get('action') === 'new') {
      setModalOpen(true);
    }
  }, [loadData, searchParams]);

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.nameAr.trim() || !formData.categoryId || !formData.unitId) {
      error('يرجى ملء اسم الصنف، التصنيف والوحدة');
      return;
    }
    if (editingItemId && !formData.sku.trim()) {
      error('كود SKU مطلوب عند تعديل الصنف');
      return;
    }
    const otherItems = items.filter((item) => item.id !== editingItemId);
    const sku = normalizeItemCode(formData.sku);
    const barcode = normalizeItemCode(formData.barcode);
    const nameAr = normalizeItemName(formData.nameAr);
    if (sku && otherItems.some((item) => normalizeItemCode(String(item.sku || '')) === sku)) {
      error('كود SKU مستخدم بالفعل في صنف آخر');
      return;
    }
    if (barcode && otherItems.some((item) => normalizeItemCode(String(item.barcode || '')) === barcode)) {
      error('الباركود مستخدم بالفعل في صنف آخر');
      return;
    }
    if (otherItems.some((item) =>
      item.categoryId === formData.categoryId && normalizeItemName(String(item.nameAr || '')) === nameAr,
    )) {
      error('اسم الصنف موجود بالفعل داخل التصنيف المحدد');
      return;
    }

    const minStock = Number(formData.minStock);
    const maxStock = Number(formData.maxStock);
    const initialStock = Number(formData.initialStock);
    const amperage = formData.amperage === '' ? null : Number(formData.amperage);
    const pinCount = formData.pinCount === '' ? null : Number(formData.pinCount);
    const invalidForeignPricing = canManagePrices && (
      !exchangeRates.some((rate) => rate.currencyCode === formData.currency)
      || !Number.isFinite(Number(formData.foreignPrice)) || Number(formData.foreignPrice) < 0
      || !Number.isFinite(Number(formData.profitMarginPct))
      || Number(formData.profitMarginPct) < 0 || Number(formData.profitMarginPct) > 10_000
    );
    if (
      !Number.isInteger(minStock) || minStock < 0 ||
      !Number.isInteger(maxStock) || maxStock < minStock ||
      (amperage !== null && (!Number.isFinite(amperage) || amperage < 0 || amperage > 10000)) ||
      (pinCount !== null && (!Number.isInteger(pinCount) || pinCount < 1 || pinCount > 100)) ||
      (canManagePrices && [formData.purchasePrice, formData.sellPrice, formData.specialSellPrice, formData.wholesaleSellPrice, formData.workshopSellPrice]
        .some((price) => !Number.isFinite(Number(price)) || Number(price) < 0)) ||
      (!editingItemId && (!Number.isInteger(initialStock) || initialStock < 0))
    ) {
      error('تحقق من حدود المخزون؛ يجب أن يكون الحد الأقصى أكبر من أو يساوي الحد الأدنى والكميات أعداداً صحيحة غير سالبة');
      return;
    }
    if (invalidForeignPricing) {
      error('تحقق من العملة والتكلفة الأجنبية وهامش الربح');
      return;
    }
    if (!editingItemId && initialStock > 0 && !formData.initialWarehouseId) {
      error('حدد المخزن الذي سيُسجل فيه الرصيد الافتتاحي');
      return;
    }

    setSubmitting(true);
    try {
      const itemData = {
        nameAr: formData.nameAr.trim(),
        nameEn: formData.nameEn.trim() || null,
        sku: formData.sku.trim(),
        barcode: formData.barcode.trim() || null,
        partNumber: formData.partNumber.trim() || null,
        oemPartNumber: formData.oemPartNumber.trim() || null,
        qualityGrade: formData.qualityGrade || null,
        sizeSpec: formData.sizeSpec.trim() || null,
        amperage,
        viscosity: formData.viscosity.trim() || null,
        pinCount,
        manufacturer: formData.manufacturer.trim() || null,
        countryOfOrigin: formData.countryOfOrigin.trim() || null,
        fitment: formData.fitment.trim() || null,
        categoryId: formData.categoryId,
        unitId: formData.unitId,
        defaultLocation: formData.defaultLocation.trim() || null,
        minStock,
        maxStock,
        ...(canManagePrices ? {
          purchasePrice: Number(formData.purchasePrice),
          sellPrice: Number(formData.sellPrice),
          specialSellPrice: Number(formData.specialSellPrice),
          wholesaleSellPrice: Number(formData.wholesaleSellPrice),
          workshopSellPrice: Number(formData.workshopSellPrice),
          currency: formData.currency,
          foreignPrice: Number(formData.foreignPrice),
          profitMarginPct: Number(formData.profitMarginPct),
        } : {}),
      };
      if (editingItemId) {
        await api.updateItem(editingItemId, itemData);
        success('تم تحديث بيانات الصنف بنجاح');
      } else {
        await api.createItem({
          ...itemData,
          initialWarehouseId: formData.initialWarehouseId,
          initialStock,
        });
        success('تمت إضافة الصنف بنجاح!');
      }
      setEditingItemId(null);
      setModalOpen(false);
      setFormData({
        nameAr: '',
        nameEn: '',
        sku: '',
        barcode: '',
        partNumber: '',
        oemPartNumber: '',
        qualityGrade: '',
        sizeSpec: '',
        amperage: '',
        viscosity: '',
        pinCount: '',
        manufacturer: '',
        countryOfOrigin: '',
        fitment: '',
        categoryId: categories[0]?.id || '',
        unitId: units[0]?.id || '',
        defaultLocation: '',
        minStock: 5,
        maxStock: 50,
        purchasePrice: 0,
        sellPrice: 0,
        specialSellPrice: 0,
        wholesaleSellPrice: 0,
        workshopSellPrice: 0,
        currency: 'EGP',
        foreignPrice: 0,
        profitMarginPct: 25,
        initialWarehouseId: warehouses[0]?.id || '',
        initialStock: 0,
      });
      await loadData();
    } catch (err: any) {
      error(err.response?.data?.error || err.message || 'فشل حفظ الصنف');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditItem = (item: any) => {
    setEditingItemId(item.id);
    setItemUnits([]);
    void api.getItemUnits(item.id)
      .then((response) => setItemUnits(response.data))
      .catch((err: any) => error(err.message || 'تعذر تحميل وحدات الصنف'));
    setFormData({
      nameAr: item.nameAr || '',
      nameEn: item.nameEn || '',
      sku: item.sku || '',
      barcode: item.barcode || '',
      partNumber: item.partNumber || '',
      oemPartNumber: item.oemPartNumber || '',
      qualityGrade: item.qualityGrade || '',
      sizeSpec: item.sizeSpec || '',
      amperage: item.amperage ?? '',
      viscosity: item.viscosity || '',
      pinCount: item.pinCount ?? '',
      manufacturer: item.manufacturer || '',
      countryOfOrigin: item.countryOfOrigin || '',
      fitment: item.fitment || '',
      categoryId: item.categoryId,
      unitId: item.unitId,
      defaultLocation: item.defaultLocation || '',
      minStock: item.minStock ?? 5,
      maxStock: item.maxStock ?? 100,
      purchasePrice: item.purchasePrice ?? 0,
      sellPrice: item.sellPrice ?? 0,
      specialSellPrice: item.specialSellPrice ?? 0,
      wholesaleSellPrice: item.wholesaleSellPrice ?? 0,
      workshopSellPrice: item.workshopSellPrice ?? 0,
      currency: item.currency || 'EGP',
      foreignPrice: item.foreignPrice ?? 0,
      profitMarginPct: item.profitMarginPct ?? 25,
      initialWarehouseId: '',
      initialStock: 0,
    });
    setModalOpen(true);
  };

  const handleStartMinStockEdit = (item: any) => {
    setEditingMinStockItemId(item.id);
    setMinStockDraft(String(item.minStock ?? 0));
  };

  const handleCancelMinStockEdit = () => {
    setEditingMinStockItemId(null);
    setMinStockDraft('');
  };

  const handleSaveMinStock = async (item: any) => {
    const minStock = Number(minStockDraft);
    if (!Number.isSafeInteger(minStock) || minStock < 0 || minStock > item.maxStock) {
      error('حد الطلب يجب أن يكون عدداً صحيحاً غير سالب وألا يتجاوز الحد الأقصى للمخزون');
      return;
    }

    setSavingMinStockItemId(item.id);
    try {
      await api.updateItem(item.id, { minStock });
      setItems((currentItems) => currentItems.map((currentItem) => currentItem.id === item.id
        ? {
          ...currentItem,
          minStock,
          isLowStock: Number(currentItem.totalQuantity) <= minStock,
        }
        : currentItem));
      handleCancelMinStockEdit();
      success('تم تحديث حد الطلب للصنف');
    } catch (err: any) {
      error(err.response?.data?.error || err.message || 'تعذر تحديث حد الطلب');
    } finally {
      setSavingMinStockItemId(null);
    }
  };

  const handleAddItemUnit = async () => {
    if (!editingItemId || !itemUnitForm.unitName.trim() || itemUnitForm.conversionFactor <= 0) {
      error('أدخل اسم الوحدة ومعامل تحويل موجب');
      return;
    }
    try {
      const response = await api.createItemUnit(editingItemId, itemUnitForm);
      setItemUnits((current) => [...current.filter((unit) => unit.id !== response.data.id), response.data]);
      setItemUnitForm({ unitName: '', conversionFactor: 1, barcode: '', retailPrice: 0, wholesalePrice: 0, fleetPrice: 0 });
      success('تمت إضافة وحدة الصنف');
    } catch (err: any) {
      error(err.response?.data?.error || err.message || 'تعذر إضافة وحدة الصنف');
    }
  };

  const handleDeleteItemUnit = async (unitId: string) => {
    try {
      await api.deleteItemUnit(unitId);
      setItemUnits((current) => current.filter((unit) => unit.id !== unitId));
      success('تم حذف وحدة الصنف');
    } catch (err: any) {
      error(err.response?.data?.error || err.message || 'تعذر حذف وحدة الصنف');
    }
  };

  const handleNewItem = () => {
    setEditingItemId(null);
    setFormData({
      nameAr: '',
      nameEn: '',
      sku: '',
      barcode: '',
      partNumber: '',
      oemPartNumber: '',
      qualityGrade: '',
      sizeSpec: '',
      amperage: '',
      viscosity: '',
      pinCount: '',
      manufacturer: '',
      countryOfOrigin: '',
      fitment: '',
      categoryId: categories[0]?.id || '',
      unitId: units[0]?.id || '',
      defaultLocation: '',
      minStock: 5,
      maxStock: 50,
      purchasePrice: 0,
      sellPrice: 0,
      specialSellPrice: 0,
      wholesaleSellPrice: 0,
      workshopSellPrice: 0,
      currency: 'EGP',
      foreignPrice: 0,
      profitMarginPct: 25,
      initialWarehouseId: warehouses[0]?.id || '',
      initialStock: 0,
    });
    setModalOpen(true);
  };

  const filteredItems = items.filter((it) => {
    const matchesCat = selectedCategory === 'ALL' || it.categoryId === selectedCategory;
    const matchesLow = !lowStockOnly || it.isLowStock;
    const matchesQuery =
      !searchQuery ||
      it.nameAr.toLowerCase().includes(searchQuery.toLowerCase()) ||
      it.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (it.barcode && it.barcode.includes(searchQuery)) ||
      (it.partNumber && it.partNumber.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesCat && matchesLow && matchesQuery;
  });

  const exportItems = (format: 'excel' | 'pdf', template = false) => {
    const headers = itemExportColumns.map(([header]) => header);
    const rows = template ? [] : filteredItems.map((item) => itemExportColumns.map(([, value]) => value(item)));
    try {
      if (format === 'excel') {
        const records = rows.map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ''])));
        exportToExcel(
          'كتالوج-الأصناف',
          records.length ? records : [Object.fromEntries(headers.map((header) => [header, '']))],
        );
      } else {
        exportToPdf('كتالوج الأصناف', headers, rows);
      }
    } catch (exportError: any) {
      error(exportError.message || 'تعذر تصدير الأصناف');
    }
  };

  const handlePrintBarcodes = (selectedItems: any[]) => {
    if (selectedItems.length === 0) {
      error('لا توجد أصناف لطباعة باركودها');
      return;
    }
    setBarcodePrintItems(selectedItems);
  };

  const printSelectedBarcodes = (selectedItems: BarcodeLabelItem[]) => {
    try {
      const result = printBarcodeLabels(selectedItems);
      if (result === 'empty') error('لا توجد أصناف لطباعة باركودها');
      if (result === 'blocked') error('يرجى السماح بالنوافذ المنبثقة لطباعة ملصقات الباركود');
      return result === 'opened';
    } catch (printError: any) {
      error(printError.message || 'تعذرت طباعة ملصقات الباركود');
      return false;
    }
  };

  const handleImportItems = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setImporting(true);
    try {
      const rows = await readExcelRows(file);
      const normalizeHeader = (header: string) => header
        .normalize('NFKC')
        .replace(/[\u200B-\u200F\uFEFF]/g, '')
        .replace(/[\u064B-\u065F\u0670]/g, '')
        .trim()
        .toLocaleLowerCase();
      const normalizedHeaders = rows[0].map(normalizeHeader);
      const headerAliases: Record<string, string[]> = {
        sku: ['sku', 'كود الصنف', 'كود sku', 'كود الصنف sku', 'item code'],
        nameAr: ['اسم الصنف', 'الاسم العربي', 'اسم الصنف العربي', 'اسم المنتج', 'namear', 'item name', 'name'],
        nameEn: ['الاسم الإنجليزي', 'الاسم الانجليزي', 'nameen', 'english name'],
        barcode: ['الباركود', 'barcode', 'bar code'],
        partNumber: ['رقم القطعة', 'part number', 'partnumber', 'oem', 'رقم الصنف'],
        oemPartNumber: ['رقم oem المرجعي', 'رقم القطعة الأصلية', 'مرجع oem', 'oem reference', 'oem part number'],
        qualityGrade: ['درجة الجودة', 'تصنيف الجودة', 'الجودة', 'quality grade'],
        sizeSpec: ['المقاس', 'المقاس/الحجم', 'size', 'size spec', 'dimension'],
        amperage: ['الأمبير', 'امبير', 'amperage', 'amp'],
        viscosity: ['اللزوجة', 'درجة اللزوجة', 'viscosity'],
        pinCount: ['عدد السنون', 'عدد البنوز', 'pin count', 'pins'],
        category: ['التصنيف', 'اسم التصنيف', 'category', 'category name', 'الفئة'],
        unit: ['الوحدة', 'unit', 'unit name', 'وحدة القياس'],
        manufacturer: ['الشركة المصنعة', 'manufacturer', 'المصنع'],
        countryOfOrigin: ['بلد المنشأ', 'country of origin', 'countryoforigin', 'بلد الصنع'],
        fitment: ['توافق المركبات', 'توافق السيارة', 'vehicle fitment', 'fitment'],
        defaultLocation: ['موقع التخزين', 'موقع الرف', 'location', 'الموقع'],
        purchasePrice: ['سعر الشراء', 'purchase price', 'purchaseprice', 'تكلفة الشراء'],
        sellPrice: ['سعر البيع', 'sell price', 'sellprice', 'سعر التجزئة'],
        specialSellPrice: ['السعر الخاص', 'special price', 'specialsellprice', 'سعر خاص'],
        wholesaleSellPrice: ['سعر الجملة', 'wholesale price', 'wholesalesellprice'],
        workshopSellPrice: ['سعر الورش', 'سعر ورش الصيانة', 'workshop price', 'workshopsellprice'],
        minStock: ['الحد الأدنى', 'min stock', 'minstock', 'حد الطلب'],
        maxStock: ['الحد الأقصى', 'max stock', 'maxstock'],
        initialStock: ['رصيد افتتاحي', 'المخزون الافتتاحي', 'initial stock', 'initialstock', 'الكمية الافتتاحية'],
        warehouse: ['المخزن الافتتاحي', 'المخزن', 'warehouse', 'المستودع'],
      };
      const columnIndices = Object.fromEntries(
        Object.entries(headerAliases).map(([field, aliases]) => [
          field,
          normalizedHeaders.findIndex((header) => aliases.some((alias) => normalizeHeader(alias) === header)),
        ]),
      );
      const requiredHeaders = ['sku'];
      if (importActions.newItems) requiredHeaders.push('nameAr', 'category', 'unit');
      const priceFields = ['purchasePrice', 'sellPrice', 'specialSellPrice', 'wholesaleSellPrice', 'workshopSellPrice'];
      if (importActions.prices && !priceFields.some((field) => columnIndices[field] >= 0)) {
        requiredHeaders.push('price');
      }
      if (importActions.quantities) requiredHeaders.push('initialStock', 'warehouse');
      const missingHeaders = requiredHeaders.filter((field) => columnIndices[field] < 0);
      if (missingHeaders.length) {
        const labels: Record<string, string> = {
          sku: 'SKU',
          nameAr: 'اسم الصنف',
          category: 'التصنيف',
          unit: 'الوحدة',
          purchasePrice: 'سعر الشراء',
          sellPrice: 'سعر البيع',
          specialSellPrice: 'السعر الخاص',
          wholesaleSellPrice: 'سعر الجملة',
          workshopSellPrice: 'سعر الورش',
          price: 'عمود سعر واحد على الأقل',
          initialStock: 'الكمية الافتتاحية',
          warehouse: 'المخزن',
        };
        const missingLabels = missingHeaders.map((field) => labels[field] || field);
        throw new Error(`الأعمدة المطلوبة في الملف هي: ${missingLabels.join('، ')}`);
      }

      const importRows = rows.slice(1)
        .filter((row) => row.some((value) => value.trim()))
        .map((row) =>
          Object.fromEntries(
            Object.entries(columnIndices)
              .filter(([, column]) => column >= 0)
              .map(([field, column]) => [field, row[column] || '']),
          ),
        );
      if (!importRows.length) throw new Error('لم يتم العثور على صفوف أصناف أسفل عناوين الأعمدة');

      const result = await api.importItems(importRows, importActions);
      setImportReport(result);
      if (result.created > 0 || result.updated > 0) {
        success(`تمت إضافة ${result.created} صنف وتحديث ${result.updated} صنف`);
        await loadData();
      }
      if (result.created === 0 && result.updated === 0) success('اكتملت مراجعة ملف الأصناف؛ راجع تقرير الاستيراد');
    } catch (importError: any) {
      error(importError.message || 'تعذر استيراد ملف الأصناف');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <h1 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Package className="w-5 h-5 text-brand-600" />
            <span>كتالوج وتعريف أصناف قطع الغيار (Items Master)</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            إدارة كروت الأصناف، الباركود، رقم القطعة، مواقع التخزين، وأسعار الشراء والبيع
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handlePrintBarcodes(filteredItems)}
            disabled={filteredItems.length === 0}
            className="flex items-center gap-2 px-3 py-2.5 bg-blue-50 hover:bg-blue-100 text-blue-800 rounded-xl text-xs font-bold disabled:opacity-50"
          >
            <Barcode className="w-4 h-4" />
            <span>طباعة باركود النتائج</span>
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".xlsx,.xls"
            onChange={handleImportItems}
            className="hidden"
            aria-label="استيراد ملف أصناف Excel"
          />
          <button
            onClick={() => setImportModeDialogOpen(true)}
            disabled={importing}
            className="flex items-center gap-2 px-3 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-xl text-xs font-bold disabled:opacity-60"
          >
            <Upload className="w-4 h-4" />
            <span>{importing ? 'جاري الاستيراد...' : 'استيراد Excel'}</span>
          </button>
          <button
            onClick={() => exportItems('excel')}
            className="flex items-center gap-2 px-3 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
          >
            <Download className="w-4 h-4" />
            <span>تصدير Excel</span>
          </button>
          <button
            onClick={() => exportItems('pdf')}
            className="flex items-center gap-2 px-3 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
          >
            <Printer className="w-4 h-4" />
            <span>PDF</span>
          </button>
          <button
            onClick={() => exportItems('excel', true)}
            className="flex items-center gap-2 px-3 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>نموذج Excel</span>
          </button>
          <button
            onClick={handleNewItem}
            className="flex items-center gap-2 px-4 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-bold shadow-md shadow-brand-500/20"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة كارت صنف جديد</span>
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="البحث باسم الصنف، كود الـ SKU، الباركود، رقم القطعة OEM..."
              className="w-full pl-4 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:bg-white focus:border-brand-500 outline-none"
            />
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="py-2 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700"
            >
              <option value="ALL">كافة التصنيفات</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <button
              onClick={() => setLowStockOnly(!lowStockOnly)}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
                lowStockOnly
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>الناقص في المخزون</span>
            </button>
          </div>
        </div>
      </div>

      {/* Items Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold">
              <tr>
                <th className="p-3.5">الكود SKU</th>
                <th className="p-3.5">اسم الصنف ورقم القطعة</th>
                <th className="p-3.5">التصنيف</th>
                <th className="p-3.5">الوحدة</th>
                <th className="p-3.5">موقع الرف</th>
                {canManagePrices && (
                  <>
                    <th className="p-3.5">سعر الشراء</th>
                    <th className="p-3.5">سعر البيع</th>
                  </>
                )}
                <th className="p-3.5">المخزون المتاح</th>
                <th className="p-3.5">حد الطلب</th>
                <th className="p-3.5">الباركود</th>
                <th className="p-3.5">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={canManagePrices ? 11 : 9} className="p-8 text-center text-slate-400">
                    جاري تحميل كتالوج الأصناف...
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={canManagePrices ? 11 : 9} className="p-12 text-center text-slate-400">
                    لا توجد أصناف مطابقة للبحث
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3.5 font-mono font-bold text-slate-700">{item.sku}</td>
                    <td className="p-3.5">
                      <div className="font-bold text-slate-900">{item.nameAr}</div>
                      <div className="text-[11px] text-slate-400 font-mono mt-0.5 flex items-center gap-2">
                        {item.partNumber && <span>OEM: {item.partNumber}</span>}
                        {item.barcode && <span>• باركود: {item.barcode}</span>}
                      </div>
                    </td>
                    <td className="p-3.5 text-slate-600">{item.category?.name}</td>
                    <td className="p-3.5 text-slate-500">{item.unit?.name}</td>
                    <td className="p-3.5 font-mono text-slate-500">{item.defaultLocation || '-'}</td>
                    {canManagePrices && (
                      <>
                        <td className="p-3.5 font-bold text-slate-600 font-mono">{item.purchasePrice} ج.م</td>
                        <td className="p-3.5 font-black text-brand-600 font-mono">{item.sellPrice} ج.م</td>
                      </>
                    )}
                    <td className="p-3.5">
                      <span
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold font-mono ${
                          item.totalQuantity <= 0
                            ? 'bg-rose-100 text-rose-800'
                            : item.isLowStock
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {item.totalQuantity} {item.unit?.symbol}
                      </span>
                    </td>
                    <td className="p-3.5">
                      {editingMinStockItemId === item.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min="0"
                            max={item.maxStock}
                            step="1"
                            autoFocus
                            value={minStockDraft}
                            onChange={(event) => setMinStockDraft(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') void handleSaveMinStock(item);
                              if (event.key === 'Escape') handleCancelMinStockEdit();
                            }}
                            className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-center font-mono"
                          />
                          <button
                            type="button"
                            disabled={savingMinStockItemId === item.id}
                            onClick={() => void handleSaveMinStock(item)}
                            aria-label={`حفظ حد الطلب لـ ${item.nameAr}`}
                            className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={savingMinStockItemId === item.id}
                            onClick={handleCancelMinStockEdit}
                            aria-label={`إلغاء تعديل حد الطلب لـ ${item.nameAr}`}
                            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleStartMinStockEdit(item)}
                          aria-label={`تعديل حد الطلب لـ ${item.nameAr}`}
                          className="flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-slate-500 hover:bg-brand-50 hover:text-brand-700"
                        >
                          <span>{item.minStock}</span>
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                    <td className="p-3.5">
                      <button
                        type="button"
                        onClick={() => handlePrintBarcodes([item])}
                        aria-label={`طباعة باركود ${item.nameAr}`}
                        className="flex items-center gap-1 rounded-lg px-2 py-1 text-blue-700 hover:bg-blue-50"
                      >
                        <Printer className="h-4 w-4" />
                        <span>طباعة</span>
                      </button>
                    </td>
                    <td className="p-3.5">
                      <button
                        type="button"
                        onClick={() => handleEditItem(item)}
                        aria-label={`تعديل بيانات ${item.nameAr}`}
                        className="flex items-center gap-1 rounded-lg px-2 py-1 text-brand-700 hover:bg-brand-50"
                      >
                        <Edit2 className="h-4 w-4" />
                        <span>تعديل</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Item Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 overflow-y-auto max-h-[90vh] space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <Package className="w-5 h-5 text-brand-600" />
                <span>{editingItemId ? 'تعديل كارت الصنف' : 'تعريف كارت صنف جديد (قطع غيار)'}</span>
              </h3>
              <button onClick={() => { setModalOpen(false); setEditingItemId(null); }} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="md:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">اسم الصنف بالعربية *</label>
                  <input
                    type="text"
                    required
                    value={formData.nameAr}
                    onChange={(e) => setFormData({ ...formData, nameAr: e.target.value })}
                    placeholder="مثلاً: فحمات فرامل أمامية كامري سيراميك"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">الاسم بالإنجليزية</label>
                  <input
                    type="text"
                    value={formData.nameEn}
                    onChange={(e) => setFormData({ ...formData, nameEn: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">التصنيف *</label>
                  <select
                    required
                    value={formData.categoryId}
                    onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">الوحدة *</label>
                  <select
                    required
                    value={formData.unitId}
                    onChange={(e) => setFormData({ ...formData, unitId: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.symbol})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">كود الصنف SKU (اختياري)</label>
                  <input
                    type="text"
                    required={Boolean(editingItemId)}
                    value={formData.sku}
                    onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                    placeholder="توليد تلقائي إن ترك فارغاً"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم الباركود</label>
                  <input
                    type="text"
                    value={formData.barcode}
                    onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
                    placeholder="امسح الباركود أو اتركه للتوليد"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">رقم القطعة Part Number (OEM)</label>
                  <input
                    type="text"
                    value={formData.partNumber}
                    onChange={(e) => setFormData({ ...formData, partNumber: e.target.value })}
                    placeholder="مثلاً: 04465-33480"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">مرجع رقم القطعة الأصلي المشترك</label>
                  <input
                    type="text"
                    maxLength={100}
                    value={formData.oemPartNumber}
                    onChange={(e) => setFormData({ ...formData, oemPartNumber: e.target.value })}
                    placeholder="ضع الرقم نفسه على كل البدائل المتوافقة"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">تصنيف الجودة</label>
                  <select
                    value={formData.qualityGrade}
                    onChange={(e) => setFormData({ ...formData, qualityGrade: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  >
                    <option value="">غير محدد</option>
                    <option value="OEM">أصلي وكالة OEM</option>
                    <option value="OES">أصلي مصنع OES</option>
                    <option value="COMMERCIAL_FIRST">تجاري أول</option>
                    <option value="USED_IMPORT">استيراد استعمال</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">المقاس / الحجم</label>
                  <input
                    type="text"
                    maxLength={100}
                    value={formData.sizeSpec}
                    onChange={(e) => setFormData({ ...formData, sizeSpec: e.target.value })}
                    placeholder="مثال: 205/55 R16"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">الأمبير</label>
                  <input
                    type="number"
                    min="0"
                    max="10000"
                    step="0.1"
                    value={formData.amperage}
                    onChange={(e) => setFormData({ ...formData, amperage: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">اللزوجة</label>
                  <input
                    type="text"
                    maxLength={100}
                    value={formData.viscosity}
                    onChange={(e) => setFormData({ ...formData, viscosity: e.target.value })}
                    placeholder="مثال: 5W-30"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">عدد السنون</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    step="1"
                    value={formData.pinCount}
                    onChange={(e) => setFormData({ ...formData, pinCount: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">الشركة المصنعة</label>
                  <input
                    type="text"
                    value={formData.manufacturer}
                    onChange={(e) => setFormData({ ...formData, manufacturer: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">بلد المنشأ</label>
                  <input
                    type="text"
                    value={formData.countryOfOrigin}
                    onChange={(e) => setFormData({ ...formData, countryOfOrigin: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">السيارات المتوافقة</label>
                  <textarea
                    rows={3}
                    maxLength={2000}
                    value={formData.fitment}
                    onChange={(e) => setFormData({ ...formData, fitment: e.target.value })}
                    placeholder={'كل سيارة في سطر: الماركة | الموديل | من سنة | إلى سنة\nتويوتا | كامري | 2018 | 2024'}
                    className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-sm"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">موقع التخزين / الرف</label>
                  <input
                    type="text"
                    value={formData.defaultLocation}
                    onChange={(e) => setFormData({ ...formData, defaultLocation: e.target.value })}
                    placeholder="ممر A - رف 3 - صندوق 12"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                {canManagePrices && (
                  <>
                    <div className="md:col-span-2 rounded-xl border border-sky-200 bg-sky-50 p-3">
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <label className="block font-bold text-slate-700">
                          عملة التكلفة
                          <select
                            value={formData.currency}
                            onChange={(e) => setFormData({ ...formData, currency: e.target.value })}
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5 font-mono"
                          >
                            {exchangeRates.map((rate) => (
                              <option key={rate.currencyCode} value={rate.currencyCode}>
                                {rate.currencyCode} · {rate.globalRate + rate.addedMargin} ج.م
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block font-bold text-slate-700">
                          تكلفة القطعة بالعملة
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={formData.foreignPrice}
                            onChange={(e) => setFormData({ ...formData, foreignPrice: e.target.value })}
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5 font-mono"
                          />
                        </label>
                        <label className="block font-bold text-slate-700">
                          هامش الربح %
                          <input
                            type="number"
                            min="0"
                            max="10000"
                            step="0.1"
                            value={formData.profitMarginPct}
                            onChange={(e) => setFormData({ ...formData, profitMarginPct: e.target.value })}
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5 font-mono"
                          />
                        </label>
                      </div>
                      <p className="mt-2 text-[10px] leading-relaxed text-sky-900">
                        عند إدخال تكلفة أجنبية يُحسب سعر البيع بالجنيه تلقائياً من سعر الصرف وهامش الربح والتقريب المحفوظ.
                      </p>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">سعر الشراء (ج.م)</label>
                      <input
                        type="number"
                        required
                        min="0"
                        step="0.01"
                        value={formData.purchasePrice}
                        onChange={(e) => setFormData({ ...formData, purchasePrice: e.target.value })}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold font-mono"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">سعر البيع (ج.م)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={formData.sellPrice}
                        onChange={(e) => setFormData({ ...formData, sellPrice: e.target.value })}
                        disabled={Number(formData.foreignPrice) > 0}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">السعر الخاص (ج.م)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={formData.specialSellPrice}
                        onChange={(e) => setFormData({ ...formData, specialSellPrice: e.target.value })}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">سعر الجملة (ج.م)</label>
                      <input
                        type="number"
                        min="0"
                        max="1000000000"
                        step="0.01"
                        value={formData.wholesaleSellPrice}
                        onChange={(e) => setFormData({ ...formData, wholesaleSellPrice: e.target.value })}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">سعر الورش (ج.م)</label>
                      <input
                        type="number"
                        min="0"
                        max="1000000000"
                        step="0.01"
                        value={formData.workshopSellPrice}
                        onChange={(e) => setFormData({ ...formData, workshopSellPrice: e.target.value })}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold font-mono"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block font-bold text-slate-700 mb-1">الحد الأدنى للمخزون (حد إعادة الطلب)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={formData.minStock}
                    onChange={(e) => setFormData({ ...formData, minStock: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">الحد الأقصى للمخزون</label>
                  <input
                    type="number"
                    required
                    min={formData.minStock || 0}
                    step="1"
                    value={formData.maxStock}
                    onChange={(e) => setFormData({ ...formData, maxStock: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>

                {!editingItemId && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">مخزن الرصيد الافتتاحي</label>
                    <select
                      value={formData.initialWarehouseId}
                      onChange={(e) => setFormData({ ...formData, initialWarehouseId: e.target.value })}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                    >
                      <option value="">اختر المخزن</option>
                      {warehouses.map((warehouse) => (
                        <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
                      ))}
                    </select>
                  </div>
                )}

                {!editingItemId && <div>
                  <label className="block font-bold text-slate-700 mb-1">رصيد افتتاحي (اختياري)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={formData.initialStock}
                    onChange={(e) => setFormData({ ...formData, initialStock: e.target.value })}
                    placeholder="0"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>}
              </div>

              {editingItemId && (
                <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-black text-amber-950">الوحدات الفرعية للصنف</h4>
                    <span className="text-[10px] text-amber-800">المعامل يحول الوحدة إلى الوحدة الأساسية بالمخزون</span>
                  </div>
                  {itemUnits.length > 0 && (
                    <div className="space-y-2">
                      {itemUnits.map((unit) => (
                        <div key={unit.id} className="grid grid-cols-12 items-center gap-2 rounded-lg bg-white p-2 text-[11px]">
                          <span className="col-span-3 font-bold">{unit.unitName}</span>
                          <span className="col-span-2">× {unit.conversionFactor}</span>
                          <span className="col-span-2">{unit.retailPrice} ج.م</span>
                          <span className="col-span-2">{unit.wholesalePrice} ج.م</span>
                          <span className="col-span-2">{unit.fleetPrice} ج.م</span>
                          <button type="button" onClick={() => void handleDeleteItemUnit(unit.id)} className="col-span-1 text-rose-600">حذف</button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                    <input aria-label="اسم الوحدة" value={itemUnitForm.unitName} onChange={(e) => setItemUnitForm({ ...itemUnitForm, unitName: e.target.value })} placeholder="كرتونة / لفة / جركن" className="rounded-lg border border-slate-200 px-2 py-2" />
                    <input aria-label="معامل التحويل" type="number" min="0.001" step="0.001" value={itemUnitForm.conversionFactor} onChange={(e) => setItemUnitForm({ ...itemUnitForm, conversionFactor: Number(e.target.value) || 0 })} className="rounded-lg border border-slate-200 px-2 py-2" />
                    <input aria-label="باركود الوحدة" value={itemUnitForm.barcode} onChange={(e) => setItemUnitForm({ ...itemUnitForm, barcode: e.target.value })} placeholder="باركود الوحدة" className="rounded-lg border border-slate-200 px-2 py-2" />
                    <input aria-label="سعر المستهلك" type="number" min="0" step="0.01" value={itemUnitForm.retailPrice} onChange={(e) => setItemUnitForm({ ...itemUnitForm, retailPrice: Number(e.target.value) || 0 })} placeholder="سعر المستهلك" className="rounded-lg border border-slate-200 px-2 py-2" />
                    <input aria-label="سعر الجملة" type="number" min="0" step="0.01" value={itemUnitForm.wholesalePrice} onChange={(e) => setItemUnitForm({ ...itemUnitForm, wholesalePrice: Number(e.target.value) || 0 })} placeholder="سعر الجملة" className="rounded-lg border border-slate-200 px-2 py-2" />
                    <input aria-label="سعر الأساطيل" type="number" min="0" step="0.01" value={itemUnitForm.fleetPrice} onChange={(e) => setItemUnitForm({ ...itemUnitForm, fleetPrice: Number(e.target.value) || 0 })} placeholder="سعر الأساطيل" className="rounded-lg border border-slate-200 px-2 py-2" />
                  </div>
                  <button type="button" onClick={() => void handleAddItemUnit()} className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-bold text-white">إضافة وحدة</button>
                </div>
              )}

              <div className="flex gap-2 pt-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-3 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-md shadow-brand-500/20"
                >
                  <Check className="w-4 h-4" />
                  <span>{submitting ? 'جاري الحفظ...' : editingItemId ? 'حفظ التعديلات' : 'حفظ كارت الصنف في المخزن'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setModalOpen(false); setEditingItemId(null); }}
                  className="px-5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {importModeDialogOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div>
              <h3 className="font-bold text-slate-900 text-base">ما نوع التعديل المطلوب؟</h3>
              <p className="text-xs text-slate-500 mt-1">
                اختر عملية واحدة أو أكثر، ثم اختر ملف Excel. يتم مطابقة الأصناف الحالية بواسطة كود SKU.
              </p>
            </div>

            <div className="space-y-3">
              <label className={`flex items-start gap-3 rounded-xl border p-4 ${canManagePrices ? 'border-slate-200 hover:border-brand-300 cursor-pointer' : 'border-slate-100 opacity-60'}`}>
                <input
                  type="checkbox"
                  checked={importActions.prices}
                  disabled={!canManagePrices}
                  onChange={(event) => setImportActions((current) => ({ ...current, prices: event.target.checked }))}
                  className="mt-0.5 h-4 w-4 accent-brand-600"
                />
                <span>
                  <span className="block text-sm font-bold text-slate-900">تعديل الأسعار</span>
                  <span className="block text-xs text-slate-500 mt-1">تحديث أسعار الشراء والبيع الموجودة في الملف.</span>
                </span>
              </label>

              <label className={`flex items-start gap-3 rounded-xl border p-4 ${canManageInventory ? 'border-slate-200 hover:border-brand-300 cursor-pointer' : 'border-slate-100 opacity-60'}`}>
                <input
                  type="checkbox"
                  checked={importActions.quantities}
                  disabled={!canManageInventory}
                  onChange={(event) => setImportActions((current) => ({ ...current, quantities: event.target.checked }))}
                  className="mt-0.5 h-4 w-4 accent-brand-600"
                />
                <span>
                  <span className="block text-sm font-bold text-slate-900">تعديل الكميات</span>
                  <span className="block text-xs text-slate-500 mt-1">تعيين الكمية في المخزن المحدد بالملف.</span>
                </span>
              </label>

              <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 hover:border-brand-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={importActions.newItems}
                  onChange={(event) => setImportActions((current) => ({ ...current, newItems: event.target.checked }))}
                  className="mt-0.5 h-4 w-4 accent-brand-600"
                />
                <span>
                  <span className="block text-sm font-bold text-slate-900">إضافة أصناف جديدة</span>
                  <span className="block text-xs text-slate-500 mt-1">إنشاء الأصناف غير الموجودة في النظام.</span>
                </span>
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button
                onClick={() => setImportModeDialogOpen(false)}
                className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
              >
                إلغاء
              </button>
              <button
                onClick={() => {
                  setImportModeDialogOpen(false);
                  importInputRef.current?.click();
                }}
                disabled={!importActions.prices && !importActions.quantities && !importActions.newItems}
                className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl text-xs disabled:opacity-50"
              >
                متابعة واختيار الملف
              </button>
            </div>
          </div>
        </div>
      )}

      {importReport && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-bold text-slate-900 text-base">تقرير استيراد الأصناف</h3>
                <p className="text-xs text-slate-500 mt-1">
                  تمت إضافة {importReport.created} صنف، وتحديث {importReport.updated} صنف،
                  وتخطي {importReport.duplicates.length + importReport.errors.length} صف.
                </p>
                {importReport.createdCategories.length > 0 && (
                  <p className="text-xs text-slate-600 mt-1">
                    أُنشئت تصنيفات جديدة: {importReport.createdCategories.join('، ')}
                  </p>
                )}
              </div>
              <button onClick={() => setImportReport(null)} aria-label="إغلاق تقرير الاستيراد" className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
              {[...importReport.duplicates, ...importReport.errors]
                .sort((a, b) => a.row - b.row)
                .map((issue, index) => (
                  <div key={`${issue.row}-${index}`} className="flex items-start gap-3 p-3 text-xs">
                    <span className="shrink-0 rounded bg-rose-50 px-2 py-1 font-mono font-bold text-rose-700">
                      صف {issue.row}
                    </span>
                    <span className="font-mono text-slate-500">{issue.sku || '-'}</span>
                    <span className="text-slate-700">{issue.reason}</span>
                  </div>
                ))}
              {importReport.duplicates.length + importReport.errors.length === 0 && (
                <p className="p-6 text-center text-sm text-emerald-700">تم استيراد جميع الصفوف بنجاح.</p>
              )}
            </div>
            <div className="flex justify-end">
              <button onClick={() => setImportReport(null)} className="px-5 py-2 bg-slate-100 hover:bg-slate-200 font-bold rounded-xl text-xs">
                إغلاق
              </button>
            </div>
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
