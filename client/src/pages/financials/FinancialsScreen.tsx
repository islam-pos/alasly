import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { 
  Wallet, DollarSign, ArrowUpRight, ArrowDownLeft, 
  Building2, Receipt, Plus, Printer, CheckCircle2, 
  Clock, AlertCircle, X
} from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { PrintModal, CashVoucherPrint } from '../../components/common/PrintTemplates';
import { exportToExcel, exportToPdf, formatExportDate } from '../../utils/exports';
import { PartnersPanel } from './PartnersPanel';

const toDateInputValue = (date: Date) => {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 10);
};

export const FinancialsScreen: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();
  const { hasPermission } = useAuth();
  const canManageExpenses = hasPermission('manage_expenses');
  const canManageCashbox = hasPermission('manage_cashbox');
  const canManageBanks = hasPermission('manage_banks');
  const canManageAccounting = hasPermission('manage_accounting');
  const [activeTab, setActiveTab] = useState<'expenses' | 'revenues' | 'cashbox' | 'shifts' | 'banks' | 'cheques' | 'zakat' | 'partners'>('expenses');

  // Data states
  const [expenses, setExpenses] = useState<any[]>([]);
  const [revenues, setRevenues] = useState<any[]>([]);
  const [cashTransactions, setCashTransactions] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [banks, setBanks] = useState<any[]>([]);
  const [cheques, setCheques] = useState<any[]>([]);
  const [zakatHistory, setZakatHistory] = useState<any[]>([]);
  const [zakatPreview, setZakatPreview] = useState<any>(null);
  const [savingZakat, setSavingZakat] = useState(false);
  const [zakatForm, setZakatForm] = useState({
    asOfDate: toDateInputValue(new Date()),
    cashAmount: '0',
    bankAmount: '0',
    inventoryAmount: '0',
    receivablesAmount: '0',
    liabilitiesAmount: '0',
    goldPricePerGram: '',
    notes: '',
  });
  const [chequeOptions, setChequeOptions] = useState<any>({ salesInvoices: [], purchaseInvoices: [], banks: [] });
  const [isChequeModalOpen, setIsChequeModalOpen] = useState(false);
  const [bounceTarget, setBounceTarget] = useState<any>(null);
  const [bounceReason, setBounceReason] = useState('');
  const [processingChequeId, setProcessingChequeId] = useState<string | null>(null);
  const [selectedReconciliation, setSelectedReconciliation] = useState<any>(null);
  const [statementBusyBankId, setStatementBusyBankId] = useState<string | null>(null);
  const [matchingLineId, setMatchingLineId] = useState<string | null>(null);
  const [selectedMatchIds, setSelectedMatchIds] = useState<Record<string, string>>({});
  const [cashboxes, setCashboxes] = useState<any[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [chequeForm, setChequeForm] = useState({
    type: 'RECEIVED',
    bankId: '',
    invoiceId: '',
    chequeNumber: '',
    dueDate: new Date().toISOString().slice(0, 10),
    amount: '',
    notes: '',
  });

  // Print voucher modal
  const [selectedVoucherForPrint, setSelectedVoucherForPrint] = useState<any>(null);

  // Modals
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [isRevenueModalOpen, setIsRevenueModalOpen] = useState(false);
  const [isVoucherModalOpen, setIsVoucherModalOpen] = useState(false);
  const [isCloseShiftModalOpen, setIsCloseShiftModalOpen] = useState(false);
  const [selectedShiftToClose, setSelectedShiftToClose] = useState<any>(null);

  // Forms
  const [expenseForm, setExpenseForm] = useState({
    categoryId: '',
    categoryName: '',
    beneficiary: '',
    amount: '',
    paymentMethod: 'CASH',
    cashboxId: '',
    bankId: '',
    description: ''
  });

  const [revenueForm, setRevenueForm] = useState({
    categoryId: '',
    source: '',
    amount: '',
    paymentMethod: 'CASH',
    cashboxId: '',
    bankId: '',
    description: ''
  });

  const [voucherForm, setVoucherForm] = useState({
    type: 'RECEIPT', // RECEIPT or PAYMENT
    cashboxId: '',
    amount: '',
    partyName: '',
    description: ''
  });

  const [closeShiftForm, setCloseShiftForm] = useState({
    actualCash: '',
    differenceReason: '',
    notes: ''
  });

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const empty = { data: [] };
      const [eRes, rRes, cRes, sRes, bRes, chRes, zRes, cbRes, expCatRes] = await Promise.all([
        canManageExpenses ? api.financials.getExpenses() : Promise.resolve(empty),
        canManageExpenses ? api.financials.getRevenues() : Promise.resolve(empty),
        canManageCashbox ? api.financials.getCashTransactions() : Promise.resolve(empty),
        canManageCashbox ? api.financials.getCashShifts() : Promise.resolve(empty),
        canManageBanks ? api.financials.getBanks() : Promise.resolve(empty),
        canManageBanks ? api.financials.getCheques() : Promise.resolve(empty),
        canManageAccounting ? api.accounting.getZakat() : Promise.resolve({ data: { preview: null, history: [] } }),
        canManageCashbox ? api.financials.getCashboxes() : Promise.resolve(empty),
        canManageExpenses ? api.financials.getExpenseCategories() : Promise.resolve(empty)
      ]);
      setExpenses(eRes.data);
      setRevenues(rRes.data);
      setCashTransactions(cRes.data);
      setShifts(sRes.data);
      setBanks(bRes.data);
      setCheques(chRes.data);
      setZakatPreview(zRes.data.preview);
      setZakatHistory(zRes.data.history);
      if (zRes.data.preview) {
        setZakatForm((current) => ({
          ...current,
          asOfDate: toDateInputValue(new Date(zRes.data.preview.asOfDate)),
          cashAmount: String(zRes.data.preview.cashAmount),
          bankAmount: String(zRes.data.preview.bankAmount),
          inventoryAmount: String(zRes.data.preview.inventoryAmount),
          receivablesAmount: String(zRes.data.preview.receivablesAmount),
          liabilitiesAmount: String(zRes.data.preview.liabilitiesAmount),
          goldPricePerGram: current.goldPricePerGram || String(zRes.data.history[0]?.goldPricePerGram || ''),
        }));
      }
      setCashboxes(cbRes.data);
      setExpenseCategories(expCatRes.data);
    } catch (err: any) {
      showToast(err.response?.data?.error || 'فشل تحميل البيانات المالية', 'error');
    } finally {
      setLoading(false);
    }
  }, [canManageAccounting, canManageBanks, canManageCashbox, canManageExpenses, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openBankReconciliation = async (reconciliationId: string) => {
    try {
      const response = await api.financials.getBankReconciliation(reconciliationId);
      setSelectedReconciliation(response.data);
      setSelectedMatchIds({});
    } catch (err: any) {
      showToast(err.response?.data?.error || err.message || 'تعذر تحميل تفاصيل المطابقة', 'error');
    }
  };

  const importBankStatement = async (bankId: string, file?: File) => {
    if (!file) return;
    if (!file.name.toLocaleLowerCase().endsWith('.csv') || file.size > 5 * 1024 * 1024) {
      showToast('اختر ملف CSV لا يتجاوز حجمه 5 ميجابايت', 'error');
      return;
    }
    setStatementBusyBankId(bankId);
    try {
      const response = await api.financials.importBankStatement(bankId, file.name, await file.text());
      showToast(
        `تم استيراد الكشف: تمت مطابقة ${response.data.matchedCount} من ${response.data.lineCount} حركة`,
        'success',
      );
      await loadData();
      await openBankReconciliation(response.data.id);
    } catch (err: any) {
      showToast(err.response?.data?.error || err.message || 'تعذر استيراد كشف الحساب', 'error');
    } finally {
      setStatementBusyBankId(null);
    }
  };

  const matchStatementLine = async (lineId: string) => {
    const transactionId = selectedMatchIds[lineId];
    if (!selectedReconciliation || !transactionId) {
      showToast('اختر الحركة البنكية المطابقة أولاً', 'error');
      return;
    }
    setMatchingLineId(lineId);
    try {
      await api.financials.matchBankStatementLine(selectedReconciliation.id, lineId, transactionId);
      showToast('تمت مطابقة الحركة البنكية', 'success');
      await openBankReconciliation(selectedReconciliation.id);
      await loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || err.message || 'تعذر مطابقة الحركة', 'error');
    } finally {
      setMatchingLineId(null);
    }
  };

  const completeStatementReconciliation = async () => {
    if (!selectedReconciliation) return;
    if (!window.confirm('سيتم اعتماد المطابقة ومنع تعديلها. هل تريد المتابعة؟')) return;
    try {
      await api.financials.completeBankReconciliation(selectedReconciliation.id);
      showToast('تم اعتماد مطابقة كشف الحساب', 'success');
      await openBankReconciliation(selectedReconciliation.id);
      await loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || err.message || 'تعذر اعتماد المطابقة', 'error');
    }
  };

  const saveZakatSnapshot = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingZakat(true);
    try {
      await api.accounting.createZakatSnapshot({
        ...zakatForm,
        cashAmount: Number(zakatForm.cashAmount),
        bankAmount: Number(zakatForm.bankAmount),
        inventoryAmount: Number(zakatForm.inventoryAmount),
        receivablesAmount: Number(zakatForm.receivablesAmount),
        liabilitiesAmount: Number(zakatForm.liabilitiesAmount),
        goldPricePerGram: Number(zakatForm.goldPricePerGram),
      });
      showToast('تم حفظ لقطة الزكاة والحساب', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || err.message || 'تعذر حفظ حساب الزكاة', 'error');
    } finally {
      setSavingZakat(false);
    }
  };

  const openChequeModal = async () => {
    try {
      const response = await api.financials.getChequeOptions();
      const options = response.data;
      setChequeOptions(options);
      setChequeForm({
        type: 'RECEIVED',
        bankId: options.banks[0]?.id || '',
        invoiceId: '',
        chequeNumber: '',
        dueDate: new Date().toISOString().slice(0, 10),
        amount: '',
        notes: '',
      });
      setIsChequeModalOpen(true);
    } catch (err: any) {
      showToast(err.response?.data?.error || err.message || 'تعذر تحميل بيانات تسجيل الشيك', 'error');
    }
  };

  const submitCheque = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await api.financials.createCheque({
        ...chequeForm,
        amount: Number(chequeForm.amount),
      });
      showToast('تم تسجيل الشيك دون التأثير على الأرصدة', 'success');
      setIsChequeModalOpen(false);
      await loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || err.message || 'تعذر تسجيل الشيك', 'error');
    }
  };

  const clearCheque = async (cheque: any) => {
    if (!window.confirm(`سيتم ترحيل الشيك رقم ${cheque.chequeNumber} وتحديث أرصدة البنك والفاتورة. هل تريد المتابعة؟`)) return;
    setProcessingChequeId(cheque.id);
    try {
      await api.financials.clearCheque(cheque.id);
      showToast('تم ترحيل الشيك وتحديث الأرصدة', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || err.message || 'تعذر ترحيل الشيك', 'error');
    } finally {
      setProcessingChequeId(null);
    }
  };

  const submitChequeBounce = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!bounceTarget) return;
    setProcessingChequeId(bounceTarget.id);
    try {
      await api.financials.bounceCheque(bounceTarget.id, bounceReason);
      showToast(
        bounceTarget.status === 'PENDING'
          ? 'تم تسجيل ارتداد الشيك دون ترحيل أثر مالي'
          : 'تم عكس أثر الشيك وإعادة المديونية',
        'success',
      );
      setBounceTarget(null);
      setBounceReason('');
      await loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || err.message || 'تعذر تسجيل ارتداد الشيك', 'error');
    } finally {
      setProcessingChequeId(null);
    }
  };

  const cancelCheque = async (cheque: any) => {
    if (!window.confirm(`إلغاء الشيك رقم ${cheque.chequeNumber}؟ لن يتغير أي رصيد.`)) return;
    setProcessingChequeId(cheque.id);
    try {
      await api.financials.cancelCheque(cheque.id);
      showToast('تم إلغاء الشيك المعلق', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || err.message || 'تعذر إلغاء الشيك', 'error');
    } finally {
      setProcessingChequeId(null);
    }
  };

  const downloadBankStatementTemplate = () => {
    const csv = '\uFEFFDate,Description,Reference,Debit,Credit\r\n2026-10-15,Card settlement,TX-123,,1250.00\r\n';
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bank-statement-template.csv';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  useEffect(() => {
    const requestedTab = searchParams.get('tab');
    if ((requestedTab === 'expenses' || requestedTab === 'revenues' || requestedTab === 'categories') && canManageExpenses) setActiveTab(requestedTab === 'revenues' ? 'revenues' : 'expenses');
    else if ((requestedTab === 'cash' || requestedTab === 'cashbox') && canManageCashbox) setActiveTab('cashbox');
    else if (requestedTab === 'shifts' && canManageCashbox) setActiveTab('shifts');
    else if (requestedTab === 'banks' && canManageBanks) setActiveTab('banks');
    else if (requestedTab === 'cheques' && canManageBanks) setActiveTab('cheques');
    else if (requestedTab === 'zakat' && canManageAccounting) setActiveTab('zakat');
    else if (requestedTab === 'partners' && canManageAccounting) setActiveTab('partners');
    else if (canManageExpenses) setActiveTab('expenses');
    else if (canManageCashbox) setActiveTab('cashbox');
    else if (canManageBanks) setActiveTab('banks');
    else if (canManageAccounting) setActiveTab('zakat');
  }, [searchParams, canManageExpenses, canManageCashbox, canManageBanks, canManageAccounting]);

  // Top KPIs
  const totalCashboxBalance = cashboxes.reduce((sum, cb) => sum + (cb.balance || 0), 0);
  const totalBankBalance = banks.reduce((sum, b) => sum + (b.currentBalance || 0), 0);
  const totalExpenses = expenses.reduce((sum, e) => sum + (e.totalAmount || 0), 0);
  const totalRevenues = revenues.reduce((sum, r) => sum + (r.amount || 0), 0);

  const exportFinancialRecords = (format: 'excel' | 'pdf') => {
    const records =
      activeTab === 'expenses'
        ? expenses.map((record) => [record.expenseNumber, formatExportDate(record.date), record.category?.name || '', record.beneficiary || '', record.totalAmount, record.paymentMethod])
        : activeTab === 'revenues'
          ? revenues.map((record) => [record.revenueNumber, formatExportDate(record.date), record.category?.name || '', record.source || '', record.amount, record.paymentMethod])
          : activeTab === 'cashbox'
            ? cashTransactions.map((record) => [record.type, formatExportDate(record.date), record.partyName || '', record.description || '', record.amount, record.cashbox?.name || ''])
            : activeTab === 'shifts'
              ? shifts.map((record) => [record.shiftNumber, formatExportDate(record.startTime), record.cashierName || '', record.status, record.expectedCash, record.actualCash])
              : activeTab === 'cheques'
                ? cheques.map((record) => [record.chequeNumber, record.type === 'RECEIVED' ? 'وارد' : 'صادر', record.invoiceNumber, record.partyName, record.bank?.bankName || '', record.amount, record.status])
                : banks.map((record) => [record.bankName, record.accountNumber || '', record.currentBalance]);
    const headers =
      activeTab === 'expenses'
        ? ['رقم السند', 'التاريخ', 'التصنيف', 'المستفيد', 'المبلغ', 'طريقة الدفع']
        : activeTab === 'revenues'
          ? ['رقم السند', 'التاريخ', 'التصنيف', 'المصدر', 'المبلغ', 'طريقة الدفع']
          : activeTab === 'cashbox'
            ? ['النوع', 'التاريخ', 'الطرف', 'الوصف', 'المبلغ', 'الصندوق']
            : activeTab === 'shifts'
              ? ['رقم الوردية', 'التاريخ', 'الكاشير', 'الحالة', 'المتوقع', 'الفعلي']
              : activeTab === 'cheques'
                ? ['رقم الشيك', 'النوع', 'رقم الفاتورة', 'الطرف', 'البنك', 'المبلغ', 'الحالة']
                : ['البنك', 'رقم الحساب', 'الرصيد'];
    const title = `السجلات المالية - ${activeTab}`;
    if (format === 'excel') {
      exportToExcel(title, records.map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? '']))));
    } else {
      exportToPdf(title, headers, records);
    }
  };

  // Submit Expense
  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.financials.createExpense({
        ...expenseForm,
        amount: parseFloat(expenseForm.amount),
        cashboxId: expenseForm.paymentMethod === 'CASH' ? (expenseForm.cashboxId || cashboxes[0]?.id) : null,
        bankId: expenseForm.paymentMethod === 'BANK' ? (expenseForm.bankId || banks[0]?.id) : null,
      });
      showToast('تم تسجيل سند المصروف بنجاح', 'success');
      setIsExpenseModalOpen(false);
      setExpenseForm({ categoryId: '', categoryName: '', beneficiary: '', amount: '', paymentMethod: 'CASH', cashboxId: '', bankId: '', description: '' });
      loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'فشل حفظ المصروف', 'error');
    }
  };

  // Submit Revenue
  const handleCreateRevenue = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.financials.createRevenue({
        ...revenueForm,
        amount: parseFloat(revenueForm.amount),
        cashboxId: revenueForm.paymentMethod === 'CASH' ? (revenueForm.cashboxId || cashboxes[0]?.id) : null,
        bankId: revenueForm.paymentMethod === 'BANK' ? (revenueForm.bankId || banks[0]?.id) : null,
      });
      showToast('تم تسجيل سند الإيراد بنجاح', 'success');
      setIsRevenueModalOpen(false);
      setRevenueForm({ categoryId: '', source: '', amount: '', paymentMethod: 'CASH', cashboxId: '', bankId: '', description: '' });
      loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'فشل تسجيل الإيراد', 'error');
    }
  };

  // Submit Voucher
  const handleCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.financials.createCashVoucher({
        ...voucherForm,
        cashboxId: voucherForm.cashboxId || cashboxes[0]?.id,
        amount: parseFloat(voucherForm.amount),
      });
      showToast('تم تسجيل السند النقدي بنجاح', 'success');
      setIsVoucherModalOpen(false);
      setVoucherForm({ type: 'RECEIPT', cashboxId: '', amount: '', partyName: '', description: '' });
      loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'فشل تسجيل السند', 'error');
    }
  };

  // Close Cash Shift
  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedShiftToClose) return;
    try {
      await api.financials.closeCashShift({
        shiftId: selectedShiftToClose.id,
        actualCash: parseFloat(closeShiftForm.actualCash),
        differenceReason: closeShiftForm.differenceReason,
        notes: closeShiftForm.notes,
      });
      showToast('تم إغلاق وتسوية الوردية بنجاح', 'success');
      setIsCloseShiftModalOpen(false);
      setSelectedShiftToClose(null);
      setCloseShiftForm({ actualCash: '', differenceReason: '', notes: '' });
      loadData();
    } catch (err: any) {
      showToast(err.response?.data?.error || 'فشل إغلاق الوردية', 'error');
    }
  };

  const chequeInvoices = chequeForm.type === 'RECEIVED'
    ? chequeOptions.salesInvoices
    : chequeOptions.purchaseInvoices;
  const zakatGrossAssets = Math.round(([
    zakatForm.cashAmount,
    zakatForm.bankAmount,
    zakatForm.inventoryAmount,
    zakatForm.receivablesAmount,
  ].reduce((total, amount) => total + (Number(amount) || 0), 0) + Number.EPSILON) * 100) / 100;
  const zakatNetAssets = Math.round((Math.max(0, zakatGrossAssets - (Number(zakatForm.liabilitiesAmount) || 0)) + Number.EPSILON) * 100) / 100;
  const zakatNisab = Math.round(((Number(zakatForm.goldPricePerGram) || 0) * 85 + Number.EPSILON) * 100) / 100;
  const zakatAmount = zakatNisab > 0 && zakatNetAssets >= zakatNisab
    ? Math.round((zakatNetAssets * 0.025 + Number.EPSILON) * 100) / 100
    : 0;
  const canExportActiveTab = activeTab !== 'zakat' && activeTab !== 'partners';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
        <div>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2">
            <Wallet className="w-7 h-7 text-emerald-600" />
            الإدارة المالية والخزينة والبنوك
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            متابعة الصناديق النقدية، المصروفات، الإيرادات، حسابات البنوك وإغلاق ورديات الكاشير
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canExportActiveTab && <button
            onClick={() => exportFinancialRecords('excel')}
            className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2.5 rounded-xl font-bold text-sm"
          >
            Excel
          </button>}
          {canExportActiveTab && <button
            onClick={() => exportFinancialRecords('pdf')}
            className="flex items-center gap-2 bg-slate-800 hover:bg-slate-900 text-white px-3 py-2.5 rounded-xl font-bold text-sm"
          >
            PDF
          </button>}
          {canManageCashbox && <button
            onClick={() => setIsVoucherModalOpen(true)}
            className="flex items-center gap-2 bg-slate-800 hover:bg-slate-900 text-white px-4 py-2.5 rounded-xl font-bold text-sm shadow-sm transition"
          >
            <Receipt className="w-4 h-4" />
            سند قبض / صرف
          </button>}
          {canManageExpenses && <button
            onClick={() => setIsExpenseModalOpen(true)}
            className="flex items-center gap-2 bg-rose-600 hover:bg-rose-700 text-white px-4 py-2.5 rounded-xl font-bold text-sm shadow-sm transition"
          >
            <ArrowDownLeft className="w-4 h-4" />
            تسجيل مصروف
          </button>}
          {canManageExpenses && <button
            onClick={() => setIsRevenueModalOpen(true)}
            className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl font-bold text-sm shadow-md transition"
          >
            <ArrowUpRight className="w-4 h-4" />
            تسجيل إيراد
          </button>}
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-500">رصيد الصناديق النقدية</span>
            <div className="text-2xl font-black text-slate-900 mt-1">{totalCashboxBalance.toLocaleString()} ج.م</div>
            <span className="text-[11px] text-slate-400">في {cashboxes.length} صناديق نشطة</span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Wallet className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-500">أرصدة الحسابات البنكية</span>
            <div className="text-2xl font-black text-blue-700 mt-1">{totalBankBalance.toLocaleString()} ج.م</div>
            <span className="text-[11px] text-slate-400">في {banks.length} حسابات مصرفية</span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Building2 className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-500">إجمالي المصروفات المسجلة</span>
            <div className="text-2xl font-black text-rose-600 mt-1">{totalExpenses.toLocaleString()} ج.م</div>
            <span className="text-[11px] text-rose-600 font-medium">تشغيلية، إيجارات، فواتير</span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <ArrowDownLeft className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-500">إجمالي الإيرادات المتنوعة</span>
            <div className="text-2xl font-black text-emerald-600 mt-1">{totalRevenues.toLocaleString()} ج.م</div>
            <span className="text-[11px] text-emerald-600 font-medium">إيرادات أخرى غير المبيعات</span>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <ArrowUpRight className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 bg-white px-6 pt-2 rounded-t-2xl overflow-x-auto">
        {canManageExpenses && <button
          onClick={() => setActiveTab('expenses')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap transition ${
            activeTab === 'expenses' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ArrowDownLeft className="w-4 h-4" />
          سندات المصروفات ({expenses.length})
        </button>}
        {canManageExpenses && <button
          onClick={() => setActiveTab('revenues')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap transition ${
            activeTab === 'revenues' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ArrowUpRight className="w-4 h-4" />
          سندات الإيرادات ({revenues.length})
        </button>}
        {canManageCashbox && <button
          onClick={() => setActiveTab('cashbox')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap transition ${
            activeTab === 'cashbox' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Receipt className="w-4 h-4" />
          حركات الصناديق وسندات القبض/الصرف
        </button>}
        {canManageCashbox && <button
          onClick={() => setActiveTab('shifts')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap transition ${
            activeTab === 'shifts' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Clock className="w-4 h-4" />
          ورديات الكاشير والتسوية ({shifts.length})
        </button>}
        {canManageBanks && <button
          onClick={() => setActiveTab('banks')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap transition ${
            activeTab === 'banks' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Building2 className="w-4 h-4" />
          الحسابات المصرفية ({banks.length})
        </button>}
        {canManageBanks && <button
          onClick={() => setActiveTab('cheques')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap transition ${
            activeTab === 'cheques' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Receipt className="w-4 h-4" />
          دفتر الشيكات ({cheques.length})
        </button>}
        {canManageAccounting && <button
          onClick={() => setActiveTab('zakat')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap transition ${
            activeTab === 'zakat' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <DollarSign className="w-4 h-4" />
          حاسبة الزكاة
        </button>}
        {canManageAccounting && <button
          onClick={() => setActiveTab('partners')}
          className={`pb-4 px-4 font-bold text-sm border-b-2 flex items-center gap-2 whitespace-nowrap transition ${
            activeTab === 'partners' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Building2 className="w-4 h-4" />
          حسابات الشركاء
        </button>}
      </div>

      {/* Tab 1: Expenses */}
      {activeTab === 'expenses' && canManageExpenses && (
        <div className="bg-white rounded-b-2xl border border-slate-200 border-t-0 p-6">
          <div className="overflow-x-auto border rounded-xl">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b text-xs">
                <tr>
                  <th className="py-3 px-4">رقم السند</th>
                  <th className="py-3 px-4">التاريخ</th>
                  <th className="py-3 px-4">التصنيف</th>
                  <th className="py-3 px-4">المستفيد</th>
                  <th className="py-3 px-4">طريقة الدفع</th>
                  <th className="py-3 px-4 text-left">المبلغ</th>
                  <th className="py-3 px-4 text-left">الضريبة</th>
                  <th className="py-3 px-4 text-left">الإجمالي</th>
                  <th className="py-3 px-4 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenses.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-8 text-slate-400">لا توجد مصروفات مسجلة</td>
                  </tr>
                ) : (
                  expenses.map(exp => (
                    <tr key={exp.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">{exp.expenseNumber}</td>
                      <td className="py-3 px-4 text-xs text-slate-500">{new Date(exp.date).toLocaleDateString('ar-SA')}</td>
                      <td className="py-3 px-4">
                        <span className="text-xs bg-slate-100 px-2 py-0.5 rounded font-semibold text-slate-700">
                          {exp.category?.nameAr || exp.category?.name || 'مصروف عام'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-800">{exp.beneficiary}</td>
                      <td className="py-3 px-4 text-xs">
                        {exp.paymentMethod === 'CASH' ? `نقداً (${exp.cashbox?.name || 'الخزينة'})` : `بنك (${exp.bank?.name || 'الحساب'})`}
                      </td>
                      <td className="py-3 px-4 text-left font-mono">{exp.amount.toLocaleString()} ج.م</td>
                      <td className="py-3 px-4 text-left font-mono text-xs text-slate-500">{(exp.taxAmount || 0).toLocaleString()} ج.م</td>
                      <td className="py-3 px-4 text-left font-mono font-bold text-rose-600">{exp.totalAmount.toLocaleString()} ج.م</td>
                      <td className="py-3 px-4 text-center">
                        <button
                          onClick={() => setSelectedVoucherForPrint({
                            type: 'PAYMENT',
                            voucherNumber: exp.expenseNumber,
                            date: exp.date,
                            partyName: exp.beneficiary,
                            amount: exp.totalAmount,
                            description: exp.description || `سداد مصروف ${exp.category?.nameAr || exp.category?.name || ''}`,
                            paymentMethod: exp.paymentMethod,
                            cashbox: exp.cashbox
                          })}
                          className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                          title="طباعة سند صرف"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Revenues */}
      {activeTab === 'revenues' && canManageExpenses && (
        <div className="bg-white rounded-b-2xl border border-slate-200 border-t-0 p-6">
          <div className="overflow-x-auto border rounded-xl">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b text-xs">
                <tr>
                  <th className="py-3 px-4">رقم السند</th>
                  <th className="py-3 px-4">التاريخ</th>
                  <th className="py-3 px-4">التصنيف</th>
                  <th className="py-3 px-4">الجهة / المصدر</th>
                  <th className="py-3 px-4">طريقة القبض</th>
                  <th className="py-3 px-4 text-left">المبلغ المستلم</th>
                  <th className="py-3 px-4 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {revenues.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-8 text-slate-400">لا توجد إيرادات مسجلة</td>
                  </tr>
                ) : (
                  revenues.map(rev => (
                    <tr key={rev.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">{rev.revenueNumber}</td>
                      <td className="py-3 px-4 text-xs text-slate-500">{new Date(rev.date).toLocaleDateString('ar-SA')}</td>
                      <td className="py-3 px-4">
                        <span className="text-xs bg-slate-100 px-2 py-0.5 rounded font-semibold text-slate-700">
                          {rev.category?.nameAr || 'إيراد متنوع'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-800">{rev.source}</td>
                      <td className="py-3 px-4 text-xs">
                        {rev.paymentMethod === 'CASH' ? `نقداً (${rev.cashbox?.name || 'الخزينة'})` : `بنك (${rev.bank?.name || 'الحساب'})`}
                      </td>
                      <td className="py-3 px-4 text-left font-mono font-bold text-emerald-600">{rev.amount.toLocaleString()} ج.م</td>
                      <td className="py-3 px-4 text-center">
                        <button
                          onClick={() => setSelectedVoucherForPrint({
                            type: 'RECEIPT',
                            voucherNumber: rev.revenueNumber,
                            date: rev.date,
                            partyName: rev.source,
                            amount: rev.amount,
                            description: rev.description || `قبض إيراد ${rev.category?.nameAr || ''}`,
                            paymentMethod: rev.paymentMethod,
                            cashbox: rev.cashbox
                          })}
                          className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                          title="طباعة سند قبض"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Cash Transactions */}
      {activeTab === 'cashbox' && canManageCashbox && (
        <div className="bg-white rounded-b-2xl border border-slate-200 border-t-0 p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {cashboxes.map(cb => (
              <div key={cb.id} className="p-4 rounded-xl border bg-slate-50/50 flex justify-between items-center">
                <div>
                  <h3 className="font-bold text-slate-900">{cb.name}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">فرع: {cb.branch?.name || 'المركز الرئيسي'}</p>
                </div>
                <div className="text-left">
                  <span className="text-xs text-slate-400 block">الرصيد الدفتري الحالي</span>
                  <span className="font-mono text-xl font-black text-emerald-700">{cb.balance?.toLocaleString()} ج.م</span>
                </div>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto border rounded-xl">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b text-xs">
                <tr>
                  <th className="py-3 px-4">التاريخ والوقت</th>
                  <th className="py-3 px-4">نوع الحركة</th>
                  <th className="py-3 px-4">الطرف الثاني</th>
                  <th className="py-3 px-4">البيان</th>
                  <th className="py-3 px-4">الصندوق</th>
                  <th className="py-3 px-4 text-left">المبلغ</th>
                  <th className="py-3 px-4 text-center">طباعة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cashTransactions.map(tx => {
                  const isReceipt = tx.type === 'RECEIPT';
                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 text-xs font-mono text-slate-500">
                        {new Date(tx.date).toLocaleDateString('ar-SA')} {new Date(tx.date).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`text-xs px-2 py-0.5 rounded font-bold ${
                          isReceipt ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                        }`}>
                          {isReceipt ? 'قبض نقدي' : 'صرف نقدي'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-800">{tx.partyName || '-'}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{tx.description || '-'}</td>
                      <td className="py-3 px-4 text-xs">{tx.cashbox?.name}</td>
                      <td className="py-3 px-4 text-left font-mono font-bold">
                        <span className={isReceipt ? 'text-emerald-700' : 'text-rose-600'}>
                          {isReceipt ? '+' : '-'}{tx.amount.toLocaleString()} ج.م
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          onClick={() => setSelectedVoucherForPrint(tx)}
                          className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                          title="معاينة وطباعة"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Cash Shifts */}
      {activeTab === 'shifts' && canManageCashbox && (
        <div className="bg-white rounded-b-2xl border border-slate-200 border-t-0 p-6">
          <div className="overflow-x-auto border rounded-xl">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b text-xs">
                <tr>
                  <th className="py-3 px-4">رقم الوردية</th>
                  <th className="py-3 px-4">الصندوق</th>
                  <th className="py-3 px-4">وقت البدء</th>
                  <th className="py-3 px-4">وقت الإغلاق</th>
                  <th className="py-3 px-4 text-left">الرصيد الافتتاحي</th>
                  <th className="py-3 px-4 text-left">المتوقع دفترياً</th>
                  <th className="py-3 px-4 text-left">الفعلي بالجرد</th>
                  <th className="py-3 px-4 text-left">الفارق (عجز/فائض)</th>
                  <th className="py-3 px-4 text-center">الحالة / إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shifts.map(shift => {
                  const isOpen = shift.status === 'OPEN';
                  return (
                    <tr key={shift.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">{shift.shiftNumber}</td>
                      <td className="py-3 px-4 text-xs font-semibold">{shift.cashbox?.name}</td>
                      <td className="py-3 px-4 text-xs text-slate-500">{new Date(shift.startTime).toLocaleString('ar-SA')}</td>
                      <td className="py-3 px-4 text-xs text-slate-500">{shift.endTime ? new Date(shift.endTime).toLocaleString('ar-SA') : 'جارية الآن...'}</td>
                      <td className="py-3 px-4 text-left font-mono">{shift.startCash.toLocaleString()} ج.م</td>
                      <td className="py-3 px-4 text-left font-mono font-bold text-slate-800">{shift.expectedCash.toLocaleString()} ج.م</td>
                      <td className="py-3 px-4 text-left font-mono">{shift.actualCash !== null ? `${shift.actualCash.toLocaleString()} ج.م` : '-'}</td>
                      <td className="py-3 px-4 text-left font-mono font-bold">
                        {shift.difference === null ? (
                          '-'
                        ) : shift.difference === 0 ? (
                          <span className="text-emerald-600">0 (مطابق)</span>
                        ) : shift.difference > 0 ? (
                          <span className="text-blue-600">+{shift.difference} (فائض)</span>
                        ) : (
                          <span className="text-rose-600">{shift.difference} (عجز)</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {isOpen ? (
                          <button
                            onClick={() => {
                              setSelectedShiftToClose(shift);
                              setCloseShiftForm({ actualCash: shift.expectedCash.toString(), differenceReason: '', notes: '' });
                              setIsCloseShiftModalOpen(true);
                            }}
                            className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold px-3 py-1 rounded-lg transition"
                          >
                            إغلاق الوردية
                          </button>
                        ) : (
                          <span className="bg-emerald-100 text-emerald-800 text-xs px-2.5 py-1 rounded-full font-bold">
                            مغلقة ومسوّاة
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 5: Bank Accounts */}
      {activeTab === 'banks' && canManageBanks && (
        <div className="bg-white rounded-b-2xl border border-slate-200 border-t-0 p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {banks.map(bank => (
              <div key={bank.id} className="p-5 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-4">
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="font-bold text-lg text-slate-900 flex items-center gap-2">
                      <Building2 className="w-5 h-5 text-blue-600" />
                      {bank.bankName}
                    </h3>
                    <p className="text-xs text-slate-500 font-mono mt-1">آيبان: {bank.iban}</p>
                    <p className="text-xs text-slate-500 font-mono">رقم الحساب: {bank.accountNumber}</p>
                  </div>
                  <div className="text-left">
                    <span className="text-xs text-slate-400 block">الرصيد المتاح</span>
                    <span className="font-mono text-xl font-black text-blue-800">{bank.currentBalance.toLocaleString()} ج.م</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                  <label className="cursor-pointer rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white">
                    {statementBusyBankId === bank.id ? 'جارٍ الاستيراد...' : 'استيراد كشف CSV'}
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      disabled={statementBusyBankId !== null}
                      className="sr-only"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        void importBankStatement(bank.id, file);
                      }}
                    />
                  </label>
                  <button type="button" onClick={downloadBankStatementTemplate} className="rounded-lg border bg-white px-3 py-2 text-xs font-bold text-slate-700">
                    تنزيل نموذج CSV
                  </button>
                  <span className="text-xs text-slate-500">يدعم Date وAmount أو Date وDebit وCredit</span>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-bold text-slate-600">مطابقات كشوف الحساب الأخيرة</span>
                  {bank.reconciliations?.map((reconciliation: any) => (
                    <div key={reconciliation.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white p-2 text-xs">
                      <span className="min-w-0 truncate">{reconciliation.fileName}</span>
                      <span className={reconciliation.unmatchedCount ? 'font-bold text-amber-700' : 'font-bold text-emerald-700'}>
                        {reconciliation.completedAt
                          ? 'معتمدة'
                          : `${reconciliation.matchedCount}/${reconciliation.matchedCount + reconciliation.unmatchedCount} مطابقة`}
                      </span>
                      <button type="button" onClick={() => void openBankReconciliation(reconciliation.id)} className="rounded border px-2 py-1 font-bold text-blue-700">
                        التفاصيل
                      </button>
                    </div>
                  ))}
                  {bank.reconciliations?.length === 0 && <p className="text-xs text-slate-400">لم يتم استيراد كشوف حساب بعد</p>}
                </div>

                <div className="border-t pt-3">
                  <span className="text-xs font-bold text-slate-600 block mb-2">آخر العمليات على هذا الحساب:</span>
                  <div className="space-y-1.5">
                    {bank.transactions?.length === 0 ? (
                      <p className="text-xs text-slate-400">لا توجد حركات حديثة</p>
                    ) : (
                      bank.transactions?.map((t: any) => (
                        <div key={t.id} className="flex justify-between text-xs bg-white p-2 rounded-lg border">
                          <span className="text-slate-700">{t.description || t.type}</span>
                          <span className={`font-mono font-bold ${t.type === 'DEPOSIT' || t.type === 'CARD_SETTLEMENT' ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {t.type === 'DEPOSIT' || t.type === 'CARD_SETTLEMENT' ? '+' : '-'}{t.amount.toLocaleString()} ج.م
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {selectedReconciliation && (
            <section className="space-y-4 rounded-2xl border border-blue-200 bg-blue-50/40 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-black text-slate-900">{selectedReconciliation.fileName}</h3>
                  <p className="text-xs text-slate-500">
                    {selectedReconciliation.bank?.bankName} · {new Date(selectedReconciliation.statementStart).toLocaleDateString('ar-EG')} — {new Date(selectedReconciliation.statementEnd).toLocaleDateString('ar-EG')}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-lg bg-white px-3 py-2 text-xs font-bold">
                    المطابق: {selectedReconciliation.lines.filter((line: any) => line.matchedAt).length}/{selectedReconciliation.lines.length}
                  </span>
                  {!selectedReconciliation.completedAt && (
                    <button
                      type="button"
                      disabled={selectedReconciliation.lines.some((line: any) => !line.matchedAt)}
                      onClick={() => void completeStatementReconciliation()}
                      className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                    >
                      اعتماد المطابقة
                    </button>
                  )}
                  <button type="button" onClick={() => setSelectedReconciliation(null)} className="rounded-lg border bg-white px-3 py-2 text-xs font-bold">
                    إغلاق
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border bg-white">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-100 font-bold text-slate-600">
                    <tr>
                      <th className="p-3">التاريخ</th>
                      <th className="p-3">البيان / المرجع</th>
                      <th className="p-3">الاتجاه</th>
                      <th className="p-3">المبلغ</th>
                      <th className="p-3">الحركة بالنظام</th>
                      <th className="p-3">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {selectedReconciliation.lines.map((line: any) => {
                      const compatibleTransactions = (selectedReconciliation.availableTransactions || []).filter((transaction: any) => {
                        const incoming = line.direction === 'CREDIT';
                        const directionMatches = incoming
                          ? ['DEPOSIT', 'CARD_SETTLEMENT'].includes(transaction.type)
                          : transaction.type === 'WITHDRAWAL';
                        return directionMatches && Math.abs(transaction.amount - line.amount) <= 0.01;
                      });
                      return (
                        <tr key={line.id}>
                          <td className="p-3 whitespace-nowrap">{new Date(line.transactionDate).toLocaleDateString('ar-EG')}</td>
                          <td className="p-3">{line.description || '-'}<span className="block text-slate-400">{line.referenceNumber || ''}</span></td>
                          <td className="p-3">{line.direction === 'CREDIT' ? 'إيداع' : 'سحب'}</td>
                          <td className="p-3 font-mono font-bold">{line.amount.toLocaleString('ar-EG')} ج.م</td>
                          <td className="p-3">
                            {line.matchedTransaction
                              ? `${line.matchedTransaction.description || line.matchedTransaction.type} · ${new Date(line.matchedTransaction.date).toLocaleDateString('ar-EG')}`
                              : selectedReconciliation.completedAt
                                ? 'غير مطابق'
                                : (
                                  <select
                                    value={selectedMatchIds[line.id] || ''}
                                    onChange={(event) => setSelectedMatchIds((current) => ({ ...current, [line.id]: event.target.value }))}
                                    className="max-w-xs rounded border p-2"
                                  >
                                    <option value="">اختر حركة مطابقة...</option>
                                    {compatibleTransactions.map((transaction: any) => (
                                      <option key={transaction.id} value={transaction.id}>
                                        {new Date(transaction.date).toLocaleDateString('ar-EG')} · {transaction.description || transaction.type} · {transaction.amount.toLocaleString('ar-EG')} ج.م
                                      </option>
                                    ))}
                                  </select>
                                )}
                          </td>
                          <td className="p-3">
                            {!line.matchedAt && !selectedReconciliation.completedAt && (
                              <button
                                type="button"
                                disabled={!selectedMatchIds[line.id] || matchingLineId === line.id}
                                onClick={() => void matchStatementLine(line.id)}
                                className="rounded bg-blue-700 px-3 py-2 font-bold text-white disabled:opacity-50"
                              >
                                {matchingLineId === line.id ? 'جارٍ المطابقة...' : 'مطابقة'}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {selectedReconciliation.availableTransactions?.length > 0 && (
                <p className="text-xs text-slate-600">
                  توجد {selectedReconciliation.availableTransactions.length} حركة بنكية غير مطابقة خلال فترة قريبة؛ قد تكون حركات معلقة خارج كشف الحساب.
                </p>
              )}
            </section>
          )}
        </div>
      )}

      {activeTab === 'cheques' && canManageBanks && (
        <div className="bg-white rounded-b-2xl border border-slate-200 border-t-0 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-slate-900">دفتر الشيكات</h2>
              <p className="text-xs text-slate-500">الشيك المعلق لا يغيّر رصيد البنك أو الفاتورة حتى ترحيله.</p>
            </div>
            <button
              type="button"
              onClick={() => void openChequeModal()}
              className="flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-800"
            >
              <Plus className="w-4 h-4" />
              تسجيل شيك
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-right text-sm">
              <thead className="bg-slate-50 text-xs font-bold text-slate-600">
                <tr>
                  <th className="p-3">رقم الشيك / الاستحقاق</th>
                  <th className="p-3">النوع والطرف</th>
                  <th className="p-3">الفاتورة</th>
                  <th className="p-3">الحساب البنكي</th>
                  <th className="p-3 text-left">المبلغ</th>
                  <th className="p-3">الحالة</th>
                  <th className="p-3">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cheques.length === 0 ? (
                  <tr><td colSpan={7} className="p-8 text-center text-slate-400">لا توجد شيكات مسجلة</td></tr>
                ) : cheques.map((cheque) => (
                  <tr key={cheque.id}>
                    <td className="p-3">
                      <span className="font-bold">{cheque.chequeNumber}</span>
                      <span className="block text-xs text-slate-500">{new Date(cheque.dueDate).toLocaleDateString('ar-EG')}</span>
                    </td>
                    <td className="p-3">
                      <span className="font-bold">{cheque.type === 'RECEIVED' ? 'وارد' : 'صادر'}</span>
                      <span className="block text-xs text-slate-500">{cheque.partyName}</span>
                    </td>
                    <td className="p-3">{cheque.invoiceNumber}</td>
                    <td className="p-3">{cheque.bank?.bankName || '-'}</td>
                    <td className="p-3 text-left font-mono font-bold">{Number(cheque.amount).toLocaleString('ar-EG')} ج.م</td>
                    <td className="p-3">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                        cheque.status === 'CLEARED' ? 'bg-emerald-100 text-emerald-800'
                          : cheque.status === 'PENDING' ? 'bg-amber-100 text-amber-800'
                            : cheque.status === 'BOUNCED' ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-100 text-slate-600'
                      }`}>
                        {cheque.status === 'CLEARED' ? 'مُرحّل'
                          : cheque.status === 'PENDING' ? 'معلّق'
                            : cheque.status === 'BOUNCED' ? 'مرتد'
                              : 'ملغي'}
                      </span>
                      {cheque.bounceReason && <span className="mt-1 block max-w-48 text-xs text-rose-700">{cheque.bounceReason}</span>}
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1.5">
                        {cheque.status === 'PENDING' && <>
                          <button
                            type="button"
                            disabled={processingChequeId === cheque.id}
                            onClick={() => void clearCheque(cheque)}
                            className="rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                          >
                            ترحيل
                          </button>
                          <button
                            type="button"
                            disabled={processingChequeId === cheque.id}
                            onClick={() => { setBounceTarget(cheque); setBounceReason(''); }}
                            className="rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-bold text-rose-700 disabled:opacity-50"
                          >
                            تسجيل ارتداد
                          </button>
                          <button
                            type="button"
                            disabled={processingChequeId === cheque.id}
                            onClick={() => void cancelCheque(cheque)}
                            className="rounded-lg border px-2.5 py-1.5 text-xs font-bold text-slate-600 disabled:opacity-50"
                          >
                            إلغاء
                          </button>
                        </>}
                        {cheque.status === 'CLEARED' && (
                          <button
                            type="button"
                            disabled={processingChequeId === cheque.id}
                            onClick={() => { setBounceTarget(cheque); setBounceReason(''); }}
                            className="rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-bold text-rose-700 disabled:opacity-50"
                          >
                            تسجيل ارتداد
                          </button>
                        )}
                        {cheque.status === 'BOUNCED' && cheque.clearedAt && (
                          <span className="text-xs text-slate-500">تم عكس الأثر المالي</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'zakat' && canManageAccounting && (
        <div className="bg-white rounded-b-2xl border border-slate-200 border-t-0 p-6 space-y-6">
          <div>
            <h2 className="text-lg font-black text-slate-900">حاسبة زكاة المال</h2>
            <p className="mt-1 text-xs leading-6 text-slate-500">
              تقدير للمراجعة وليس فتوى أو قيدًا محاسبيًا. تُجمع الأرصدة الحالية؛ قيمة المخزون السوقية تقديرية من سعر البيع المسجل،
              وتُعامل أرصدة الموردين الحالية كالتزامات قصيرة الأجل. لا يتحقق النظام من مرور الحول.
            </p>
          </div>

          {zakatPreview?.unpricedInventoryItemCount > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              يوجد {zakatPreview.unpricedInventoryItemCount} رصيد مخزون ({zakatPreview.unpricedInventoryQuantity} قطعة) بلا سعر بيع؛
              لم تدخل قيمتها تلقائيًا. راجع قيمة المخزون يدويًا قبل حفظ اللقطة.
            </div>
          )}

          <form onSubmit={saveZakatSnapshot} className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {([
                { key: 'cashAmount', label: 'أرصدة الصناديق النقدية' },
                { key: 'bankAmount', label: 'أرصدة الحسابات البنكية' },
                { key: 'inventoryAmount', label: 'المخزون بسعر السوق التقديري' },
                { key: 'receivablesAmount', label: 'الديون المرجوة وأرصدة الموردين الدائنة' },
                { key: 'liabilitiesAmount', label: 'الالتزامات قصيرة الأجل' },
              ] as const).map((field) => (
                <label key={field.key} className="text-xs font-bold text-slate-600">
                  {field.label}
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={zakatForm[field.key]}
                    onChange={(event) => setZakatForm((current) => ({ ...current, [field.key]: event.target.value }))}
                    className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal text-slate-900"
                  />
                </label>
              ))}
              <label className="text-xs font-bold text-slate-600">
                سعر جرام الذهب (ج.م)
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={zakatForm.goldPricePerGram}
                  onChange={(event) => setZakatForm((current) => ({ ...current, goldPricePerGram: event.target.value }))}
                  className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal text-slate-900"
                />
                <span className="mt-1 block font-normal">النصاب المحسوب = قيمة 85 جرامًا</span>
              </label>
              <label className="text-xs font-bold text-slate-600">
                تاريخ اللقطة
                <input
                  required
                  type="date"
                  max={toDateInputValue(new Date())}
                  value={zakatForm.asOfDate}
                  onChange={(event) => setZakatForm((current) => ({ ...current, asOfDate: event.target.value }))}
                  className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal text-slate-900"
                />
                <span className="mt-1 block font-normal">التاريخ لا يعيد بناء أرصدة تاريخية.</span>
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border bg-slate-50 p-4">
                <span className="text-xs text-slate-500">صافي الوعاء بعد الالتزامات</span>
                <strong className="mt-1 block text-lg font-black text-slate-900">{zakatNetAssets.toLocaleString('ar-EG')} ج.م</strong>
              </div>
              <div className="rounded-xl border bg-slate-50 p-4">
                <span className="text-xs text-slate-500">النصاب (85 جرام ذهب)</span>
                <strong className="mt-1 block text-lg font-black text-slate-900">{zakatNisab.toLocaleString('ar-EG')} ج.م</strong>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <span className="text-xs text-emerald-700">المبلغ التقديري (2.5%)</span>
                <strong className="mt-1 block text-lg font-black text-emerald-800">
                  {zakatAmount.toLocaleString('ar-EG', { maximumFractionDigits: 2 })} ج.م
                </strong>
              </div>
            </div>

            <label className="block text-xs font-bold text-slate-600">
              ملاحظات المراجعة
              <textarea
                value={zakatForm.notes}
                onChange={(event) => setZakatForm((current) => ({ ...current, notes: event.target.value }))}
                rows={2}
                maxLength={1000}
                className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal text-slate-900"
              />
            </label>
            <button
              type="submit"
              disabled={savingZakat || Number(zakatForm.goldPricePerGram) <= 0}
              className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
            >
              {savingZakat ? 'جارٍ حفظ اللقطة...' : 'حفظ لقطة الزكاة'}
            </button>
          </form>

          <section className="space-y-3 border-t pt-5">
            <h3 className="font-bold text-slate-900">اللقطات المحفوظة</h3>
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-right text-sm">
                <thead className="bg-slate-50 text-xs font-bold text-slate-600">
                  <tr>
                    <th className="p-3">التاريخ</th>
                    <th className="p-3">صافي الوعاء</th>
                    <th className="p-3">النصاب</th>
                    <th className="p-3">الزكاة التقديرية</th>
                    <th className="p-3">سعر جرام الذهب</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {zakatHistory.length === 0 ? (
                    <tr><td colSpan={5} className="p-6 text-center text-slate-400">لم تُحفظ لقطات سابقة</td></tr>
                  ) : zakatHistory.map((snapshot) => (
                    <tr key={snapshot.id}>
                      <td className="p-3">{new Date(snapshot.asOfDate).toLocaleDateString('ar-EG')}</td>
                      <td className="p-3">{Number(snapshot.netAssets).toLocaleString('ar-EG')} ج.م</td>
                      <td className="p-3">{Number(snapshot.nisabAmount).toLocaleString('ar-EG')} ج.م</td>
                      <td className="p-3 font-bold text-emerald-800">{Number(snapshot.zakatAmount).toLocaleString('ar-EG')} ج.م</td>
                      <td className="p-3">{Number(snapshot.goldPricePerGram).toLocaleString('ar-EG')} ج.م</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'partners' && canManageAccounting && <PartnersPanel />}

      {isChequeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="mb-1 text-lg font-black text-slate-900">تسجيل شيك</h3>
            <p className="mb-5 text-xs text-slate-500">سيظل الشيك معلقاً دون أي أثر على الأرصدة حتى ترحيله.</p>
            <form onSubmit={submitCheque} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-bold text-slate-600">
                  نوع الشيك
                  <select
                    required
                    value={chequeForm.type}
                    onChange={(event) => setChequeForm({ ...chequeForm, type: event.target.value, invoiceId: '', amount: '' })}
                    className="mt-1 w-full rounded-xl border bg-white px-3 py-2.5 text-sm font-normal text-slate-900"
                  >
                    <option value="RECEIVED">وارد من عميل</option>
                    <option value="ISSUED">صادر لمورد</option>
                  </select>
                </label>
                <label className="text-xs font-bold text-slate-600">
                  الحساب البنكي
                  <select
                    required
                    value={chequeForm.bankId}
                    onChange={(event) => setChequeForm({ ...chequeForm, bankId: event.target.value })}
                    className="mt-1 w-full rounded-xl border bg-white px-3 py-2.5 text-sm font-normal text-slate-900"
                  >
                    <option value="">اختر الحساب</option>
                    {chequeOptions.banks.map((bank: any) => (
                      <option key={bank.id} value={bank.id}>{bank.bankName} · {bank.accountNumber}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block text-xs font-bold text-slate-600">
                الفاتورة والطرف
                <select
                  required
                  value={chequeForm.invoiceId}
                  onChange={(event) => {
                    const invoice = chequeInvoices.find((candidate: any) => candidate.id === event.target.value);
                    setChequeForm({ ...chequeForm, invoiceId: event.target.value, amount: invoice ? String(invoice.remainingAmount) : '' });
                  }}
                  className="mt-1 w-full rounded-xl border bg-white px-3 py-2.5 text-sm font-normal text-slate-900"
                >
                  <option value="">اختر الفاتورة</option>
                  {chequeInvoices.map((invoice: any) => (
                    <option key={invoice.id} value={invoice.id}>
                      {invoice.invoiceNumber} · {chequeForm.type === 'RECEIVED' ? invoice.customer?.name || 'عميل نقدي' : invoice.supplier?.name} · متبقي {Number(invoice.remainingAmount).toLocaleString('ar-EG')} ج.م
                    </option>
                  ))}
                </select>
                {chequeInvoices.length === 0 && <span className="mt-1 block font-normal text-amber-700">لا توجد فواتير مفتوحة متاحة لهذا النوع.</span>}
              </label>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-xs font-bold text-slate-600">
                  رقم الشيك
                  <input required value={chequeForm.chequeNumber} onChange={(event) => setChequeForm({ ...chequeForm, chequeNumber: event.target.value })} className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal" />
                </label>
                <label className="text-xs font-bold text-slate-600">
                  تاريخ الاستحقاق
                  <input required type="date" value={chequeForm.dueDate} onChange={(event) => setChequeForm({ ...chequeForm, dueDate: event.target.value })} className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal" />
                </label>
                <label className="text-xs font-bold text-slate-600">
                  قيمة الشيك
                  <input required type="number" min="0.01" step="0.01" max={chequeInvoices.find((invoice: any) => invoice.id === chequeForm.invoiceId)?.remainingAmount} value={chequeForm.amount} onChange={(event) => setChequeForm({ ...chequeForm, amount: event.target.value })} className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal" />
                </label>
              </div>
              <label className="block text-xs font-bold text-slate-600">
                ملاحظات
                <input value={chequeForm.notes} onChange={(event) => setChequeForm({ ...chequeForm, notes: event.target.value })} className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal" />
              </label>
              <div className="flex justify-end gap-2 border-t pt-4">
                <button type="button" onClick={() => setIsChequeModalOpen(false)} className="rounded-xl border px-4 py-2 text-sm font-bold">إلغاء</button>
                <button type="submit" disabled={!chequeOptions.banks.length || !chequeForm.invoiceId} className="rounded-xl bg-blue-700 px-5 py-2 text-sm font-bold text-white disabled:opacity-50">حفظ كشيك معلق</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {bounceTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={submitChequeBounce} className="w-full max-w-md space-y-4 rounded-2xl border bg-white p-6 shadow-xl">
            <h3 className="text-lg font-black text-slate-900">تسجيل ارتداد الشيك {bounceTarget.chequeNumber}</h3>
            <p className="text-sm text-slate-600">
              {bounceTarget.status === 'PENDING'
                ? 'سيتم تسجيل الارتداد دون أي ترحيل مالي.'
                : 'سيتم عكس الحركة البنكية والقيد المحاسبي وإعادة المديونية.'}
            </p>
            <label className="block text-xs font-bold text-slate-600">
              سبب الارتداد
              <input autoFocus required value={bounceReason} onChange={(event) => setBounceReason(event.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal" />
            </label>
            <div className="flex justify-end gap-2 border-t pt-4">
              <button type="button" onClick={() => setBounceTarget(null)} className="rounded-xl border px-4 py-2 text-sm font-bold">إلغاء</button>
              <button type="submit" disabled={processingChequeId === bounceTarget.id} className="rounded-xl bg-rose-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">تأكيد الارتداد</button>
            </div>
          </form>
        </div>
      )}

      {/* Expense Modal */}
      {isExpenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6 border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
              <ArrowDownLeft className="w-5 h-5 text-rose-600" />
              تسجيل سند صرف مصروف جديد
            </h3>
            <form onSubmit={handleCreateExpense} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">بند المصروف:</label>
                  <input
                    type="text"
                    required
                    list="expense-category-options"
                    value={expenseForm.categoryName}
                    onChange={(e) => {
                      const categoryName = e.target.value;
                      const matchingCategory = expenseCategories.find((category) =>
                        (category.nameAr || category.name || '').trim().toLocaleLowerCase()
                          === categoryName.trim().toLocaleLowerCase()
                      );
                      setExpenseForm({
                        ...expenseForm,
                        categoryName,
                        categoryId: matchingCategory?.id || '',
                      });
                    }}
                    placeholder="اختر أو اكتب التصنيف"
                    className="w-full border rounded-xl px-3 py-2 text-sm bg-white outline-none"
                  />
                  <datalist id="expense-category-options">
                    {expenseCategories.map(c => (
                      <option key={c.id} value={c.nameAr || c.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">الجهة / المستفيد:</label>
                  <input
                    type="text"
                    required
                    value={expenseForm.beneficiary}
                    onChange={(e) => setExpenseForm({ ...expenseForm, beneficiary: e.target.value })}
                    placeholder="مثال: شركة الكهرباء، المورد..."
                    className="w-full border rounded-xl px-3 py-2 text-sm outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">المبلغ:</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={expenseForm.amount}
                    onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                    placeholder="0.00"
                    className="w-full border rounded-xl px-3 py-2 text-sm outline-none font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">طريقة الصرف:</label>
                  <select
                    value={expenseForm.paymentMethod}
                    onChange={(e) => setExpenseForm({ ...expenseForm, paymentMethod: e.target.value })}
                    className="w-full border rounded-xl px-3 py-2 text-sm bg-white outline-none"
                  >
                    <option value="CASH">نقداً من الخزينة</option>
                    <option value="BANK">تحويل بنكي / شيك</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {expenseForm.paymentMethod === 'CASH' ? 'الخزينة المحددة:' : 'الحساب البنكي:'}
                  </label>
                  {expenseForm.paymentMethod === 'CASH' ? (
                    <select
                      value={expenseForm.cashboxId}
                      onChange={(e) => setExpenseForm({ ...expenseForm, cashboxId: e.target.value })}
                      className="w-full border rounded-xl px-3 py-2 text-sm bg-white outline-none"
                    >
                      {cashboxes.map(cb => (
                        <option key={cb.id} value={cb.id}>{cb.name}</option>
                      ))}
                    </select>
                  ) : (
                    <select
                      value={expenseForm.bankId}
                      onChange={(e) => setExpenseForm({ ...expenseForm, bankId: e.target.value })}
                      className="w-full border rounded-xl px-3 py-2 text-sm bg-white outline-none"
                    >
                      {banks.map(b => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">بيان المصروف وتفاصيله:</label>
                <input
                  type="text"
                  value={expenseForm.description}
                  onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                  placeholder="سداد فاتورة، صيانة دورية للورشة..."
                  className="w-full border rounded-xl px-3 py-2 text-sm outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setIsExpenseModalOpen(false)}
                  className="px-4 py-2 border rounded-xl text-sm font-semibold hover:bg-slate-100"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-bold shadow-md"
                >
                  صرف وقيد بالسجلات
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Revenue Modal */}
      {isRevenueModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6 border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
              <ArrowUpRight className="w-5 h-5 text-emerald-600" />
              تسجيل سند إيراد متنوع جديد
            </h3>
            <form onSubmit={handleCreateRevenue} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">الجهة / المصدر:</label>
                <input
                  type="text"
                  required
                  value={revenueForm.source}
                  onChange={(e) => setRevenueForm({ ...revenueForm, source: e.target.value })}
                  placeholder="مثال: عمولة تسويق، بيع خردة / زيوت مستعملة..."
                  className="w-full border rounded-xl px-3 py-2 text-sm outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">المبلغ المستلم:</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={revenueForm.amount}
                  onChange={(e) => setRevenueForm({ ...revenueForm, amount: e.target.value })}
                  placeholder="0.00"
                  className="w-full border rounded-xl px-3 py-2 text-sm outline-none font-mono font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">طريقة القبض:</label>
                  <select
                    value={revenueForm.paymentMethod}
                    onChange={(e) => setRevenueForm({ ...revenueForm, paymentMethod: e.target.value })}
                    className="w-full border rounded-xl px-3 py-2 text-sm bg-white outline-none"
                  >
                    <option value="CASH">نقداً بالخزينة</option>
                    <option value="BANK">إيداع بحساب البنك</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">إيداع إلى:</label>
                  {revenueForm.paymentMethod === 'CASH' ? (
                    <select
                      value={revenueForm.cashboxId}
                      onChange={(e) => setRevenueForm({ ...revenueForm, cashboxId: e.target.value })}
                      className="w-full border rounded-xl px-3 py-2 text-sm bg-white outline-none"
                    >
                      {cashboxes.map(cb => (
                        <option key={cb.id} value={cb.id}>{cb.name}</option>
                      ))}
                    </select>
                  ) : (
                    <select
                      value={revenueForm.bankId}
                      onChange={(e) => setRevenueForm({ ...revenueForm, bankId: e.target.value })}
                      className="w-full border rounded-xl px-3 py-2 text-sm bg-white outline-none"
                    >
                      {banks.map(b => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">بيان الإيراد وتفاصيله:</label>
                <input
                  type="text"
                  value={revenueForm.description}
                  onChange={(e) => setRevenueForm({ ...revenueForm, description: e.target.value })}
                  placeholder="تفاصيل إضافية..."
                  className="w-full border rounded-xl px-3 py-2 text-sm outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setIsRevenueModalOpen(false)}
                  className="px-4 py-2 border rounded-xl text-sm font-semibold hover:bg-slate-100"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-md"
                >
                  حفظ وتوريد للخزينة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Voucher Modal */}
      {isVoucherModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6 border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
              <Receipt className="w-5 h-5 text-blue-600" />
              إنشاء سند مالي (قبض / صرف)
            </h3>
            <form onSubmit={handleCreateVoucher} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">نوع السند:</label>
                  <select
                    value={voucherForm.type}
                    onChange={(e) => setVoucherForm({ ...voucherForm, type: e.target.value })}
                    className="w-full border rounded-xl px-3 py-2 text-sm font-bold bg-white outline-none"
                  >
                    <option value="RECEIPT">سند قبض (توريد نقدي)</option>
                    <option value="PAYMENT">سند صرف (دفعة نقدية)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">الخزينة المعنية:</label>
                  <select
                    value={voucherForm.cashboxId}
                    onChange={(e) => setVoucherForm({ ...voucherForm, cashboxId: e.target.value })}
                    className="w-full border rounded-xl px-3 py-2 text-sm bg-white outline-none"
                  >
                    {cashboxes.map(cb => (
                      <option key={cb.id} value={cb.id}>{cb.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {voucherForm.type === 'RECEIPT' ? 'استلمنا من السيد / السادة:' : 'اصرفوا للسيد / السادة:'}
                </label>
                <input
                  type="text"
                  required
                  value={voucherForm.partyName}
                  onChange={(e) => setVoucherForm({ ...voucherForm, partyName: e.target.value })}
                  placeholder="اسم الشخص أو الشركة..."
                  className="w-full border rounded-xl px-3 py-2 text-sm outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">المبلغ الصافي:</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={voucherForm.amount}
                  onChange={(e) => setVoucherForm({ ...voucherForm, amount: e.target.value })}
                  placeholder="0.00"
                  className="w-full border rounded-xl px-3 py-2 text-sm outline-none font-mono font-black text-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">وذلك لقاء (البيان):</label>
                <input
                  type="text"
                  required
                  value={voucherForm.description}
                  onChange={(e) => setVoucherForm({ ...voucherForm, description: e.target.value })}
                  placeholder="دفعة من حساب، أمانات، صيانة..."
                  className="w-full border rounded-xl px-3 py-2 text-sm outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setIsVoucherModalOpen(false)}
                  className="px-4 py-2 border rounded-xl text-sm font-semibold hover:bg-slate-100"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className={`px-5 py-2 text-white rounded-xl text-sm font-bold shadow-md ${
                    voucherForm.type === 'RECEIPT' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  إصدار السند وتأكيد العملية
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Close Shift Modal */}
      {isCloseShiftModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
              <Clock className="w-5 h-5 text-amber-600" />
              إغلاق وردية الكاشير وتعديل العجز والفائض
            </h3>
            <div className="bg-slate-50 p-3 rounded-xl mb-4 text-xs space-y-1">
              <div>رقم الوردية: <span className="font-bold">{selectedShiftToClose?.shiftNumber}</span></div>
              <div>الرصيد الدفتري المتوقع بالدرج: <span className="font-mono font-bold text-blue-700">{selectedShiftToClose?.expectedCash?.toLocaleString()} ج.م</span></div>
            </div>

            <form onSubmit={handleCloseShift} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">المبلغ الفعلي الموجود بالدرج بعد العد:</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={closeShiftForm.actualCash}
                  onChange={(e) => setCloseShiftForm({ ...closeShiftForm, actualCash: e.target.value })}
                  placeholder="0.00"
                  className="w-full border rounded-xl px-3 py-2 text-sm outline-none font-mono font-black text-lg"
                />
              </div>

              {Number(closeShiftForm.actualCash) - (selectedShiftToClose?.expectedCash || 0) !== 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">سبب الفارق (العجز أو الزيادة):</label>
                  <input
                    type="text"
                    required
                    value={closeShiftForm.differenceReason}
                    onChange={(e) => setCloseShiftForm({ ...closeShiftForm, differenceReason: e.target.value })}
                    placeholder="مثال: فارق كسور هلالت، خطأ في رد المتبقي..."
                    className="w-full border rounded-xl px-3 py-2 text-sm outline-none"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setIsCloseShiftModalOpen(false)}
                  className="px-4 py-2 border rounded-xl text-sm font-semibold hover:bg-slate-100"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-sm font-bold shadow-md"
                >
                  تأكيد إغلاق الوردية
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Print Voucher Modal */}
      {selectedVoucherForPrint && (
        <PrintModal
          title={selectedVoucherForPrint.type === 'RECEIPT' ? 'سند قبض مالي' : 'سند صرف مالي'}
          isOpen={true}
          onClose={() => setSelectedVoucherForPrint(null)}
        >
          <CashVoucherPrint voucher={selectedVoucherForPrint} />
        </PrintModal>
      )}
    </div>
  );
};
