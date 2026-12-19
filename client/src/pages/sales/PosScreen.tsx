import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import {
  Search,
  Barcode,
  Camera,
  ShoppingCart,
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  Check,
  Printer,
  CreditCard,
  Banknote,
  Split,
  User,
  Package,
  X,
  Pause,
  RotateCcw,
  Sparkles,
  ClipboardList,
} from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { printSalesInvoice } from '../../utils/invoicePrint';
import { getSmartUpsellSuggestions } from '../../utils/smartUpsell';
import { restoreHeldKit } from '../../utils/heldKitRestore';

const matchesVehicleFitment = (fitment: string | null | undefined, vehicle: any) => {
  if (!fitment || !vehicle) return false;
  const normalize = (value: string) => value.trim().toLocaleLowerCase();

  return fitment.split(/\r?\n/).some((line) => {
    const [make, model, fromYear, toYear] = line.split('|').map(normalize);
    if (make !== normalize(vehicle.make) || model !== normalize(vehicle.model)) return false;
    const firstYear = fromYear ? Number(fromYear) : null;
    const lastYear = toYear ? Number(toYear) : null;
    if ((firstYear !== null && !Number.isInteger(firstYear)) || (lastYear !== null && !Number.isInteger(lastYear))) return false;
    return (firstYear === null || vehicle.year >= firstYear) && (lastYear === null || vehicle.year <= lastYear);
  });
};

