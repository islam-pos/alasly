import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RotateCcw, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { WhatsappDocumentSendButton } from '../../components/common/WhatsappDocumentSendButton';

type ReturnableItem = {
  id: string;
  itemId: string;
  name: string;
  quantity: number;
  availableQuantity: number;
  unitPrice: number;
};

const getSalesReturnableItems = (invoice: any, returns: any[]): ReturnableItem[] => {
  if (!invoice) return [];
  const returnedByItem = new Map<string, number>();
  returns
    .filter((record) => record.salesInvoiceId === invoice.id && record.status === 'POSTED')
    .flatMap((record) => record.items || [])
    .forEach((item) => returnedByItem.set(
      item.itemId,
      (returnedByItem.get(item.itemId) || 0) + Number(item.quantity || 0),
    ));

  return (invoice.items || [])
    .filter((line: any) => line.itemType === 'PART' && line.itemId)
    .map((line: any) => {
      const alreadyReturned = returnedByItem.get(line.itemId) || 0;
      const appliedReturn = Math.min(Number(line.quantity), alreadyReturned);
      returnedByItem.set(line.itemId, alreadyReturned - appliedReturn);
      return {
        id: line.id,
        itemId: line.itemId,
        name: line.item?.nameAr || line.itemId,
        quantity: Number(line.quantity),
        availableQuantity: Math.max(0, Number(line.quantity) - appliedReturn),
        unitPrice: Number(line.unitPrice),
      };
    })
    .filter((line: ReturnableItem) => line.availableQuantity > 0);
};

const getPurchaseReturnableItems = (invoice: any, returns: any[]): ReturnableItem[] => {
  if (!invoice) return [];
  const returnedByItem = new Map<string, number>();
  returns
    .filter((record) => record.purchaseInvoiceId === invoice.id && record.status === 'POSTED')
    .flatMap((record) => record.items || [])
    .forEach((item) => returnedByItem.set(
      item.itemId,
      (returnedByItem.get(item.itemId) || 0) + Number(item.quantity || 0),
    ));

  return (invoice.items || [])
    .map((line: any) => {
      const alreadyReturned = returnedByItem.get(line.itemId) || 0;
      const appliedReturn = Math.min(Number(line.quantity), alreadyReturned);
      returnedByItem.set(line.itemId, alreadyReturned - appliedReturn);
      return {
        id: line.id,
        itemId: line.itemId,
        name: line.item?.nameAr || line.itemId,
        quantity: Number(line.quantity),
        availableQuantity: Math.max(0, Number(line.quantity) - appliedReturn),
        unitPrice: Number(line.unitPrice),
      };
    })
    .filter((line: ReturnableItem) => line.availableQuantity > 0);
};

