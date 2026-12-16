import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, Eye, FileText, Wallet, X } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

type AccountInvoice = {
  id: string;
  invoiceNumber: string;
  date: string;
  grandTotal: number;
  paidAmount: number;
  remainingAmount: number;
  status?: string;
  invoiceType?: string;
  items?: any[];
};

type InvoiceEntry = {
  kind: 'sale' | 'purchase';
  invoice: AccountInvoice;
};

const formatMoney = (value: number) =>
  `${(Number(value) || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 })} ج.م`;

const formatDate = (value: string) => new Date(value).toLocaleDateString('ar-EG');

export const CustomerAccount = () => {
  const { id = '' } = useParams();
  const { hasPermission } = useAuth();
  const canViewSales = hasPermission('manage_sales');
  const canViewPurchases = hasPermission('manage_purchases') || hasPermission('manage_expenses');
  const [customer, setCustomer] = useState<any>(null);
  const [salesInvoices, setSalesInvoices] = useState<AccountInvoice[]>([]);
  const [supplierStatement, setSupplierStatement] = useState<any>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let active = true;
    const loadAccount = async () => {
      setLoading(true);
      setLoadError('');
      setSupplierStatement(null);
      try {
        const customersResponse = await api.getCustomers();
        const customerRecord = customersResponse.data.find((entry: any) => entry.id === id);
        if (!customerRecord) throw new Error('العميل غير موجود');

        const [customerAccount, supplierAccount] = await Promise.all([
          canViewSales ? api.getCustomerStatement(id) : Promise.resolve(null),
          canViewPurchases && customerRecord.supplier?.id
            ? api.getSupplierStatement(customerRecord.supplier.id)
            : Promise.resolve(null),
        ]);
        if (!active) return;

        setCustomer(customerAccount?.customer || customerRecord);
        setSalesInvoices(customerAccount?.customer?.salesInvoices || []);
        setSupplierStatement(supplierAccount);
      } catch (requestError) {
        if (active) {
          setLoadError(requestError instanceof Error ? requestError.message : 'تعذر تحميل حساب العميل');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadAccount();
    return () => {
      active = false;
    };
  }, [id, canViewSales, canViewPurchases]);

  const purchaseInvoices = useMemo<AccountInvoice[]>(
    () => supplierStatement?.purchaseInvoices || [],
    [supplierStatement],
  );
  const invoiceEntries = useMemo<InvoiceEntry[]>(() => [
    ...salesInvoices.map((invoice) => ({ kind: 'sale' as const, invoice })),
    ...purchaseInvoices.map((invoice) => ({ kind: 'purchase' as const, invoice })),
  ].sort((left, right) => new Date(right.invoice.date).getTime() - new Date(left.invoice.date).getTime()), [
    salesInvoices,
    purchaseInvoices,
  ]);

  const totalSales = Number(customer?.salesInvoices
    ? customer.salesInvoices.reduce((sum: number, invoice: AccountInvoice) => sum + Number(invoice.grandTotal || 0), 0)
    : 0);
  const totalPurchases = Number(supplierStatement?.totalPurchases || 0);
  const customerBalance = Number(customer?.currentBalance || 0);
  const supplierBalance = Number(supplierStatement?.totalRemaining || 0);
  const netBalance = customerBalance - supplierBalance;

  if (loading) {
    return <div role="status" className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500">جارٍ تحميل حساب العميل...</div>;
  }

  if (loadError || !customer) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-white p-6 text-sm font-semibold text-rose-700">
        {loadError || 'تعذر العثور على العميل'}
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-12">
      <header className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link to="/customers" className="mb-2 inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline">
            <ArrowRight className="h-4 w-4" /> العودة إلى العملاء
          </Link>
          <h1 className="text-xl font-black text-slate-900">حساب العميل: {customer.name}</h1>
          <p className="mt-1 text-xs text-slate-500">{customer.code} · {customer.phone}</p>
        </div>
        {customer.supplier && (
          <span className="rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700">
            حساب مورد مرتبط: {customer.supplier.name}
          </span>
        )}
      </header>

      <section aria-label="ملخص حساب العميل" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">إجمالي المبيعات</p>
          <p className="mt-2 text-lg font-black text-slate-900">{formatMoney(totalSales)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">إجمالي المشتريات</p>
          <p className="mt-2 text-lg font-black text-slate-900">{formatMoney(totalPurchases)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">إجمالي حركة الفواتير</p>
          <p className="mt-2 text-lg font-black text-slate-900">{formatMoney(totalSales + totalPurchases)}</p>
        </div>
        <div className="rounded-2xl border border-brand-200 bg-brand-50 p-4">
          <p className="text-xs font-semibold text-brand-800">صافي الفرق بين الرصيدين</p>
          <p className={`mt-2 text-lg font-black ${netBalance > 0 ? 'text-rose-700' : netBalance < 0 ? 'text-blue-700' : 'text-emerald-700'}`}>
            {formatMoney(netBalance)}
          </p>
          <p className="mt-1 text-[10px] text-slate-600">الموجب مستحق من العميل، والسالب مستحق للمورد.</p>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-black text-slate-900">
              <FileText className="h-5 w-5 text-brand-600" /> فواتير العميل والمورد
            </h2>
            <p className="mt-1 text-xs text-slate-500">افتح أي فاتورة لمراجعة تفاصيل الأصناف والمبالغ.</p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
            {invoiceEntries.length} فاتورة
          </span>
        </div>

        {invoiceEntries.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">لا توجد فواتير مسجلة لهذا الحساب.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-right text-xs">
              <thead className="border-b bg-slate-50 text-slate-500">
                <tr>
                  <th className="p-3">النوع</th>
                  <th className="p-3">رقم الفاتورة</th>
                  <th className="p-3">التاريخ</th>
                  <th className="p-3">الإجمالي</th>
                  <th className="p-3">المدفوع</th>
                  <th className="p-3">المتبقي</th>
                  <th className="p-3">مراجعة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoiceEntries.map(({ kind, invoice }) => (
                  <tr key={`${kind}-${invoice.id}`} className="hover:bg-slate-50">
                    <td className="p-3">
                      <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${kind === 'sale' ? 'bg-emerald-50 text-emerald-700' : 'bg-indigo-50 text-indigo-700'}`}>
                        {kind === 'sale' ? 'بيع' : 'شراء'}
                      </span>
                    </td>
                    <td className="p-3 font-mono font-bold text-brand-700">{invoice.invoiceNumber}</td>
                    <td className="p-3">{formatDate(invoice.date)}</td>
                    <td className="p-3 font-mono font-bold">{formatMoney(invoice.grandTotal)}</td>
                    <td className="p-3 font-mono">{formatMoney(invoice.paidAmount)}</td>
                    <td className="p-3 font-mono">{formatMoney(invoice.remainingAmount)}</td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => setSelectedInvoice({ kind, invoice })}
                        className="inline-flex items-center gap-1 rounded-lg bg-brand-50 px-2.5 py-1.5 font-bold text-brand-700 hover:bg-brand-100"
                      >
                        <Eye className="h-3.5 w-3.5" /> مراجعة الفاتورة
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedInvoice && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-label={`مراجعة الفاتورة ${selectedInvoice.invoice.invoiceNumber}`}
            className="max-h-[90vh] w-full max-w-3xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <h2 className="font-black text-slate-900">
                  مراجعة فاتورة {selectedInvoice.kind === 'sale' ? 'بيع' : 'شراء'} {selectedInvoice.invoice.invoiceNumber}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {formatDate(selectedInvoice.invoice.date)} · {selectedInvoice.invoice.status || 'مسجلة'}
                </p>
              </div>
              <button type="button" aria-label="إغلاق" onClick={() => setSelectedInvoice(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-2 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-3">
              <p>الإجمالي: <strong>{formatMoney(selectedInvoice.invoice.grandTotal)}</strong></p>
              <p>المدفوع: <strong>{formatMoney(selectedInvoice.invoice.paidAmount)}</strong></p>
              <p>المتبقي: <strong>{formatMoney(selectedInvoice.invoice.remainingAmount)}</strong></p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-right text-xs">
                <thead className="border-b bg-slate-50 text-slate-500">
                  <tr>
                    <th className="p-3">الصنف</th>
                    <th className="p-3">الكمية</th>
                    <th className="p-3">سعر الوحدة</th>
                    <th className="p-3">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(selectedInvoice.invoice.items || []).map((line, index) => {
                    const quantity = Number(line.quantity || 0);
                    const unitPrice = Number(line.unitPrice || 0);
                    const lineTotal = Number(line.total ?? line.totalPrice ?? line.subtotal ?? quantity * unitPrice);
                    return (
                      <tr key={line.id || index}>
                        <td className="p-3 font-semibold">{line.item?.nameAr || line.item?.name || line.description || 'صنف'}</td>
                        <td className="p-3 font-mono">{quantity}</td>
                        <td className="p-3 font-mono">{formatMoney(unitPrice)}</td>
                        <td className="p-3 font-mono font-bold">{formatMoney(lineTotal)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <button type="button" onClick={() => setSelectedInvoice(null)} className="rounded-lg bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700">
                إغلاق المراجعة
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