export const PosScreen: React.FC = () => {
  const [items, setItems] = useState<any[]>([]);
  const [kits, setKits] = useState<any[]>([]);
  const [suggestedAlternatives, setSuggestedAlternatives] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [units, setUnits] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [technicians, setTechnicians] = useState<any[]>([]);
  const [selectedTechnicianId, setSelectedTechnicianId] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [cameraScannerOpen, setCameraScannerOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cart, setCart] = useState<any[]>([]);
  const [heldInvoices, setHeldInvoices] = useState<any[]>([]);
  const [heldInvoicesOpen, setHeldInvoicesOpen] = useState(false);
  const [holdingInvoice, setHoldingInvoice] = useState(false);
  const [trialIssues, setTrialIssues] = useState<any[]>([]);
  const [trialIssuesOpen, setTrialIssuesOpen] = useState(false);
  const [trialMechanicName, setTrialMechanicName] = useState('');
  const [selectedTrialIssueId, setSelectedTrialIssueId] = useState('');
  const [trialIssueInvoiceId, setTrialIssueInvoiceId] = useState('');
  const [trialReturnBarcode, setTrialReturnBarcode] = useState('');
  const [creatingTrialIssue, setCreatingTrialIssue] = useState(false);
  const [recordingTrialReturn, setRecordingTrialReturn] = useState(false);
  const [completingTrialIssue, setCompletingTrialIssue] = useState(false);
  const [shortageRequests, setShortageRequests] = useState<any[]>([]);
  const [shortageNotebookOpen, setShortageNotebookOpen] = useState(false);
  const [shortageRequestModalOpen, setShortageRequestModalOpen] = useState(false);
  const [shortageItemId, setShortageItemId] = useState('');
  const [shortageItemName, setShortageItemName] = useState('');
  const [shortagePartNumber, setShortagePartNumber] = useState('');
  const [shortageRequestedQuantity, setShortageRequestedQuantity] = useState(1);
  const [shortageCustomerId, setShortageCustomerId] = useState('');
  const [shortageCustomerName, setShortageCustomerName] = useState('');
  const [shortageCustomerPhone, setShortageCustomerPhone] = useState('');
  const [savingShortageRequest, setSavingShortageRequest] = useState(false);
  const [freeLineModalOpen, setFreeLineModalOpen] = useState(false);
  const [freeLineName, setFreeLineName] = useState('');
  const [freeLineUnitPrice, setFreeLineUnitPrice] = useState(0);
  const [freeLineQuantity, setFreeLineQuantity] = useState(1);
  const [freeLineAddToInventory, setFreeLineAddToInventory] = useState(false);
  const [freeLineCategoryId, setFreeLineCategoryId] = useState('');
  const [freeLineUnitId, setFreeLineUnitId] = useState('');
  const [freeLineInitialStock, setFreeLineInitialStock] = useState(1);
  const [freeLineCostPrice, setFreeLineCostPrice] = useState(0);
  const [freeLineIsFree, setFreeLineIsFree] = useState(false);
  const [savingFreeLine, setSavingFreeLine] = useState(false);
  const [quickPurchaseOpen, setQuickPurchaseOpen] = useState(false);
  const [quickPurchaseItemQuery, setQuickPurchaseItemQuery] = useState('');
  const [quickPurchaseItemId, setQuickPurchaseItemId] = useState('');
  const [quickPurchaseNewItem, setQuickPurchaseNewItem] = useState(true);
  const [quickPurchaseCategoryId, setQuickPurchaseCategoryId] = useState('');
  const [quickPurchaseUnitId, setQuickPurchaseUnitId] = useState('');
  const [quickPurchaseQuantity, setQuickPurchaseQuantity] = useState(1);
  const [quickPurchaseUnitCost, setQuickPurchaseUnitCost] = useState(0);
  const [quickPurchaseSellPrice, setQuickPurchaseSellPrice] = useState(0);
  const [quickPurchaseSupplierId, setQuickPurchaseSupplierId] = useState('');
  const [quickPurchaseSupplierName, setQuickPurchaseSupplierName] = useState('');
  const [quickPurchaseSupplierPhone, setQuickPurchaseSupplierPhone] = useState('');
  const [quickPurchaseSuppliers, setQuickPurchaseSuppliers] = useState<any[]>([]);
  const [quickPurchaseCashboxes, setQuickPurchaseCashboxes] = useState<any[]>([]);
  const [quickPurchaseCashboxId, setQuickPurchaseCashboxId] = useState('');
  const [quickPurchasePaymentMethod, setQuickPurchasePaymentMethod] = useState<'CASH' | 'CREDIT'>('CREDIT');
  const [savingQuickPurchase, setSavingQuickPurchase] = useState(false);
  const [customers, setCustomers] = useState<any[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [selectedCustomerName, setSelectedCustomerName] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [compatibleOnly, setCompatibleOnly] = useState(false);
  const [discount, setDiscount] = useState<number>(0);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'CARD' | 'CREDIT' | 'SPLIT'>('CASH');
  const [cashPaid, setCashPaid] = useState<number>(0);
  const [cardPaid, setCardPaid] = useState<number>(0);
  const [bankPaid, setBankPaid] = useState<number>(0);
  const [paymentBanks, setPaymentBanks] = useState<{ id: string; bankName: string }[]>([]);
  const [paymentBankId, setPaymentBankId] = useState('');
  const [completedInvoice, setCompletedInvoice] = useState<any>(null);
  const [company, setCompany] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const { hasPermission } = useAuth();
  const canRegisterInventoryItem = hasPermission('manage_items') && hasPermission('manage_item_prices');
  const canQuickPurchase = hasPermission('manage_purchases') && canRegisterInventoryItem;
  const canPayQuickPurchaseCash = hasPermission('manage_cashbox');
  const { success, error } = useToast();
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const trialReturnInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerControlsRef = useRef<{ stop: () => void } | null>(null);
  const barcodeReadRef = useRef(false);

  const loadData = useCallback(async () => {
    try {
      const [itemsRes, catRes, cusRes, companyRes, vehiclesRes] = await Promise.all([
        api.getItems(),
        api.getCategories(),
        api.getCustomers(),
        api.master.getCompany(),
        api.getVehicles(),
      ]);
      setItems(itemsRes.data);
      setCategories(catRes.data);
      setCustomers(cusRes.data);
      setCompany(companyRes.data);
      setVehicles(vehiclesRes.data);
    } catch (err) {
      console.error(err);
    }
    try {
      const techniciansRes = await api.getTechnicians();
      setTechnicians(techniciansRes.data);
    } catch (err) {
      console.error('Could not load technicians:', err);
    }
    if (canRegisterInventoryItem) {
      try {
        const unitsRes = await api.getUnits();
        setUnits(unitsRes.data);
      } catch (err) {
        console.error('Could not load units for POS inventory creation:', err);
      }
    }
    try {
      const response = await api.getHeldPosInvoices();
      setHeldInvoices(response.data);
    } catch (err: any) {
      console.error(err);
      error(err.message || 'تعذر تحميل الفواتير المعلقة');
    }
    try {
      const response = await api.getTrialIssues();
      setTrialIssues(response.data);
    } catch (err) {
      console.error('Could not load mechanic trial issues:', err);
    }
    try {
      const response = await api.getPosShortageRequests();
      setShortageRequests(response.data.requests);
    } catch (err) {
      console.error('Could not load customer shortage requests:', err);
    }
    try {
      const response = await api.getPartKits();
      setKits(response.data);
    } catch (err: any) {
      console.error('Could not load active part kits:', err);
      error(err.message || 'تعذر تحميل الأطقم المتاحة للبيع');
    }
  }, [canRegisterInventoryItem, error]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openTrialIssues = async () => {
    setTrialIssuesOpen(true);
    try {
      const response = await api.getTrialIssues();
      setTrialIssues(response.data);
    } catch (err: any) {
      error(err.message || 'تعذر تحميل أذون التجربة');
    }
  };

  const refreshPosShortageRequests = async () => {
    const response = await api.getPosShortageRequests();
    setShortageRequests(response.data.requests);
  };

  const openShortageNotebook = async () => {
    setShortageNotebookOpen(true);
    try {
      await refreshPosShortageRequests();
    } catch (err: any) {
      error(err.message || 'تعذر تحميل كشكول النواقص');
    }
  };

  const openShortageRequestDialog = (item?: any) => {
    setShortageItemId(item?.id || '');
    setShortageItemName(item?.nameAr || searchQuery.trim());
    setShortagePartNumber(item?.partNumber || '');
    setShortageRequestedQuantity(1);
    setShortageCustomerId(selectedCustomerId);
    setShortageCustomerName('');
    setShortageCustomerPhone('');
    setShortageRequestModalOpen(true);
  };

  const handleCreateShortageRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    const itemName = shortageItemName.trim();
    const customerName = shortageCustomerName.trim();
    const customerPhone = shortageCustomerPhone.trim();
    if (!itemName || !Number.isSafeInteger(shortageRequestedQuantity) || shortageRequestedQuantity < 1) {
      error('أدخل اسم الصنف وكمية صحيحة');
      return;
    }
    if (!shortageCustomerId && (!customerName || !customerPhone)) {
      error('اختر عميلاً مسجلاً أو أدخل اسم العميل ورقم هاتفه للتواصل');
      return;
    }

    setSavingShortageRequest(true);
    try {
      const response = await api.createPosShortageRequest({
        itemId: shortageItemId || null,
        itemName,
        partNumber: shortagePartNumber.trim(),
        requestedQuantity: shortageRequestedQuantity,
        customerId: shortageCustomerId || null,
        customerName: customerName || undefined,
        customerPhone: customerPhone || undefined,
      });
      setShortageRequests((previous) => [
        { ...response.data.request, weekRequestCount: response.data.weekRequestCount },
        ...previous.filter((request) => request.id !== response.data.request.id),
      ]);
      setShortageRequestModalOpen(false);
      success(`تم تسجيل طلب النقص؛ تكرر طلب الصنف ${response.data.weekRequestCount} مرات خلال آخر 7 أيام`);
    } catch (err: any) {
      error(err.message || 'تعذر تسجيل طلب النقص');
    } finally {
      setSavingShortageRequest(false);
    }
  };

  const handleMarkShortageContacted = async (requestId: string) => {
    try {
      await api.markPosShortageRequestContacted(requestId);
      setShortageRequests((previous) => previous.filter((request) => request.id !== requestId));
      success('تم تسجيل التواصل مع العميل');
    } catch (err: any) {
      error(err.message || 'تعذر تسجيل التواصل مع العميل');
    }
  };

  // Add item to cart
  const addToCart = useCallback(async (item: any) => {
    if (item.availableQuantity <= 0) {
      error(`الصنف (${item.nameAr}) غير متوفر في المخزن حالياً!`);
      try {
        const response = await api.getItemAlternatives(item.id);
        const available = response.data.filter((alternative) => alternative.availableQuantity > 0);
        setSuggestedAlternatives(available);
        if (available.length) success(`وجدنا ${available.length} بديلاً متاحاً للصنف`);
      } catch (err: any) {
        error(err.message || 'تعذر تحميل البدائل المتاحة');
      }
      return;
    }

    setSuggestedAlternatives([]);
    let itemUnits: any[] = [];
    try {
      itemUnits = (await api.getItemUnits(item.id)).data || [];
    } catch (err) {
      console.error('Could not load item units:', err);
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.itemId === item.id && i.itemType === 'PART');
      if (existing) {
        if (existing.quantity >= item.availableQuantity) {
          error(`لا يمكن إضافة كمية أكبر من المتاح بالمخزون (${item.availableQuantity})`);
          return prev;
        }
        return prev.map((i) => (
          i.itemId === item.id && i.itemType === 'PART' ? { ...i, quantity: i.quantity + 1 } : i
        ));
      }
      return [
        ...prev,
        {
          cartId: item.id,
          itemId: item.id,
          name: item.nameAr,
          sku: item.sku,
          unitPrice: item.sellPrice,
          costPrice: item.avgCost,
          quantity: 1,
          maxAvailable: item.availableQuantity,
          itemType: 'PART',
          unitId: null,
          conversionFactor: 1,
          itemUnits,
        },
      ];
    });
  }, [error, success]);

  const addKitToCart = (kit: any) => {
    if (trialIssueInvoiceId) {
      error('لا يمكن إضافة طقم إلى فاتورة إذن التجربة');
      return;
    }
    if (kit.availableQuantity < 1) {
      error(`لا تتوفر مكونات كافية من الطقم (${kit.name}) في المخزن الرئيسي`);
      return;
    }
    setSuggestedAlternatives([]);
    setCart((previous) => {
      const existing = previous.find((line) => line.itemType === 'KIT' && line.kitId === kit.id);
      if (existing) {
        if (existing.quantity >= kit.availableQuantity) {
          error(`المتاح من الطقم (${kit.name}) هو ${kit.availableQuantity}`);
          return previous;
        }
        return previous.map((line) => line.cartId === existing.cartId
          ? { ...line, quantity: line.quantity + 1 }
          : line);
      }
      return [...previous, {
        cartId: `kit-${kit.id}-${Date.now()}`,
        itemId: kit.requirements[0]?.itemId,
        kitId: kit.id,
        kitGroupId: `kit-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        kitRequirements: kit.requirements,
        name: kit.name,
        sku: kit.code,
        unitPrice: kit.unitPrice,
        quantity: 1,
        maxAvailable: kit.availableQuantity,
        itemType: 'KIT',
      }];
    });
  };

  const serializeCartLines = (lines: any[]) => lines.flatMap((line) => {
    if (line.itemType === 'KIT') {
      return line.kitRequirements.map((component: any) => ({
        itemId: component.itemId,
        kitId: line.kitId,
        kitGroupId: line.kitGroupId,
        kitQuantity: line.quantity,
        quantity: component.quantity * line.quantity,
        unitPrice: component.unitPrice,
      }));
    }
    return [{
      itemId: line.itemId || null,
      ...(line.itemId ? {} : { description: line.name, itemType: 'LABOR' }),
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      unitId: line.unitId || null,
      conversionFactor: line.conversionFactor || 1,
      isFree: line.isFree === true,
    }];
  });

  // Barcode scanner trigger
  const handleBarcodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleBarcodeValue(barcodeInput);
  };

  const handleBarcodeValue = useCallback(async (value: string) => {
    if (!value.trim()) return;
    try {
      const item = await api.lookupItemByBarcode(value.trim());
      if (item) {
        await addToCart(item);
        setBarcodeInput('');
        if (item.availableQuantity > 0) success(`تمت إضافة: ${item.nameAr}`);
      }
    } catch (err: any) {
      error(err.message || 'لم يتم العثور على صنف بهذا الباركود أو كود SKU');
    }
  }, [addToCart, error, success]);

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

  const updateQuantity = (cartId: string, newQty: number) => {
    if (newQty <= 0) {
      removeFromCart(cartId);
      return;
    }
    setCart((prev) =>
      prev.map((i) => {
        if (i.cartId === cartId) {
          if (i.trialIssueItem && newQty < i.trialRequiredQuantity) {
            error(`لا يمكن خفض كمية القطعة المركبة عن ${i.trialRequiredQuantity}؛ امسح المرتجع الصحيح من إذن التجربة`);
            return i;
          }
          const requiredBaseQuantity = newQty * (Number(i.conversionFactor) > 0 ? Number(i.conversionFactor) : 1);
          if (i.itemId && requiredBaseQuantity > i.maxAvailable) {
            error(`الكمية المطلوبة تتجاوز المتاح بالمخزن (${i.maxAvailable})`);
            return i;
          }
          return { ...i, quantity: newQty };
        }
        return i;
      })
    );
  };

  const updateUnitPrice = (cartId: string, unitPrice: number) => {
    if (!Number.isFinite(unitPrice) || unitPrice < 0) return;
    setCart((prev) => prev.map((item) =>
      item.cartId === cartId && item.itemType !== 'KIT' ? { ...item, unitPrice } : item,
    ));
  };

  const updateItemUnit = (cartId: string, unitId: string) => {
    setCart((prev) => prev.map((item) => {
      if (item.cartId !== cartId) return item;
      if (!unitId) return { ...item, unitId: null, conversionFactor: 1, unitPrice: item.baseUnitPrice ?? item.unitPrice, baseUnitPrice: item.baseUnitPrice ?? item.unitPrice };
      const unit = item.itemUnits?.find((candidate: any) => candidate.id === unitId);
      if (!unit) return item;
      const baseUnitPrice = item.baseUnitPrice ?? item.unitPrice;
      return {
        ...item,
        unitId,
        conversionFactor: Number(unit.conversionFactor) || 1,
        baseUnitPrice,
        unitPrice: Number(unit.retailPrice) > 0 ? Number(unit.retailPrice) : baseUnitPrice,
      };
    }));
  };

  const removeFromCart = (cartId: string) => {
    const line = cart.find((item) => item.cartId === cartId);
    if (trialIssueInvoiceId && line?.trialIssueItem) {
      error('لا يمكن حذف القطعة المركبة من الفاتورة؛ استخدم تفريغ السلة ثم استعد الإذن لتصحيح الكميات');
      return;
    }
    setCart((prev) => prev.filter((i) => i.cartId !== cartId));
  };

  const clearCart = () => {
    setCart([]);
    setDiscount(0);
    setSelectedCustomerId('');
    setSelectedCustomerName('');
    setSelectedVehicleId('');
    setTrialIssueInvoiceId('');
  };

  const handleHoldInvoice = async () => {
    if (trialIssueInvoiceId) {
      error('أكمل فاتورة إذن التجربة أولاً؛ لا يمكن تعليقها دون مرجع الإذن');
      return;
    }
    if (cart.length === 0) {
      error('لا توجد أصناف لتعليق الفاتورة');
      return;
    }
    setHoldingInvoice(true);
    try {
      const response = await api.holdPosInvoice({
        customerId: selectedCustomerId || null,
        customerName: selectedCustomerId ? null : selectedCustomerName.trim() || null,
        vehicleId: selectedVehicleId || null,
        technicianId: selectedTechnicianId || null,
        vehiclePlate: vehiclePlate.trim() || null,
        discount,
        items: serializeCartLines(cart),
      });
      setHeldInvoices((prev) => [response.data, ...prev]);
      clearCart();
      success('تم تعليق الفاتورة ويمكن استعادتها لاحقاً');
    } catch (err: any) {
      error(err.message || 'تعذر تعليق الفاتورة');
    } finally {
      setHoldingInvoice(false);
    }
  };

  const handleResumeHeldInvoice = async (heldInvoice: any) => {
    if (cart.length > 0) {
      error('علّق الفاتورة الحالية أو أفرغ السلة قبل استعادة فاتورة أخرى');
      return;
    }

    const restoredItems = heldInvoice.items
      .filter((heldItem: any) => !heldItem.kitId)
      .map((heldItem: any, index: number) => {
      if (heldItem.itemId === null) {
        return {
          cartId: `held-${heldInvoice.id}-${index}`,
          itemId: null,
          name: heldItem.description,
          sku: '',
          unitPrice: heldItem.unitPrice,
          costPrice: 0,
          quantity: heldItem.quantity,
          maxAvailable: null,
          itemType: 'LABOR',
        };
      }
      const product = items.find((item) => item.id === heldItem.itemId);
      if (!product || product.availableQuantity < heldItem.quantity) return null;
      return {
        cartId: product.id,
        itemId: product.id,
        name: product.nameAr,
        sku: product.sku,
        unitPrice: heldItem.unitPrice,
        costPrice: product.avgCost,
        quantity: heldItem.quantity,
        maxAvailable: product.availableQuantity,
        itemType: 'PART',
      };
    });
    const kitGroups = new Map<string, any[]>();
    for (const heldItem of heldInvoice.items.filter((line: any) => line.kitId)) {
      if (!heldItem.kitGroupId) {
        restoredItems.push(null);
        continue;
      }
      const group = kitGroups.get(heldItem.kitGroupId) || [];
      group.push(heldItem);
      kitGroups.set(heldItem.kitGroupId, group);
    }
    for (const [kitGroupId, group] of kitGroups) {
      const kit = kits.find((entry) => entry.id === group[0].kitId);
      const restoredKit = restoreHeldKit(group, kit);
      if (!restoredKit) {
        restoredItems.push(null);
        continue;
      }
      restoredItems.push({
        cartId: `held-kit-${heldInvoice.id}-${kitGroupId}`,
        itemId: kit.requirements[0]?.itemId,
        kitId: kit.id,
        kitGroupId,
        kitRequirements: restoredKit.kitRequirements,
        name: kit.name,
        sku: kit.code,
        unitPrice: restoredKit.unitPrice,
        costPrice: 0,
        quantity: restoredKit.kitQuantity,
        maxAvailable: kit.availableQuantity,
        itemType: 'KIT',
      });
    }
    if (restoredItems.some((item: any) => item === null)) {
      error('تعذر استعادة الفاتورة: تغير تعريف أحد الأطقم أو لا يكفي المخزون؛ لم تُحذف الفاتورة المعلقة');
      return;
    }

    try {
      await api.deleteHeldPosInvoice(heldInvoice.id);
      setCart(restoredItems);
      setDiscount(heldInvoice.discount);
      setSelectedCustomerId(heldInvoice.customerId || '');
      setSelectedCustomerName(
        heldInvoice.customerName
        || customers.find((customer) => customer.id === heldInvoice.customerId)?.name
        || '',
      );
      setSelectedVehicleId(heldInvoice.vehicleId || '');
      setHeldInvoices((prev) => prev.filter((invoice) => invoice.id !== heldInvoice.id));
      setHeldInvoicesOpen(false);
      success('تمت استعادة الفاتورة والتحقق من أسعار وتوافر الأطقم الحالية');
    } catch (err: any) {
      error(err.message || 'تعذر استعادة الفاتورة المعلقة');
    }
  };

  const handleDeleteHeldInvoice = async (heldInvoice: any) => {
    if (!window.confirm('حذف الفاتورة المعلقة نهائيًا؟')) return;
    try {
      await api.deleteHeldPosInvoice(heldInvoice.id);
      setHeldInvoices((previous) => previous.filter((invoice) => invoice.id !== heldInvoice.id));
      success('تم حذف الفاتورة المعلقة');
    } catch (err: any) {
      error(err.message || 'تعذر حذف الفاتورة المعلقة');
    }
  };

  const handleCreateTrialIssue = async () => {
    if (trialIssueInvoiceId) {
      error('أكمل فاتورة إذن التجربة الحالية قبل إصدار إذن آخر');
      return;
    }
    const mechanicName = trialMechanicName.trim();
    if (!mechanicName) {
      error('اكتب اسم الميكانيكي قبل إصدار إذن التجربة');
      return;
    }
    if (cart.length === 0 || cart.some((line) => !line.itemId || line.itemType === 'KIT')) {
      error('إذن التجربة يقبل أصناف المخزون الفردية فقط؛ أزل الأطقم والبنود الحرة من السلة');
      return;
    }

    setCreatingTrialIssue(true);
    try {
      const response = await api.createTrialIssue({
        mechanicName,
        customerId: selectedCustomerId || null,
        vehicleId: selectedVehicleId || null,
        items: cart.map((line) => ({
          itemId: line.itemId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
        })),
      });
      setTrialIssues((previous) => [response.data, ...previous]);
      setSelectedTrialIssueId(response.data.id);
      setTrialMechanicName('');
      clearCart();
      await loadData();
      success(`صدر إذن التجربة ${response.data.issueNumber} وتم حجز الكمية`);
    } catch (err: any) {
      error(err.message || 'تعذر إصدار إذن التجربة');
    } finally {
      setCreatingTrialIssue(false);
    }
  };

  const handleRecordTrialReturn = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedTrialIssueId) {
      error('اختر إذن التجربة أولاً');
      return;
    }
    const barcode = trialReturnBarcode.trim();
    if (!barcode) {
      error('امسح باركود القطعة المرتجعة');
      return;
    }
    setRecordingTrialReturn(true);
    try {
      const response = await api.recordTrialIssueReturn(selectedTrialIssueId, barcode);
      setTrialIssues((previous) => previous.map((issue) => issue.id === selectedTrialIssueId
        ? {
          ...issue,
          items: issue.items.map((line: any) => line.id === response.data.id
            ? { ...line, returnedQty: response.data.returnedQty }
            : line),
        }
        : issue));
      setTrialReturnBarcode('');
      success(`تم تسجيل مرتجع: ${response.data.item.nameAr}`);
      trialReturnInputRef.current?.focus();
    } catch (err: any) {
      error(err.message || 'تعذر تسجيل القطعة المرتجعة');
      trialReturnInputRef.current?.select();
    } finally {
      setRecordingTrialReturn(false);
    }
  };

  const handleCompleteTrialIssue = async (issue: any) => {
    if (cart.length > 0) {
      error('أكمل الفاتورة الحالية أو أفرغ السلة قبل تحويل إذن التجربة إلى البيع');
      return;
    }
    setCompletingTrialIssue(true);
    try {
      const response = await api.completeTrialIssue(issue.id);
      const invoiceItems = response.data.installedItems.map((line: any) => ({
        cartId: line.itemId,
        itemId: line.itemId,
        name: line.nameAr,
        sku: line.sku,
        unitPrice: line.unitPrice,
        costPrice: 0,
        quantity: line.quantity,
        maxAvailable: line.availableQuantity,
        itemType: 'PART',
        trialIssueItem: true,
        trialRequiredQuantity: line.quantity,
      }));
      setTrialIssues((previous) => previous.map((current) => current.id === issue.id
        ? { ...current, status: response.data.status, completedAt: current.completedAt || new Date().toISOString() }
        : current));
      setCart(invoiceItems);
      setSelectedCustomerId(response.data.customerId || issue.customerId || '');
      setSelectedCustomerName(
        customers.find((customer) => customer.id === (response.data.customerId || issue.customerId))?.name || '',
      );
      setSelectedVehicleId(response.data.vehicleId || issue.vehicleId || '');
      setDiscount(0);
      setTrialIssueInvoiceId(response.data.trialIssueId || '');
      setSelectedTrialIssueId('');
      await loadData();
      if (invoiceItems.length > 0) {
        setTrialIssuesOpen(false);
        success('تم إغلاق الإذن وإضافة القطع المركبة إلى سلة البيع؛ أكمل الدفع لإصدار الفاتورة');
      } else {
        success('تم إغلاق الإذن؛ جميع القطع أُعيدت للمخزن');
      }
    } catch (err: any) {
      error(err.message || 'تعذر إغلاق إذن التجربة');
    } finally {
      setCompletingTrialIssue(false);
    }
  };

  const openFreeLineDialog = () => {
    setFreeLineName('');
    setFreeLineUnitPrice(0);
    setFreeLineQuantity(1);
    setFreeLineAddToInventory(false);
    setFreeLineInitialStock(1);
    setFreeLineCostPrice(0);
    setFreeLineCategoryId(categories[0]?.id || '');
    setFreeLineUnitId(units[0]?.id || '');
    setFreeLineModalOpen(true);
  };

  const openQuickPurchaseDialog = async () => {
    if (!canQuickPurchase) {
      error('لا تملك صلاحية المشتريات وإدارة أسعار الأصناف');
      return;
    }
    try {
      const [supplierResponse, unitResponse, cashboxResponse, categoryResponse] = await Promise.all([
        api.getSuppliers(),
        api.getUnits(),
        canPayQuickPurchaseCash ? api.getCashboxes() : Promise.resolve({ data: [] }),
        categories.length > 0 ? Promise.resolve({ data: categories }) : api.getCategories(),
      ]);
      setQuickPurchaseSuppliers(supplierResponse.data);
      setUnits(unitResponse.data);
      setQuickPurchaseCashboxes(cashboxResponse.data);
      setCategories(categoryResponse.data);
      setQuickPurchaseItemQuery('');
      setQuickPurchaseItemId('');
      setQuickPurchaseNewItem(true);
      setQuickPurchaseCategoryId(categoryResponse.data[0]?.id || '');
      setQuickPurchaseUnitId(unitResponse.data[0]?.id || '');
      setQuickPurchaseQuantity(1);
      setQuickPurchaseUnitCost(0);
      setQuickPurchaseSellPrice(0);
      setQuickPurchaseSupplierId('');
      setQuickPurchaseSupplierName('');
      setQuickPurchaseSupplierPhone('');
      setQuickPurchaseCashboxId(cashboxResponse.data[0]?.id || '');
      setQuickPurchasePaymentMethod('CREDIT');
      setQuickPurchaseOpen(true);
    } catch (err: any) {
      error(err.message || 'تعذر تحميل بيانات الشراء الخارجي');
    }
  };

  const handleQuickPurchaseSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const itemName = quickPurchaseItemQuery.trim();
    const supplierName = quickPurchaseSupplierName.trim();
    if (!canQuickPurchase) {
      error('لا تملك صلاحية تنفيذ الشراء الخارجي السريع');
      return;
    }
    if (quickPurchaseNewItem && (!itemName || !quickPurchaseCategoryId || !quickPurchaseUnitId)) {
      error('أدخل اسم الصنف واختر التصنيف ووحدة القياس');
      return;
    }
    if (!quickPurchaseNewItem && !quickPurchaseItemId) {
      error('ابحث عن صنف مسجل واختره، أو ابدأ إنشاء صنف جديد');
      return;
    }
    if (
      !Number.isSafeInteger(quickPurchaseQuantity)
      || quickPurchaseQuantity < 1
      || !Number.isFinite(quickPurchaseUnitCost)
      || quickPurchaseUnitCost <= 0
      || !Number.isFinite(quickPurchaseSellPrice)
      || quickPurchaseSellPrice < 0
    ) {
      error('أدخل كمية صحيحة وتكلفة شراء موجبة وسعر بيع صالحاً');
      return;
    }
    if (!quickPurchaseSupplierId && !supplierName) {
      error('اختر المورد أو أدخل اسم التاجر');
      return;
    }
    if (quickPurchasePaymentMethod === 'CASH' && (!canPayQuickPurchaseCash || !quickPurchaseCashboxId)) {
      error('اختر الخزينة للسداد النقدي');
      return;
    }

    setSavingQuickPurchase(true);
    try {
      const response = await api.createPosQuickPurchase({
        ...(quickPurchaseNewItem
          ? {
            itemName,
            categoryId: quickPurchaseCategoryId,
            unitId: quickPurchaseUnitId,
          }
          : { itemId: quickPurchaseItemId }),
        quantity: quickPurchaseQuantity,
        unitCost: quickPurchaseUnitCost,
        sellPrice: quickPurchaseSellPrice,
        ...(quickPurchaseSupplierId
          ? { supplierId: quickPurchaseSupplierId }
          : { supplierName, supplierPhone: quickPurchaseSupplierPhone.trim() }),
        paymentMethod: quickPurchasePaymentMethod,
        ...(quickPurchasePaymentMethod === 'CASH' ? { cashboxId: quickPurchaseCashboxId } : {}),
      });
      const product = response.data.item;
      setItems((previous) => [product, ...previous.filter((item) => item.id !== product.id)]);
      setCart((previous) => {
        const existing = previous.find((item) => item.itemId === product.id && !item.trialIssueItem);
        if (existing) {
          return previous.map((item) => item.cartId === existing.cartId
            ? {
              ...item,
              quantity: item.quantity + quickPurchaseQuantity,
              maxAvailable: product.availableQuantity,
            }
            : item);
        }
        return [...previous, {
          cartId: `quick-${product.id}-${Date.now()}`,
          itemId: product.id,
          name: product.nameAr,
          sku: product.sku,
          unitPrice: quickPurchaseSellPrice,
          costPrice: product.avgCost,
          quantity: quickPurchaseQuantity,
          maxAvailable: product.availableQuantity,
          itemType: 'PART',
        }];
      });
      setQuickPurchaseOpen(false);
      success(`تم تسجيل فاتورة الشراء ${response.data.purchaseInvoice.invoiceNumber} وإضافة ${product.nameAr} إلى فاتورة العميل`);
    } catch (err: any) {
      error(err.message || 'تعذر تسجيل الشراء الخارجي');
    } finally {
      setSavingQuickPurchase(false);
    }
  };

  const handleAddFreeLine = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = freeLineName.trim();
    if (!name) {
      error('أدخل وصف البند الحر');
      return;
    }
    if (!Number.isSafeInteger(freeLineQuantity) || freeLineQuantity < 1) {
      error('الكمية يجب أن تكون عددًا صحيحًا موجبًا');
      return;
    }
    if (!Number.isFinite(freeLineUnitPrice) || freeLineUnitPrice < 0) {
      error('سعر الوحدة غير صالح');
      return;
    }

    if (!freeLineAddToInventory) {
      setCart((previous) => [...previous, {
        cartId: `free-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        itemId: null,
        name,
        sku: '',
        unitPrice: freeLineUnitPrice,
        costPrice: 0,
        quantity: freeLineQuantity,
        maxAvailable: null,
        itemType: 'LABOR',
        isFree: freeLineIsFree,
      }]);
      setFreeLineModalOpen(false);
      setFreeLineIsFree(false);
      success('تمت إضافة البند الحر إلى الفاتورة');
      return;
    }

    if (!canRegisterInventoryItem) {
      error('لا تملك صلاحية تسجيل صنف جديد بالمخزون؛ اطلب صلاحية إدارة الأصناف والأسعار');
      return;
    }
    if (!freeLineCategoryId || !freeLineUnitId) {
      error('اختر تصنيف الصنف ووحدة القياس');
      return;
    }
    if (
      !Number.isSafeInteger(freeLineInitialStock)
      || freeLineInitialStock < freeLineQuantity
      || !Number.isFinite(freeLineCostPrice)
      || freeLineCostPrice < 0
    ) {
      error('الرصيد الافتتاحي يجب أن يكون عددًا صحيحًا يغطي كمية البيع، والتكلفة غير سالبة');
      return;
    }

    const normalizeName = (value: string) => value
      .normalize('NFKC')
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[آأإ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ')
      .trim()
      .toLocaleLowerCase();
    if (items.some((item) => item.categoryId === freeLineCategoryId && normalizeName(item.nameAr) === normalizeName(name))) {
      error('يوجد صنف بهذا الاسم في التصنيف؛ ابحث عنه في قائمة الأصناف وأضفه منها');
      return;
    }

    setSavingFreeLine(true);
    try {
      const response = await api.createPosInventoryItem({
        nameAr: name,
        categoryId: freeLineCategoryId,
        unitId: freeLineUnitId,
        sellPrice: freeLineUnitPrice,
        purchasePrice: freeLineCostPrice,
        initialStock: freeLineInitialStock,
        saleQuantity: freeLineQuantity,
      });
      const product = response.data;
      setItems((previous) => [product, ...previous]);
      setCart((previous) => [...previous, {
        cartId: product.id,
        itemId: product.id,
        name: product.nameAr,
        sku: product.sku,
        unitPrice: freeLineUnitPrice,
        costPrice: product.avgCost ?? freeLineCostPrice,
        quantity: freeLineQuantity,
        maxAvailable: product.availableQuantity ?? freeLineInitialStock,
        itemType: 'PART',
        unitId: freeLineUnitId,
        conversionFactor: 1,
        isFree: freeLineIsFree,
      }]);
      setFreeLineModalOpen(false);
      success(`تم تسجيل ${product.nameAr} بالمخزون وإضافته إلى الفاتورة`);
    } catch (err: any) {
      error(err.message || 'تعذر إضافة الصنف إلى المخزون');
    } finally {
      setSavingFreeLine(false);
    }
  };

  // Calculation
  const subtotal = cart.reduce((sum, item) => sum + (item.isFree ? 0 : item.unitPrice * item.quantity), 0);
  const taxable = Math.max(0, subtotal - discount);
  const grandTotal = Math.round((taxable + Number.EPSILON) * 100) / 100;
  const splitTotalPaid = cashPaid + cardPaid + bankPaid;
  const smartUpsells = getSmartUpsellSuggestions(
    items,
    cart.filter((item) => item.itemId).map((item) => ({ itemId: item.itemId, name: item.name, sku: item.sku })),
    3,
  );
  const activeTrialIssues = trialIssues.filter((issue) =>
    issue.status === 'OPEN' || issue.status === 'READY_FOR_INVOICE',
  );
  const selectedTrialIssue = activeTrialIssues.find((issue) => issue.id === selectedTrialIssueId);

  // Open payment modal
  const openPaymentModal = async () => {
    if (cart.length === 0) {
      error('السلة فارغة!');
      return;
    }
    setCashPaid(grandTotal);
    setCardPaid(0);
    setBankPaid(0);
    setPaymentBankId('');
    try {
      const response = await api.getPosPaymentBanks();
      setPaymentBanks(response.data);
      if (response.data.length === 1) setPaymentBankId(response.data[0].id);
    } catch (err: any) {
      setPaymentBanks([]);
      error(err.message || 'تعذر تحميل حسابات إنستاباي');
    }
    setPaymentModalOpen(true);
  };

  // Process checkout
  const handleCheckout = async () => {
    if (paymentMethod === 'SPLIT' && bankPaid > 0 && !paymentBankId) {
      error('اختر حساب إنستاباي لاستلام المبلغ');
      return;
    }
    setLoading(true);
    try {
      const payload = {
        customerId: selectedCustomerId || null,
        customerName: selectedCustomerId ? null : selectedCustomerName.trim() || null,
        vehicleId: selectedVehicleId || null,
        technicianId: selectedTechnicianId || null,
        vehiclePlate: vehiclePlate.trim() || null,
        items: serializeCartLines(cart),
        discount,
        paymentMethod,
        cashPaid: paymentMethod === 'CASH' ? grandTotal : paymentMethod === 'SPLIT' ? cashPaid : 0,
        cardPaid: paymentMethod === 'CARD' ? grandTotal : paymentMethod === 'SPLIT' ? cardPaid : 0,
        bankPaid: paymentMethod === 'SPLIT' ? bankPaid : 0,
        ...(paymentMethod === 'SPLIT' && bankPaid > 0 ? { bankId: paymentBankId } : {}),
        ...(trialIssueInvoiceId ? { trialIssueId: trialIssueInvoiceId } : {}),
        notes: 'عملية بيع سريعة عبر نقطة البيع POS',
      };

      const res = await api.posCheckout(payload);
      if (res.customer?.id) {
        setCustomers((previous) => [
          res.customer,
          ...previous.filter((customer) => customer.id !== res.customer.id),
        ]);
      }
      setCompletedInvoice(res);
      setPaymentModalOpen(false);
      clearCart();
      success(`تم إصدار فاتورة البيع ${res.invoiceNumber} بنجاح!`);
      if (res.whatsappNotification?.sent) {
        success('تم إرسال نسخة PDF للعميل عبر واتساب');
      } else if (res.whatsappNotification?.queued) {
        success('تمت إضافة نسخة الفاتورة إلى قائمة إرسال WhatsApp');
      } else if (selectedCustomerId && res.whatsappNotification?.reason === 'not_configured') {
        error('لم تُرسل الفاتورة عبر واتساب: إعدادات WhatsApp Cloud API غير مكتملة');
      } else if (selectedCustomerId && res.whatsappNotification?.reason === 'no_opt_in_or_number') {
        error('لم تُرسل الفاتورة: رقم واتساب العميل أو موافقته على الاستلام غير مسجل');
      } else if (selectedCustomerId && res.whatsappNotification?.error) {
        error(`تعذر إرسال الفاتورة عبر واتساب: ${res.whatsappNotification.error}`);
      }
      // Refresh inventory items
      loadData();
    } catch (err: any) {
      error(err.message || 'فشلت عملية البيع');
    } finally {
      setLoading(false);
    }
  };

  const handlePrintInvoice = () => {
    try {
      const result = printSalesInvoice(completedInvoice, company, company?.printSettings);
      if (result === 'blocked') error('يرجى السماح بالنوافذ المنبثقة لطباعة الفاتورة');
    } catch (printError: any) {
      error(printError.message || 'تعذرت طباعة الفاتورة');
    }
  };

  // Filter items
  const filteredItems = items.filter((item) => {
    const matchesCat = selectedCategory === 'all' || item.categoryId === selectedCategory;
    const matchesQuery =
      !searchQuery ||
      item.nameAr.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.barcode && item.barcode.includes(searchQuery));
    const vehicle = vehicles.find((entry) => entry.id === selectedVehicleId);
    const matchesFitment = !compatibleOnly || matchesVehicleFitment(item.fitment, vehicle);
    return matchesCat && matchesQuery && matchesFitment;
  });
  const matchingKits = kits.filter((kit) =>
    !searchQuery.trim()
    || kit.name.toLocaleLowerCase().includes(searchQuery.trim().toLocaleLowerCase())
    || kit.code.toLocaleLowerCase().includes(searchQuery.trim().toLocaleLowerCase()),
  );

  const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId);
  const selectedCustomerBalance = Number(selectedCustomer?.currentBalance || 0);
  const selectedCustomerCreditLimit = Number(selectedCustomer?.creditLimit || 0);
  const customerVehicles = vehicles.filter((vehicle) => vehicle.customerId === selectedCustomerId);
  const readyShortageCount = shortageRequests.filter((request) => request.status === 'READY_TO_CONTACT').length;

  return (
    <div className="h-[calc(100vh-7.5rem)] flex flex-col lg:flex-row gap-4">
      {/* 1. Left Catalog Area (Items Grid) */}
      <div className="flex-1 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
        {/* Search & Barcode Header */}
        <div className="p-4 border-b border-slate-200 bg-slate-50/50 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            {/* Barcode Fast Reader */}
            <form onSubmit={handleBarcodeSubmit} className="flex-1 relative">
              <input
                ref={barcodeInputRef}
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder="امسح الباركود أو أدخل كود SKU..."
                className="w-full pl-4 pr-10 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-mono font-medium focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 outline-none"
              />
              <Barcode className="w-5 h-5 text-slate-400 absolute right-3 top-2.5" />
            </form>
            <button
              type="button"
              onClick={() => setCameraScannerOpen(true)}
              className="flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold"
            >
              <Camera className="w-4 h-4" />
              مسح بالكاميرا
            </button>

            {/* Keyword Search */}
            <div className="flex-1 relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="البحث باسم الصنف أو رقم القطعة..."
                className="w-full pl-4 pr-10 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-medium focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 outline-none"
              />
              <Search className="w-5 h-5 text-slate-400 absolute right-3 top-2.5" />
            </div>
          </div>

          {/* Category Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
            <button
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-colors whitespace-nowrap ${
                selectedCategory === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              كافة الأصناف ({items.length})
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedCategory(c.id)}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors whitespace-nowrap ${
                  selectedCategory === c.id
                    ? 'bg-brand-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
          {suggestedAlternatives.length > 0 && (
            <section aria-label="بدائل الصنف غير المتوفر" className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
              <div className="text-xs font-black text-amber-950">بدائل متاحة للصنف غير الموجود بالمخزون</div>
              <div className="flex flex-wrap gap-2">
                {suggestedAlternatives.map((alternative) => (
                  <button
                    key={alternative.id}
                    type="button"
                    onClick={() => addToCart(alternative)}
                    className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-right text-[11px] hover:border-amber-400"
                  >
                    <span className="font-bold">{alternative.nameAr}</span>
                    <span className="mr-2 font-mono text-emerald-700">{alternative.sellPrice} ج.م</span>
                    <span className="mr-2 text-slate-500">متاح {alternative.availableQuantity}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Items Grid */}
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 content-start">
          {matchingKits.slice(0, 12).map((kit) => (
            <button
              key={kit.id}
              type="button"
              onClick={() => addKitToCart(kit)}
              disabled={kit.availableQuantity < 1 || Boolean(trialIssueInvoiceId)}
              className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-right transition hover:border-violet-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="block truncate text-[10px] font-mono text-violet-600">{kit.code} · طقم</span>
              <span className="mt-1 block line-clamp-2 text-xs font-black text-slate-800">{kit.name}</span>
              <span className="mt-2 block text-[10px] text-slate-500">خصم {kit.discountPercent}% · متاح {kit.availableQuantity}</span>
              <span className="mt-1 block text-sm font-black text-violet-800">{kit.unitPrice} ج.م</span>
            </button>
          ))}
          {filteredItems.map((item) => {
            const isOutOfStock = item.availableQuantity <= 0;
            return (
              <div
                key={item.id}
                onClick={() => addToCart(item)}
                className={`p-3 rounded-xl border transition-all flex flex-col justify-between select-none ${
                  isOutOfStock
                    ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                    : 'bg-white border-slate-200 hover:border-brand-400 hover:shadow-md cursor-pointer group'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-[10px] font-mono text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
                      {item.sku}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        isOutOfStock
                          ? 'bg-rose-100 text-rose-700'
                          : item.availableQuantity <= item.minStock
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      المتاح: {item.availableQuantity}
                    </span>
                  </div>

                  <h3 className="text-xs font-bold text-slate-800 line-clamp-2 leading-relaxed group-hover:text-brand-700">
                    {item.nameAr}
                  </h3>
                  {item.defaultLocation && (
                    <div className="text-[10px] text-slate-400 mt-1">الرف: {item.defaultLocation}</div>
                  )}
                </div>

                <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between">
                  <div>
                    <span className="text-sm font-black text-brand-600">{item.sellPrice}</span>
                    <span className="text-[10px] text-slate-400 mr-1">ج.م</span>
                  </div>
                  <button
                    type="button"
                    aria-label={isOutOfStock ? `عرض بدائل ${item.nameAr}` : `إضافة ${item.nameAr} إلى السلة`}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                      isOutOfStock ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500 group-hover:bg-brand-600 group-hover:text-white'
                    }`}
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                {item.availableQuantity < item.minStock && (
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      openShortageRequestDialog(item);
                    }}
                    className="mt-2 w-full rounded-lg bg-amber-100 px-2 py-1.5 text-[10px] font-black text-amber-900 hover:bg-amber-200"
                  >
                    سجل طلب العميل
                  </button>
                )}
              </div>
            );
          })}
          {searchQuery.trim() && filteredItems.length === 0 && matchingKits.length === 0 && (
            <div className="col-span-full flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-amber-300 bg-amber-50 p-6 text-center">
              <p className="text-xs font-bold text-slate-700">الصنف غير موجود في قائمة المخزون</p>
              <button
                type="button"
                onClick={() => openShortageRequestDialog()}
                className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700"
              >
                تسجيل طلب هذا الصنف
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2. Right Cart & Checkout Area */}
      <div className="w-full lg:w-96 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
        {/* Cart Header & Customer Picker */}
        <div className="p-4 border-b border-slate-200 bg-slate-50/50 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-slate-800 text-sm">
              <ShoppingCart className="w-4 h-4 text-brand-600" />
              <span>سلة المبيعات ({cart.length})</span>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
              <button
                type="button"
                onClick={shortageNotebookOpen ? () => setShortageNotebookOpen(false) : openShortageNotebook}
                className="text-[11px] text-amber-700 hover:text-amber-800 font-bold flex items-center gap-1"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                النواقص ({readyShortageCount})
              </button>
              <button
                type="button"
                onClick={trialIssuesOpen ? () => setTrialIssuesOpen(false) : openTrialIssues}
                className="text-[11px] text-indigo-700 hover:text-indigo-800 font-bold flex items-center gap-1"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                أذون التجربة ({activeTrialIssues.length})
              </button>
              {canQuickPurchase && (
                <button
                  type="button"
                  onClick={openQuickPurchaseDialog}
                  title="سجل شراء القطعة وأضفها للفاتورة الحالية دون إغلاقها"
                  className="text-[11px] text-emerald-700 hover:text-emerald-800 font-bold flex items-center gap-1"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  شراء خارجي سريع
                </button>
              )}
              <button
                type="button"
                onClick={openFreeLineDialog}
                title="إضافة بند غير مسجل إلى الفاتورة"
                className="text-[11px] text-violet-700 hover:text-violet-800 font-bold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                بند حر
              </button>
              <button
                type="button"
                onClick={handleHoldInvoice}
                disabled={cart.length === 0 || holdingInvoice || Boolean(trialIssueInvoiceId)}
                title="احفظ الفاتورة الحالية مؤقتاً لخدمة عميل آخر ثم استعدها لاحقاً"
                className="text-[11px] text-amber-700 hover:text-amber-800 font-bold flex items-center gap-1 disabled:opacity-40"
              >
                <Pause className="w-3.5 h-3.5" />
                تعليق
              </button>
              <button
                onClick={() => setHeldInvoicesOpen((open) => !open)}
                className="text-[11px] text-brand-700 hover:text-brand-800 font-bold flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                معلقة ({heldInvoices.length})
              </button>
              {cart.length > 0 && (
                <button
                  onClick={clearCart}
                  className="text-[11px] text-rose-600 hover:text-rose-700 font-bold flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  تفريغ
                </button>
              )}
            </div>
          </div>

          <p className="text-[10px] text-slate-500">
            علّق الفاتورة الحالية لبدء بيع جديد، ثم استعدها من قائمة الفواتير المعلقة.
          </p>

          {heldInvoicesOpen && (
            <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2">
              {heldInvoices.length === 0 ? (
                <p className="py-2 text-center text-[11px] text-slate-500">لا توجد فواتير معلقة</p>
              ) : heldInvoices.map((invoice) => {
                const customerName = customers.find((customer) => customer.id === invoice.customerId)?.name || 'عميل نقدي';
                const total = invoice.items.reduce(
                  (sum: number, item: any) => sum + item.unitPrice * item.quantity,
                  0,
                ) - invoice.discount;
                return (
                  <div key={invoice.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5">
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-bold text-slate-700">{customerName}</div>
                      <div className="text-[10px] text-slate-500">وقت التعليق: {Math.max(0, total).toFixed(2)} ج.م</div>
                      <div className="text-[9px] text-slate-400">
                        {invoice.items.length} بند · {new Date(invoice.createdAt).toLocaleString('ar-EG')}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        onClick={() => handleResumeHeldInvoice(invoice)}
                        className="rounded-md bg-brand-50 px-2 py-1 text-[10px] font-bold text-brand-700 hover:bg-brand-100"
                      >
                        استعادة
                      </button>
                      <button
                        onClick={() => void handleDeleteHeldInvoice(invoice)}
                        aria-label="حذف الفاتورة المعلقة"
                        className="rounded-md bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100"
                        title="حذف الفاتورة المعلقة"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {shortageNotebookOpen && (
            <section aria-label="كشكول نواقص العملاء" className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-black text-amber-950">كشكول نواقص العملاء</h3>
                  <p className="mt-0.5 text-[10px] text-amber-800">تظهر الطلبات التي تنتظر التوريد أو تحتاج اتصالاً بالعميل.</p>
                </div>
                <button type="button" onClick={openShortageNotebook} className="text-[10px] font-bold text-amber-800 hover:text-amber-950">تحديث</button>
              </div>
              {shortageRequests.length === 0 ? (
                <p className="rounded-lg bg-white px-3 py-2 text-center text-[11px] text-slate-500">لا توجد طلبات مفتوحة</p>
              ) : (
                <div className="max-h-64 space-y-2 overflow-y-auto">
                  {shortageRequests.map((request) => {
                    const phone = String(request.customerPhone || '').replace(/[^\d+]/g, '');
                    const ready = request.status === 'READY_TO_CONTACT';
                    return (
                      <article key={request.id} className="rounded-lg border border-amber-100 bg-white p-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-[11px] font-black text-slate-900">{request.itemName}</p>
                            <p className="mt-0.5 text-[10px] text-slate-600">
                              {request.customerName} · الكمية {request.requestedQuantity}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              طلب الصنف {request.weekRequestCount} مرات خلال 7 أيام
                              {request.partNumber ? ` · ${request.partNumber}` : ''}
                            </p>
                          </div>
                          <span className={`shrink-0 rounded-md px-1.5 py-1 text-[9px] font-black ${ready ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                            {ready ? 'وصل — اتصل بالعميل' : 'بانتظار التوريد'}
                          </span>
                        </div>
                        {request.recommendation && (
                          <p className="mt-1.5 rounded-md bg-violet-50 px-2 py-1 text-[10px] font-bold text-violet-800">
                            أرخص عرض محفوظ: {request.recommendation.supplierName} · {Number(request.recommendation.netUnitPrice).toLocaleString()} ج.م
                          </p>
                        )}
                        <div className="mt-2 flex items-center justify-end gap-2">
                          {phone && (
                            <a href={`tel:${phone}`} className="rounded-md bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100">
                              اتصال {request.customerPhone}
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => handleMarkShortageContacted(request.id)}
                            className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-200"
                          >
                            تم التواصل
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {trialIssuesOpen && (
            <section aria-label="أذون تجربة الميكانيكية" className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-black text-indigo-950">أذون تجربة الميكانيكية</h3>
                  <p className="mt-1 text-[10px] text-indigo-800">يُحجز المخزون عند الإصدار، والقطع غير المرتجعة تُنقل إلى سلة البيع عند الإغلاق.</p>
                </div>
                <button type="button" onClick={() => setTrialIssuesOpen(false)} aria-label="إغلاق أذون التجربة" className="rounded-lg p-1 text-slate-500 hover:bg-white">
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2 rounded-lg border border-white bg-white p-2">
                <label className="block text-[10px] font-bold text-slate-700">
                  اسم الميكانيكي
                  <input
                    value={trialMechanicName}
                    onChange={(event) => setTrialMechanicName(event.target.value)}
                    maxLength={120}
                    placeholder="اسم الميكانيكي المستلم"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleCreateTrialIssue}
                  disabled={creatingTrialIssue || cart.length === 0 || Boolean(trialIssueInvoiceId)}
                  className="w-full rounded-lg bg-indigo-700 px-3 py-2 text-[11px] font-black text-white hover:bg-indigo-800 disabled:opacity-50"
                >
                  {creatingTrialIssue ? 'جارٍ حجز الكمية...' : `إصدار إذن من السلة (${cart.length} بند)`}
                </button>
              </div>

              <div className="max-h-36 space-y-1.5 overflow-y-auto">
                {activeTrialIssues.length === 0 ? (
                  <p className="rounded-lg bg-white p-2 text-center text-[10px] text-slate-500">لا توجد أذون تحت الإجراء</p>
                ) : activeTrialIssues.map((issue) => (
                  <button
                    key={issue.id}
                    type="button"
                    onClick={() => setSelectedTrialIssueId(issue.id)}
                    className={`w-full rounded-lg border p-2 text-right ${selectedTrialIssueId === issue.id ? 'border-indigo-500 bg-white' : 'border-indigo-100 bg-white/70'}`}
                  >
                    <span className="block text-[10px] font-black text-slate-800">{issue.issueNumber} · {issue.mechanicName}</span>
                    <span className="mt-0.5 block text-[9px] text-slate-500">
                      {issue.status === 'READY_FOR_INVOICE' ? 'جاهز للفوترة' : issue.warehouse?.name}
                      {' · '}{new Date(issue.createdAt).toLocaleString('ar-EG')}
                    </span>
                  </button>
                ))}
              </div>

              {selectedTrialIssue?.status === 'OPEN' && (
                <div className="space-y-2 rounded-lg border border-indigo-100 bg-white p-2">
                  <div className="space-y-1">
                    {selectedTrialIssue.items.map((line: any) => (
                      <div key={line.id} className="flex justify-between gap-2 text-[10px]">
                        <span className="truncate font-bold text-slate-700">{line.item.nameAr}</span>
                        <span className="shrink-0 text-slate-500">مرتجع {line.returnedQty} من {line.quantity}</span>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleRecordTrialReturn} className="flex gap-1.5">
                    <input
                      ref={trialReturnInputRef}
                      autoFocus
                      value={trialReturnBarcode}
                      onChange={(event) => setTrialReturnBarcode(event.target.value)}
                      placeholder="امسح باركود القطعة المرتجعة"
                      maxLength={100}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-[11px]"
                    />
                    <button
                      type="submit"
                      disabled={recordingTrialReturn}
                      className="rounded-lg bg-slate-800 px-3 py-2 text-[10px] font-bold text-white disabled:opacity-50"
                    >
                      تسجيل
                    </button>
                  </form>
                  <button
                    type="button"
                    onClick={() => handleCompleteTrialIssue(selectedTrialIssue)}
                    disabled={completingTrialIssue}
                    className="w-full rounded-lg bg-emerald-700 px-3 py-2 text-[10px] font-black text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    {completingTrialIssue ? 'جارٍ إغلاق الإذن...' : 'إغلاق الإذن وتحويل المركب إلى البيع'}
                  </button>
                </div>
              )}
              {selectedTrialIssue?.status === 'READY_FOR_INVOICE' && (
                <div className="space-y-2 rounded-lg border border-emerald-100 bg-white p-2">
                  <p className="text-[10px] leading-relaxed text-emerald-900">
                    تم استلام القطع المرتجعة؛ القطع غير المرتجعة جاهزة لإضافتها إلى الفاتورة.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleCompleteTrialIssue(selectedTrialIssue)}
                    disabled={completingTrialIssue}
                    className="w-full rounded-lg bg-emerald-700 px-3 py-2 text-[10px] font-black text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    {completingTrialIssue ? 'جارٍ تحميل القطع...' : 'تحميل القطع المركبة إلى سلة البيع'}
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Customer Selection */}
          <div className="relative">
            <input
              type="text"
              list="pos-customer-options"
              value={selectedCustomerName}
              onChange={(event) => {
                const name = event.target.value;
                const matchingCustomer = customers.find(
                  (customer) => customer.name?.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase(),
                );
                setSelectedCustomerName(name);
                setSelectedCustomerId(matchingCustomer?.id || '');
                if (!matchingCustomer || matchingCustomer.id !== selectedCustomerId) setSelectedVehicleId('');
              }}
              maxLength={150}
              placeholder="اسم العميل (اختياري)"
              aria-label="اسم العميل"
              className="w-full py-2 pr-8 pl-3 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:border-brand-500"
            />
            <datalist id="pos-customer-options">
              {customers.filter((customer) => customer.active !== false).map((customer) => (
                <option key={customer.id} value={customer.name}>
                  {customer.phone ? `${customer.phone} - ${customer.customerType === 'COMPANY' ? 'شركة' : 'فرد'}` : ''}
                </option>
              ))}
            </datalist>
            <User className="w-4 h-4 text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
          </div>
          <p className="text-[10px] text-slate-500">
            اكتب اسم عميل جديد وسيتم تسجيله تلقائيًا مع الفاتورة.
          </p>
          {selectedCustomer && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">مديونية العميل الحالية</span>
                <span className="font-black">
                  {selectedCustomerBalance.toLocaleString()} ج.م
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-amber-800">
                <span>الحد الائتماني</span>
                <span>
                  {selectedCustomerCreditLimit > 0
                    ? `${selectedCustomerCreditLimit.toLocaleString()} ج.م`
                    : 'غير محدد'}
                </span>
              </div>
              {selectedCustomerCreditLimit > 0 && (
                <div className="mt-1 flex items-center justify-between gap-2 text-amber-800">
                  <span>المتاح للبيع الآجل</span>
                  <span>{Math.max(0, selectedCustomerCreditLimit - selectedCustomerBalance).toLocaleString()} ج.م</span>
                </div>
              )}
            </div>
          )}
          {selectedCustomerId && (
            <select
              value={selectedVehicleId}
              onChange={(event) => setSelectedVehicleId(event.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <option value="">اختر سيارة العميل</option>
              {customerVehicles.map((vehicle) => (
                <option key={vehicle.id} value={vehicle.id}>{vehicle.make} {vehicle.model} • {vehicle.year} • {vehicle.plateNumber}</option>
              ))}
            </select>
          )}
          <select
            value={selectedTechnicianId}
            onChange={(event) => setSelectedTechnicianId(event.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="">بدون فني / ميكانيكي</option>
            {technicians.map((technician) => (
              <option key={technician.id} value={technician.id}>
                {technician.name}{typeof technician.loyaltyPoints === 'number' ? ` • ${technician.loyaltyPoints} نقطة` : ''}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={vehiclePlate}
            onChange={(event) => setVehiclePlate(event.target.value)}
            maxLength={50}
            placeholder="لوحة السيارة (اختياري)"
            aria-label="لوحة السيارة"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
          />
          <label className={`flex items-center gap-2 text-xs font-semibold ${selectedVehicleId ? 'text-slate-700' : 'text-slate-400'}`}>
            <input
              type="checkbox"
              checked={compatibleOnly}
              disabled={!selectedVehicleId}
              onChange={(event) => setCompatibleOnly(event.target.checked)}
              className="h-4 w-4 accent-emerald-700"
            />
            عرض القطع المسجلة كتوافق لهذه السيارة فقط
          </label>
        </div>

        {/* Cart Items List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center py-12 text-slate-400">
              <Package className="w-12 h-12 text-slate-200 mb-2 stroke-[1.5]" />
              <p className="text-xs font-bold text-slate-500">السلة فارغة حالياً</p>
              <p className="text-[11px] text-slate-400 mt-0.5">انقر على أي صنف أو امسح الباركود لإضافته</p>
            </div>
          ) : (
            cart.map((it) => (
              <div
                key={it.cartId}
                className="p-3 bg-slate-50 border border-slate-100 rounded-xl flex items-center justify-between gap-2"
              >
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold text-slate-800 truncate">{it.name}</div>
                  {it.itemType === 'PART' && it.itemUnits?.length > 0 && (
                    <select
                      value={it.unitId || ''}
                      onChange={(event) => updateItemUnit(it.cartId, event.target.value)}
                      aria-label={`وحدة ${it.name}`}
                      className="mt-1 max-w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold"
                    >
                      <option value="">الوحدة الأساسية</option>
                      {it.itemUnits.map((unit: any) => (
                        <option key={unit.id} value={unit.id}>{unit.unitName} × {unit.conversionFactor}</option>
                      ))}
                    </select>
                  )}
                  <div className="text-[11px] text-brand-600 font-bold mt-0.5">
                    <label className="inline-flex items-center gap-1">
                      <span>السعر:</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={it.unitPrice}
                        aria-label={`سعر ${it.name}`}
                        onChange={(event) => updateUnitPrice(it.cartId, Number(event.target.value))}
                        disabled={it.itemType === 'KIT'}
                        className="w-20 rounded border border-slate-300 bg-white px-1 py-0.5 text-center text-[11px] font-bold text-slate-800"
                      />
                    </label>
                    {' '}ج.م × {it.quantity} ={' '}
                    <span className="text-slate-900 font-black">{it.unitPrice * it.quantity} ج.م</span>
                  </div>
                  {it.itemType === 'PART' && !it.isFree && Number(it.costPrice) > 0 && it.unitPrice < Number(it.costPrice) && (
                    <div className="mt-1 text-[10px] font-black text-rose-700">
                      ⚠️ سعر البيع أقل من تكلفة الوحدة
                    </div>
                  )}
                </div>

                {/* Qty controls */}
                <div className="flex items-center gap-1.5 bg-white p-1 rounded-lg border border-slate-200">
                  <button
                    onClick={() => updateQuantity(it.cartId, it.quantity - 1)}
                    className="w-5 h-5 rounded flex items-center justify-center text-slate-500 hover:bg-slate-100"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="text-xs font-bold w-6 text-center font-mono">{it.quantity}</span>
                  <button
                    onClick={() => updateQuantity(it.cartId, it.quantity + 1)}
                    className="w-5 h-5 rounded flex items-center justify-center text-slate-500 hover:bg-slate-100"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>

                <button
                  onClick={() => removeFromCart(it.cartId)}
                  className="p-1 text-slate-400 hover:text-rose-600 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
          {smartUpsells.length > 0 && (
            <section aria-label="اقتراحات البيع الذكي" className="mt-3 rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white p-3">
              <div className="mb-2 flex items-center gap-2 text-xs font-black text-violet-900">
                <Sparkles className="h-4 w-4 text-violet-600" />
                اقتراحات بيع من الأصناف المتاحة
              </div>
              <div className="space-y-2">
                {smartUpsells.map(({ item, reason }) => (
                  <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-violet-100 bg-white px-2.5 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-bold text-slate-800">{item.nameAr}</p>
                      <p className="truncate text-[9px] text-slate-500">{reason}</p>
                      <p className="mt-0.5 text-[10px] font-black text-brand-700">{item.sellPrice.toLocaleString()} ج.م · متاح {item.availableQuantity}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => addToCart(item)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-800 transition hover:bg-violet-200"
                      aria-label={`إضافة ${item.nameAr} إلى السلة`}
                      title="إضافة إلى السلة"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Totals & Checkout Button */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>المجموع الفرعي:</span>
            <span className="font-bold">{subtotal.toLocaleString()} ج.م</span>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>الخصم:</span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min="0"
                value={discount}
                onChange={(e) => setDiscount(parseFloat(e.target.value) || 0)}
                className="w-16 px-1.5 py-0.5 bg-white border border-slate-300 rounded text-xs text-center font-bold"
              />
              <span>ج.م</span>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>الإجمالي بعد الخصم:</span>
            <span className="font-bold">{grandTotal.toFixed(2)} ج.م</span>
          </div>

          <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-base font-black text-slate-900">
            <span>الإجمالي النهائي:</span>
            <span className="text-brand-600 text-lg">{grandTotal.toFixed(2)} ج.م</span>
          </div>

          <button
            disabled={cart.length === 0}
            onClick={openPaymentModal}
            className="w-full mt-2 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-lg shadow-emerald-600/25 transition-all text-sm disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <CreditCard className="w-4 h-4" />
            <span>متابعة الدفع والتحصيل</span>
          </button>
        </div>
      </div>

      {/* 3. Payment Dialog Modal (Section 6) */}
      {paymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">طريقة الدفع وإصدار الفاتورة</h3>
              <button
                onClick={() => setPaymentModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-brand-50 p-4 rounded-2xl border border-brand-100 text-center">
              <div className="text-xs text-brand-700 font-bold">المبلغ المطلوب سداده</div>
              <div className="text-2xl font-black text-brand-900 mt-1">{grandTotal.toFixed(2)} ج.م</div>
            </div>

            {/* Payment Method Selector */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('CASH')}
                className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                  paymentMethod === 'CASH'
                    ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <Banknote className="w-4 h-4" />
                <span>نقدي (كاش)</span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('CARD')}
                className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                  paymentMethod === 'CARD'
                    ? 'bg-blue-50 border-blue-500 text-blue-800'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <CreditCard className="w-4 h-4" />
                <span>شبكة / بطاقة</span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('SPLIT')}
                className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                  paymentMethod === 'SPLIT'
                    ? 'bg-purple-50 border-purple-500 text-purple-800'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <Split className="w-4 h-4" />
                <span>تقسيم الدفع</span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('CREDIT')}
                className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                  paymentMethod === 'CREDIT'
                    ? 'bg-amber-50 border-amber-500 text-amber-800'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <User className="w-4 h-4" />
                <span>آجل (على الحساب)</span>
              </button>
            </div>

            {/* Split Payment Inputs */}
            {paymentMethod === 'SPLIT' && (
              <div className="space-y-3 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
                <div>
                  <label className="block text-slate-600 font-bold mb-1">المدفوع نقداً (كاش):</label>
                  <input
                    type="number"
                    min="0"
                    max={grandTotal}
                    step="0.01"
                    value={cashPaid}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value) || 0;
                      setCashPaid(val);
                      setCardPaid(Math.max(0, grandTotal - val - bankPaid));
                    }}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">المدفوع شبكة (بطاقة):</label>
                  <input
                    type="number"
                    min="0"
                    max={grandTotal}
                    step="0.01"
                    value={cardPaid}
                    onChange={(e) => setCardPaid(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">المدفوع إنستاباي:</label>
                  <input
                    type="number"
                    min="0"
                    max={grandTotal}
                    step="0.01"
                    value={bankPaid}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value) || 0;
                      setBankPaid(val);
                      setCardPaid(Math.max(0, grandTotal - cashPaid - val));
                    }}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-bold"
                  />
                  {bankPaid > 0 && (
                    <select
                      required
                      value={paymentBankId}
                      onChange={(e) => setPaymentBankId(e.target.value)}
                      className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-bold"
                    >
                      <option value="">اختر حساب إنستاباي</option>
                      {paymentBanks.map((bank) => (
                        <option key={bank.id} value={bank.id}>{bank.bankName}</option>
                      ))}
                    </select>
                  )}
                  {paymentBanks.length === 0 && (
                    <p className="mt-1 text-[10px] text-amber-700">لا توجد حسابات بنكية نشطة متاحة؛ لن يمكن تسجيل إنستاباي.</p>
                  )}
                </div>
                <div className="flex items-center justify-between border-t border-slate-200 pt-2 font-bold">
                  <span className={splitTotalPaid > grandTotal ? 'text-rose-700' : 'text-slate-600'}>
                    {splitTotalPaid > grandTotal ? 'الدفعات تتجاوز الإجمالي:' : 'المتبقي آجلًا على العميل:'}
                  </span>
                  <span className={splitTotalPaid > grandTotal ? 'text-rose-700' : 'text-amber-700'}>
                    {Math.abs(grandTotal - splitTotalPaid).toLocaleString()} ج.م
                  </span>
                </div>
              </div>
            )}

            <button
              onClick={handleCheckout}
              disabled={loading || (paymentMethod === 'SPLIT' && (splitTotalPaid > grandTotal || (bankPaid > 0 && !paymentBankId)))}
              className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-lg shadow-emerald-600/25 transition-all text-sm flex items-center justify-center gap-2"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <>
                  <Check className="w-5 h-5" />
                  <span>تأكيد وطباعة الفاتورة</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {shortageRequestModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <form onSubmit={handleCreateShortageRequest} className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-black text-slate-900">تسجيل طلب صنف ناقص</h2>
                <p className="mt-1 text-xs text-slate-500">سجّل بيانات العميل للرجوع إليه فور توفر القطعة.</p>
              </div>
              <button
                type="button"
                onClick={() => setShortageRequestModalOpen(false)}
                aria-label="إغلاق نافذة تسجيل النقص"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <label className="block space-y-1 text-xs font-bold text-slate-700">
              <span>الصنف المطلوب</span>
              <input
                required
                maxLength={250}
                value={shortageItemName}
                readOnly={Boolean(shortageItemId)}
                onChange={(event) => setShortageItemName(event.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-brand-500 read-only:bg-slate-50"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs font-bold text-slate-700">
                <span>رقم القطعة (اختياري)</span>
                <input maxLength={100} value={shortagePartNumber} onChange={(event) => setShortagePartNumber(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="space-y-1 text-xs font-bold text-slate-700">
                <span>الكمية المطلوبة</span>
                <input required type="number" min="1" step="1" value={shortageRequestedQuantity} onChange={(event) => setShortageRequestedQuantity(Number(event.target.value))} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
            </div>

            <label className="block space-y-1 text-xs font-bold text-slate-700">
              <span>العميل</span>
              <select
                value={shortageCustomerId}
                onChange={(event) => {
                  setShortageCustomerId(event.target.value);
                  setShortageCustomerName('');
                  setShortageCustomerPhone('');
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">عميل جديد أو غير مسجل</option>
                {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name} · {customer.mobile || customer.phone}</option>)}
              </select>
            </label>

            {!shortageCustomerId && (
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-xs font-bold text-slate-700">
                  <span>اسم العميل</span>
                  <input required maxLength={150} value={shortageCustomerName} onChange={(event) => setShortageCustomerName(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="space-y-1 text-xs font-bold text-slate-700">
                  <span>رقم الهاتف للتواصل</span>
                  <input required maxLength={40} type="tel" value={shortageCustomerPhone} onChange={(event) => setShortageCustomerPhone(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
              </div>
            )}

            <div className="flex gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setShortageRequestModalOpen(false)} disabled={savingShortageRequest} className="flex-1 rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-50">
                إلغاء
              </button>
              <button type="submit" disabled={savingShortageRequest} className="flex-1 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50">
                {savingShortageRequest ? 'جارٍ التسجيل...' : 'حفظ طلب العميل'}
              </button>
            </div>
          </form>
        </div>
      )}

      {quickPurchaseOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <form onSubmit={handleQuickPurchaseSubmit} className="max-h-[92vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-black text-slate-900">شراء خارجي سريع</h2>
                <p className="mt-1 text-xs text-slate-500">سجّل الشراء والمخزون والمورد، ثم أضف القطعة إلى فاتورة العميل الحالية.</p>
              </div>
              <button
                type="button"
                onClick={() => setQuickPurchaseOpen(false)}
                aria-label="إغلاق نافذة الشراء الخارجي"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <label className="block space-y-1 text-xs font-bold text-slate-700">
              <span>ابحث عن صنف موجود، أو اكتب اسم الصنف الجديد</span>
              <input
                autoFocus
                required
                maxLength={200}
                value={quickPurchaseItemQuery}
                onChange={(event) => {
                  setQuickPurchaseItemQuery(event.target.value);
                  setQuickPurchaseItemId('');
                  setQuickPurchaseNewItem(true);
                }}
                placeholder="اسم القطعة أو كودها"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-medium outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
              />
            </label>

            {quickPurchaseItemQuery.trim() && (
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2">
                {items.filter((item) => {
                  const query = quickPurchaseItemQuery.trim().toLocaleLowerCase();
                  return item.nameAr.toLocaleLowerCase().includes(query)
                    || item.sku.toLocaleLowerCase().includes(query)
                    || (item.barcode || '').includes(query);
                }).slice(0, 8).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setQuickPurchaseItemId(item.id);
                      setQuickPurchaseItemQuery(item.nameAr);
                      setQuickPurchaseNewItem(false);
                      setQuickPurchaseUnitCost(item.purchasePrice || item.avgCost || 0);
                      setQuickPurchaseSellPrice(item.sellPrice || 0);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-right text-xs hover:bg-white ${quickPurchaseItemId === item.id ? 'bg-white ring-1 ring-brand-300' : ''}`}
                  >
                    <span className="font-bold text-slate-800">{item.nameAr}</span>
                    <span className="shrink-0 font-mono text-[10px] text-slate-500">{item.sku} · متاح {item.availableQuantity}</span>
                  </button>
                ))}
                {items.every((item) => {
                  const query = quickPurchaseItemQuery.trim().toLocaleLowerCase();
                  return !item.nameAr.toLocaleLowerCase().includes(query)
                    && !item.sku.toLocaleLowerCase().includes(query)
                    && !(item.barcode || '').includes(query);
                }) && (
                  <p className="px-2 py-1 text-[11px] text-slate-500">لا يوجد صنف مطابق؛ سيتم إنشاء صنف جديد بهذا الاسم.</p>
                )}
              </div>
            )}

            {quickPurchaseNewItem ? (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
                <label className="space-y-1 text-xs font-bold text-slate-700">
                  <span>التصنيف</span>
                  <select
                    required
                    value={quickPurchaseCategoryId}
                    onChange={(event) => setQuickPurchaseCategoryId(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                  >
                    <option value="">اختر التصنيف</option>
                    {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                  </select>
                </label>
                <label className="space-y-1 text-xs font-bold text-slate-700">
                  <span>وحدة القياس</span>
                  <select
                    required
                    value={quickPurchaseUnitId}
                    onChange={(event) => setQuickPurchaseUnitId(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                  >
                    <option value="">اختر الوحدة</option>
                    {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} ({unit.symbol})</option>)}
                  </select>
                </label>
              </div>
            ) : (
              <p className="rounded-xl border border-brand-100 bg-brand-50 px-3 py-2 text-xs text-brand-800">
                سيتم توريد الصنف المسجل: <strong>{items.find((item) => item.id === quickPurchaseItemId)?.nameAr || quickPurchaseItemQuery}</strong>
              </p>
            )}

            <div className="grid grid-cols-3 gap-3">
              <label className="space-y-1 text-xs font-bold text-slate-700">
                <span>الكمية</span>
                <input required type="number" min="1" step="1" value={quickPurchaseQuantity} onChange={(event) => setQuickPurchaseQuantity(Number(event.target.value))} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="space-y-1 text-xs font-bold text-slate-700">
                <span>تكلفة الوحدة (ج.م)</span>
                <input required type="number" min="0.01" step="0.01" value={quickPurchaseUnitCost} onChange={(event) => setQuickPurchaseUnitCost(Number(event.target.value))} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="space-y-1 text-xs font-bold text-slate-700">
                <span>سعر البيع (ج.م)</span>
                <input required type="number" min="0" step="0.01" value={quickPurchaseSellPrice} onChange={(event) => setQuickPurchaseSellPrice(Number(event.target.value))} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs font-bold text-slate-700">
                <span>المورد المسجل (اختياري)</span>
                <select
                  value={quickPurchaseSupplierId}
                  onChange={(event) => setQuickPurchaseSupplierId(event.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                >
                  <option value="">إضافة تاجر جديد بالاسم</option>
                  {quickPurchaseSuppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-xs font-bold text-slate-700">
                <span>طريقة السداد</span>
                <select
                  value={quickPurchasePaymentMethod}
                  onChange={(event) => setQuickPurchasePaymentMethod(event.target.value as 'CASH' | 'CREDIT')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                >
                  <option value="CREDIT">آجل على حساب المورد</option>
                  {canPayQuickPurchaseCash && <option value="CASH">نقداً من الخزينة</option>}
                </select>
              </label>
            </div>

            {!quickPurchaseSupplierId && (
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-xs font-bold text-slate-700">
                  <span>اسم التاجر</span>
                  <input required maxLength={200} value={quickPurchaseSupplierName} onChange={(event) => setQuickPurchaseSupplierName(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="space-y-1 text-xs font-bold text-slate-700">
                  <span>رقم هاتف التاجر (اختياري)</span>
                  <input maxLength={100} value={quickPurchaseSupplierPhone} onChange={(event) => setQuickPurchaseSupplierPhone(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </label>
              </div>
            )}

            {quickPurchasePaymentMethod === 'CASH' && (
              <label className="block space-y-1 text-xs font-bold text-slate-700">
                <span>الخزينة</span>
                <select required value={quickPurchaseCashboxId} onChange={(event) => setQuickPurchaseCashboxId(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs">
                  <option value="">اختر الخزينة</option>
                  {quickPurchaseCashboxes.map((cashbox) => <option key={cashbox.id} value={cashbox.id}>{cashbox.name} · الرصيد {Number(cashbox.balance).toLocaleString()} ج.م</option>)}
                </select>
              </label>
            )}

            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
              <span className="font-bold text-slate-600">إجمالي الشراء</span>
              <strong className="text-sm text-slate-900">{(quickPurchaseQuantity * quickPurchaseUnitCost).toLocaleString()} ج.م</strong>
            </div>

            <div className="flex gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setQuickPurchaseOpen(false)} disabled={savingQuickPurchase} className="flex-1 rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-50">
                إلغاء
              </button>
              <button type="submit" disabled={savingQuickPurchase} className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                {savingQuickPurchase ? 'جارٍ تسجيل الشراء...' : 'تسجيل الشراء وإضافة للفاتورة'}
              </button>
            </div>
          </form>
        </div>
      )}

      {freeLineModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <form onSubmit={handleAddFreeLine} className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-black text-slate-900">إضافة بند حر للفاتورة</h2>
                <p className="mt-1 text-xs text-slate-500">استخدمه لخدمة أو صنف غير مسجل في قائمة المخزون.</p>
              </div>
              <button
                type="button"
                onClick={() => setFreeLineModalOpen(false)}
                aria-label="إغلاق نافذة البند الحر"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <label className="block space-y-1 text-xs font-bold text-slate-700">
              <span>وصف البند</span>
              <input
                autoFocus
                required
                maxLength={200}
                value={freeLineName}
                onChange={(event) => setFreeLineName(event.target.value)}
                placeholder="مثال: خدمة تركيب أو قطعة غير مسجلة"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-medium outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs font-bold text-slate-700">
                <span>سعر الوحدة (ج.م)</span>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={freeLineUnitPrice}
                  onChange={(event) => setFreeLineUnitPrice(Number(event.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-brand-500"
                />
              </label>
              <label className="space-y-1 text-xs font-bold text-slate-700">
                <span>الكمية</span>
                <input
                  required
                  type="number"
                  min="1"
                  step="1"
                  value={freeLineQuantity}
                  onChange={(event) => setFreeLineQuantity(Number(event.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-brand-500"
                />
              </label>
            </div>

            <label className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-900">
              <input
                type="checkbox"
                checked={freeLineIsFree}
                onChange={(event) => setFreeLineIsFree(event.target.checked)}
                className="h-4 w-4 accent-emerald-700"
              />
              تسجيل البند مجانياً بقيمة صفر في الفاتورة
            </label>

            <label className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${canRegisterInventoryItem ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-slate-50 text-slate-500'}`}>
              <input
                type="checkbox"
                checked={freeLineAddToInventory}
                disabled={!canRegisterInventoryItem}
                onChange={(event) => setFreeLineAddToInventory(event.target.checked)}
                className="mt-0.5 h-4 w-4 accent-emerald-700"
              />
              <span>
                <strong className="block">تسجيله صنفًا جديدًا بالمخزون</strong>
                {canRegisterInventoryItem
                  ? 'ينشئ الصنف ورصيده الافتتاحي بالمخزن الرئيسي؛ ويخصم النظام كمية البيع عند إصدار الفاتورة.'
                  : 'تتطلب هذه الخطوة صلاحية إدارة الأصناف والأسعار؛ ما زال بإمكانك إضافة البند للفاتورة فقط.'}
              </span>
            </label>

            {freeLineAddToInventory && (
              <div className="space-y-3 rounded-xl border border-emerald-100 bg-white p-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs font-bold text-slate-700">
                    <span>التصنيف</span>
                    <select
                      required
                      value={freeLineCategoryId}
                      onChange={(event) => setFreeLineCategoryId(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                    >
                      <option value="">اختر التصنيف</option>
                      {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs font-bold text-slate-700">
                    <span>وحدة القياس</span>
                    <select
                      required
                      value={freeLineUnitId}
                      onChange={(event) => setFreeLineUnitId(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                    >
                      <option value="">اختر الوحدة</option>
                      {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} ({unit.symbol})</option>)}
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs font-bold text-slate-700">
                    <span>الرصيد الافتتاحي الفعلي</span>
                    <input
                      required
                      type="number"
                      min={freeLineQuantity}
                      step="1"
                      value={freeLineInitialStock}
                      onChange={(event) => setFreeLineInitialStock(Number(event.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-bold text-slate-700">
                    <span>تكلفة الوحدة (ج.م)</span>
                    <input
                      required
                      type="number"
                      min="0"
                      step="0.01"
                      value={freeLineCostPrice}
                      onChange={(event) => setFreeLineCostPrice(Number(event.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                </div>
              </div>
            )}

            <div className="flex gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setFreeLineModalOpen(false)} className="flex-1 rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200">
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingFreeLine || (freeLineAddToInventory && !canRegisterInventoryItem)}
                className="flex-1 rounded-xl bg-brand-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {savingFreeLine ? 'جارٍ الإضافة...' : freeLineAddToInventory ? 'إنشاء الصنف وإضافته' : 'إضافة للفاتورة'}
              </button>
            </div>
          </form>
        </div>
      )}

      {cameraScannerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b p-4">
              <div>
                <h2 className="font-bold text-slate-900">قراءة الباركود بالكاميرا</h2>
                <p className="mt-1 text-xs text-slate-500">وجّه الكاميرا نحو الباركود حتى يتم التقاطه تلقائياً</p>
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

      {/* 4. Completed Invoice Receipt Modal */}
      {completedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 text-center space-y-4">
            <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <Check className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-900">تمت العملية بنجاح!</h3>
              <p className="text-xs font-mono font-bold text-slate-500 mt-1">
                رقم الفاتورة: {completedInvoice.invoiceNumber}
              </p>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-right space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">العميل:</span>
                <span className="font-bold">{completedInvoice.customer?.name || 'عميل نقدي'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">الإجمالي شامل الضريبة:</span>
                <span className="font-bold text-emerald-600">{completedInvoice.grandTotal} ج.م</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">طريقة الدفع:</span>
                <span className="font-bold">{completedInvoice.paymentMethod}</span>
              </div>
              {completedInvoice.paymentMethod === 'SPLIT' && (
                <div className="space-y-1 border-t border-slate-100 pt-2 text-xs">
                  {Number(completedInvoice.cashPaid) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">نقدي</span>
                      <span>{Number(completedInvoice.cashPaid).toLocaleString()} ج.م</span>
                    </div>
                  )}
                  {Number(completedInvoice.cardPaid) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">بطاقة</span>
                      <span>{Number(completedInvoice.cardPaid).toLocaleString()} ج.م</span>
                    </div>
                  )}
                  {Number(completedInvoice.bankPaid) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">إنستاباي</span>
                      <span>{Number(completedInvoice.bankPaid).toLocaleString()} ج.م</span>
                    </div>
                  )}
                  {Number(completedInvoice.remainingAmount) > 0 && (
                    <div className="flex justify-between font-bold text-amber-700">
                      <span>آجل على العميل</span>
                      <span>{Number(completedInvoice.remainingAmount).toLocaleString()} ج.م</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={handlePrintInvoice}
                className="flex-1 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة الإيصال</span>
              </button>
              <button
                onClick={() => setCompletedInvoice(null)}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