export const SalesReturnsList: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialInvoiceId = searchParams.get('invoiceId') || '';
  const [returns, setReturns] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(Boolean(initialInvoiceId));
  const [selectedInvoiceId, setSelectedInvoiceId] = useState(initialInvoiceId);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const { success, error } = useToast();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [returnsResponse, invoicesResponse] = await Promise.all([
        api.getSalesReturns(),
        api.getSalesInvoices(),
      ]);
      setReturns(returnsResponse.data || []);
      setInvoices(invoicesResponse.data || []);
    } catch (loadError) {
      console.error('Failed to load sales returns:', loadError);
      error(loadError instanceof Error ? loadError.message : 'تعذر تحميل مرتجعات البيع');
    } finally {
      setLoading(false);
    }
  }, [error]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const eligibleInvoices = invoices.filter((invoice) =>
    invoice.invoiceType !== 'QUOTATION' && !['DRAFT', 'CANCELLED', 'RETURNED'].includes(invoice.status),
  );
  const selectedInvoice = eligibleInvoices.find((invoice) => invoice.id === selectedInvoiceId);
  const returnableItems = getSalesReturnableItems(selectedInvoice, returns);

  const openModal = () => {
    setSelectedInvoiceId('');
    setQuantities({});
    setReason('');
    setModalOpen(true);
  };

  const submitReturn = async (event: React.FormEvent) => {
    event.preventDefault();
    const items = returnableItems
      .filter((item) => Number.isInteger(quantities[item.id]) && quantities[item.id] > 0)
      .map((item) => ({ itemId: item.itemId, quantity: quantities[item.id] }));
    if (!selectedInvoiceId || items.length === 0) {
      error('اختر الفاتورة وحدد كمية لصنف واحد على الأقل');
      return;
    }

    setSaving(true);
    try {
      const result = await api.createSalesReturn({ salesInvoiceId: selectedInvoiceId, items, reason });
      success(`تم اعتماد مرتجع البيع ${result.returnNumber}`);
      setModalOpen(false);
      await loadData();
    } catch (saveError) {
      error(saveError instanceof Error ? saveError.message : 'تعذر إنشاء مرتجع البيع');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 pb-12">
      <header className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-black text-slate-900">مرتجع البيع</h1>
          <p className="mt-1 text-xs text-slate-500">سجل المرتجعات وإرجاع الكميات المتاحة من فاتورة البيع إلى المخزون.</p>
        </div>
        <button type="button" onClick={openModal} className="flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-rose-700">
          <Plus className="h-4 w-4" /> مرتجع بيع جديد
        </button>
      </header>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="p-3">رقم المرتجع</th>
                <th className="p-3">الفاتورة الأصلية</th>
                <th className="p-3">العميل</th>
                <th className="p-3">الأصناف</th>
                <th className="p-3">الإجمالي</th>
                <th className="p-3">التاريخ</th>
                <th className="p-3">السبب</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {loading ? (
                <tr><td colSpan={7} className="p-8 text-center text-slate-500">جاري تحميل المرتجعات...</td></tr>
              ) : returns.length === 0 ? (
                <tr><td colSpan={7} className="p-8 text-center text-slate-500">لا توجد مرتجعات بيع مسجلة.</td></tr>
              ) : returns.map((record) => (
                <tr key={record.id}>
                  <td className="p-3 font-mono font-bold text-rose-700">{record.returnNumber}</td>
                  <td className="p-3 font-mono">{record.salesInvoice?.invoiceNumber || '-'}</td>
                  <td className="p-3">{record.customer?.name || 'عميل نقدي'}</td>
                  <td className="p-3">{record.items?.length || 0}</td>
                  <td className="p-3 font-bold">{Number(record.totalAmount).toLocaleString()} ج.م</td>
                  <td className="p-3">{new Date(record.date).toLocaleDateString('ar-EG')}</td>
                  <td className="p-3">{record.reason || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form onSubmit={submitReturn} className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-black text-slate-900">إنشاء مرتجع بيع</h2>
              <button type="button" aria-label="إغلاق" onClick={() => setModalOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>
            <label className="block text-xs font-bold text-slate-700">
              الفاتورة الأصلية *
              <select
                required
                value={selectedInvoiceId}
                onChange={(event) => {
                  setSelectedInvoiceId(event.target.value);
                  setQuantities({});
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5"
              >
                <option value="">اختر فاتورة البيع</option>
                {eligibleInvoices.map((invoice) => (
                  <option key={invoice.id} value={invoice.id}>
                    {invoice.invoiceNumber} — {invoice.customer?.name || 'عميل نقدي'}
                  </option>
                ))}
              </select>
            </label>
            {selectedInvoice && (
              <div className="max-h-64 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50"><tr><th className="p-2">الصنف</th><th className="p-2">المتاح</th><th className="p-2">الكمية المرتجعة</th></tr></thead>
                  <tbody className="divide-y">
                    {returnableItems.map((item) => (
                      <tr key={item.id}>
                        <td className="p-2 font-semibold">{item.name}</td>
                        <td className="p-2">{item.availableQuantity}</td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            max={item.availableQuantity}
                            step="1"
                            value={quantities[item.id] || 0}
                            onChange={(event) => setQuantities((current) => ({
                              ...current,
                              [item.id]: Math.max(0, Number.parseInt(event.target.value, 10) || 0),
                            }))}
                            className="w-24 rounded-lg border px-2 py-1 text-center"
                          />
                        </td>
                      </tr>
                    ))}
                    {returnableItems.length === 0 && <tr><td colSpan={3} className="p-4 text-center text-slate-500">لا توجد كميات قابلة للإرجاع.</td></tr>}
                  </tbody>
                </table>
              </div>
            )}
            <label className="block text-xs font-bold text-slate-700">
              سبب المرتجع
              <input value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border px-4 py-2 text-xs font-bold text-slate-600">إلغاء</button>
              <button type="submit" disabled={saving} className="flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                <RotateCcw className="h-4 w-4" /> {saving ? 'جارٍ الحفظ...' : 'اعتماد المرتجع'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const PurchaseReturnsList: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialInvoiceId = searchParams.get('invoiceId') || '';
  const [returns, setReturns] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(Boolean(initialInvoiceId));
  const [selectedInvoiceId, setSelectedInvoiceId] = useState(initialInvoiceId);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [reason, setReason] = useState('');
  const [expectedResolutionDate, setExpectedResolutionDate] = useState('');
  const [saving, setSaving] = useState(false);
  const { success, error } = useToast();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [returnsResponse, invoicesResponse] = await Promise.all([
        api.getPurchaseReturns(),
        api.getPurchaseInvoices(),
      ]);
      setReturns(returnsResponse.data || []);
      setInvoices(invoicesResponse.data || []);
    } catch (loadError) {
      console.error('Failed to load purchase returns:', loadError);
      error(loadError instanceof Error ? loadError.message : 'تعذر تحميل مرتجعات الشراء');
    } finally {
      setLoading(false);
    }
  }, [error]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const eligibleInvoices = invoices.filter((invoice) =>
    !['DRAFT', 'CANCELLED'].includes(invoice.status),
  );
  const selectedInvoice = eligibleInvoices.find((invoice) => invoice.id === selectedInvoiceId);
  const returnableItems = getPurchaseReturnableItems(selectedInvoice, returns);

  const openModal = () => {
    setSelectedInvoiceId('');
    setQuantities({});
    setReason('');
    setExpectedResolutionDate('');
    setModalOpen(true);
  };

  const submitReturn = async (event: React.FormEvent) => {
    event.preventDefault();
    const items = returnableItems
      .filter((item) => Number.isInteger(quantities[item.id]) && quantities[item.id] > 0)
      .map((item) => ({ itemId: item.itemId, quantity: quantities[item.id] }));
    if (!selectedInvoiceId || items.length === 0) {
      error('اختر الفاتورة وحدد كمية لصنف واحد على الأقل');
      return;
    }

    setSaving(true);
    try {
      const result = await api.createPurchaseReturn({
        purchaseInvoiceId: selectedInvoiceId,
        items,
        reason,
        expectedResolutionDate: expectedResolutionDate || null,
      });
      success(`تم اعتماد مرتجع الشراء ${result.returnNumber} وتحديث المخزون ورصيد المورد`);
      setModalOpen(false);
      await loadData();
    } catch (saveError) {
      error(saveError instanceof Error ? saveError.message : 'تعذر إنشاء مرتجع الشراء');
    } finally {
      setSaving(false);
    }
  };

  const updateSupplierResolution = async (record: any, resolutionStatus: 'CONFIRMED' | 'REJECTED') => {
    const supplierCreditNoteNumber = resolutionStatus === 'CONFIRMED'
      ? window.prompt('أدخل رقم إشعار دائن المورد إن توفر:', '')
      : undefined;
    if (resolutionStatus === 'CONFIRMED' && supplierCreditNoteNumber === null) return;
    try {
      await api.updatePurchaseReturnResolution(record.id, resolutionStatus, supplierCreditNoteNumber || undefined);
      success(resolutionStatus === 'CONFIRMED' ? 'تم تأكيد تسوية المرتجع مع المورد' : 'تم تسجيل رفض المورد للمرتجع');
      await loadData();
    } catch (updateError) {
      error(updateError instanceof Error ? updateError.message : 'تعذر تحديث حالة المورد');
    }
  };

  return (
    <div className="space-y-5 pb-12">
      <header className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-black text-slate-900">مرتجع الشراء</h1>
          <p className="mt-1 text-xs text-slate-500">سجل المرتجعات وإعادة الكميات إلى المورد من الفواتير المعتمدة.</p>
        </div>
        <button type="button" onClick={openModal} className="flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-amber-700">
          <Plus className="h-4 w-4" /> مرتجع شراء جديد
        </button>
      </header>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="p-3">رقم المرتجع</th>
                <th className="p-3">الفاتورة الأصلية</th>
                <th className="p-3">المورد</th>
                <th className="p-3">المستودع</th>
                <th className="p-3">الأصناف</th>
                <th className="p-3">الإجمالي</th>
                <th className="p-3">التاريخ</th>
                <th className="p-3">متابعة المورد</th>
                <th className="p-3">إرسال</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {loading ? (
                <tr><td colSpan={9} className="p-8 text-center text-slate-500">جاري تحميل المرتجعات...</td></tr>
              ) : returns.length === 0 ? (
                <tr><td colSpan={9} className="p-8 text-center text-slate-500">لا توجد مرتجعات شراء مسجلة.</td></tr>
              ) : returns.map((record) => (
                <tr key={record.id}>
                  <td className="p-3 font-mono font-bold text-amber-700">{record.returnNumber}</td>
                  <td className="p-3 font-mono">{record.purchaseInvoice?.invoiceNumber || '-'}</td>
                  <td className="p-3">{record.supplier?.name || '-'}</td>
                  <td className="p-3">{record.warehouse?.name || '-'}</td>
                  <td className="p-3">{record.items?.length || 0}</td>
                  <td className="p-3 font-bold">{Number(record.totalAmount).toLocaleString()} ج.م</td>
                  <td className="p-3">{new Date(record.date).toLocaleDateString('ar-EG')}</td>
                  <td className="p-3">
                    <div className="font-semibold">
                      {record.supplierResolutionStatus === 'CONFIRMED' ? 'أكد المورد' : record.supplierResolutionStatus === 'REJECTED' ? 'رفض المورد' : 'بانتظار المورد'}
                    </div>
                    {record.expectedResolutionDate && (() => {
                      const overdue = record.supplierResolutionStatus === 'PENDING'
                        && new Date(record.expectedResolutionDate).getTime() < Date.now();
                      return <div className={overdue ? 'font-bold text-rose-700' : 'text-slate-500'}>
                        {overdue ? 'متأخر عن المتابعة: ' : 'متابعة: '}
                        {new Date(record.expectedResolutionDate).toLocaleDateString('ar-EG')}
                      </div>;
                    })()}
                    {record.supplierCreditNoteNumber && <div className="text-slate-500">إشعار: {record.supplierCreditNoteNumber}</div>}
                    {record.supplierResolutionStatus === 'PENDING' && (
                      <div className="mt-1 flex gap-1">
                        <button type="button" onClick={() => updateSupplierResolution(record, 'CONFIRMED')} className="rounded bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-800">تأكيد</button>
                        <button type="button" onClick={() => updateSupplierResolution(record, 'REJECTED')} className="rounded bg-rose-100 px-2 py-1 text-[10px] font-bold text-rose-800">رفض</button>
                      </div>
                    )}
                  </td>
                  <td className="p-3">
                    <WhatsappDocumentSendButton type="purchaseReturn" documentId={record.id} title="مرتجع المشتريات" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form onSubmit={submitReturn} className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-black text-slate-900">إنشاء مرتجع شراء</h2>
              <button type="button" aria-label="إغلاق" onClick={() => setModalOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
            </div>
            <label className="block text-xs font-bold text-slate-700">
              الفاتورة الأصلية *
              <select
                required
                value={selectedInvoiceId}
                onChange={(event) => {
                  setSelectedInvoiceId(event.target.value);
                  setQuantities({});
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5"
              >
                <option value="">اختر فاتورة الشراء</option>
                {eligibleInvoices.map((invoice) => (
                  <option key={invoice.id} value={invoice.id}>
                    {invoice.invoiceNumber} — {invoice.supplier?.name || 'مورد'}
                  </option>
                ))}
              </select>
            </label>
            {selectedInvoice && (
              <div className="max-h-64 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50"><tr><th className="p-2">الصنف</th><th className="p-2">المتبقي من الفاتورة</th><th className="p-2">الكمية المرتجعة</th></tr></thead>
                  <tbody className="divide-y">
                    {returnableItems.map((item) => (
                      <tr key={item.id}>
                        <td className="p-2 font-semibold">{item.name}</td>
                        <td className="p-2">{item.availableQuantity}</td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            max={item.availableQuantity}
                            step="1"
                            value={quantities[item.id] || 0}
                            onChange={(event) => setQuantities((current) => ({
                              ...current,
                              [item.id]: Math.max(0, Number.parseInt(event.target.value, 10) || 0),
                            }))}
                            className="w-24 rounded-lg border px-2 py-1 text-center"
                          />
                        </td>
                      </tr>
                    ))}
                    {returnableItems.length === 0 && <tr><td colSpan={3} className="p-4 text-center text-slate-500">لا توجد كميات متاحة للإرجاع من هذه الفاتورة.</td></tr>}
                  </tbody>
                </table>
              </div>
            )}
            <label className="block text-xs font-bold text-slate-700">
              سبب المرتجع
              <input value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5" />
            </label>
            <label className="block text-xs font-bold text-slate-700">
              تاريخ متابعة استحقاق المورد
              <input type="date" value={expectedResolutionDate} onChange={(event) => setExpectedResolutionDate(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border px-4 py-2 text-xs font-bold text-slate-600">إلغاء</button>
              <button type="submit" disabled={saving} className="flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                <RotateCcw className="h-4 w-4" /> {saving ? 'جارٍ الحفظ...' : 'اعتماد المرتجع'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
