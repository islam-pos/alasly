import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Plus, Percent } from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';

const localDate = (date = new Date()) => {
  const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return adjusted.toISOString().slice(0, 10);
};

const movementLabels: Record<string, string> = {
  CAPITAL_IN: 'زيادة رأس المال',
  CAPITAL_WITHDRAWAL: 'مسحوبات من رأس المال',
  LOAN_FROM_PARTNER: 'قرض من الشريك للشركة',
  LOAN_TO_PARTNER: 'قرض من الشركة للشريك',
  LOAN_REPAYMENT_TO_PARTNER: 'سداد قرض للشريك',
  LOAN_REPAYMENT_FROM_PARTNER: 'تحصيل سداد من الشريك',
  PROFIT_PAYOUT: 'صرف نصيب أرباح',
};

const formatMoney = (value: number) => `${Number(value || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 })} ج.م`;

export const PartnersPanel: React.FC = () => {
  const { showToast } = useToast();
  const [partners, setPartners] = useState<any[]>([]);
  const [distributions, setDistributions] = useState<any[]>([]);
  const [options, setOptions] = useState<any>({ cashboxes: [], banks: [] });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [movementPartner, setMovementPartner] = useState<any>(null);
  const [payoutLine, setPayoutLine] = useState<any>(null);
  const [partnerForm, setPartnerForm] = useState({ id: '', name: '', sharePercent: '', notes: '', active: true });
  const [movementForm, setMovementForm] = useState({
    type: 'CAPITAL_IN',
    amount: '',
    paymentMethod: 'CASH',
    cashboxId: '',
    bankId: '',
    date: localDate(),
    description: '',
  });
  const [distributionForm, setDistributionForm] = useState({
    periodStart: localDate(new Date(new Date().getFullYear(), 0, 1)),
    periodEnd: localDate(),
    profitAmount: '',
    notes: '',
  });
  const [payoutForm, setPayoutForm] = useState({
    amount: '',
    paymentMethod: 'CASH',
    cashboxId: '',
    bankId: '',
    date: localDate(),
  });

  const loadData = useCallback(async () => {
    try {
      const response = await api.accounting.getPartners();
      setPartners(response.data.partners);
      setDistributions(response.data.distributions);
      setOptions(response.data.options);
    } catch (error: any) {
      showToast(error.response?.data?.error || error.message || 'تعذر تحميل حسابات الشركاء', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeShareTotal = partners
    .filter((partner) => partner.active)
    .reduce((total, partner) => total + Number(partner.sharePercent || 0), 0);

  const savePartner = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const data = {
        name: partnerForm.name,
        sharePercent: Number(partnerForm.sharePercent),
        notes: partnerForm.notes,
        active: partnerForm.active,
      };
      if (partnerForm.id) await api.accounting.updatePartner(partnerForm.id, data);
      else await api.accounting.createPartner(data);
      showToast('تم حفظ بيانات الشريك', 'success');
      setPartnerModalOpen(false);
      await loadData();
    } catch (error: any) {
      showToast(error.response?.data?.error || error.message || 'تعذر حفظ الشريك', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openNewPartner = () => {
    setPartnerForm({ id: '', name: '', sharePercent: '', notes: '', active: true });
    setPartnerModalOpen(true);
  };

  const openEditPartner = (partner: any) => {
    setPartnerForm({
      id: partner.id,
      name: partner.name,
      sharePercent: String(partner.sharePercent),
      notes: partner.notes || '',
      active: partner.active,
    });
    setPartnerModalOpen(true);
  };

  const openMovement = (partner: any) => {
    setMovementPartner(partner);
    setMovementForm({
      type: 'CAPITAL_IN',
      amount: '',
      paymentMethod: 'CASH',
      cashboxId: options.cashboxes[0]?.id || '',
      bankId: options.banks[0]?.id || '',
      date: localDate(),
      description: '',
    });
  };

  const saveMovement = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!movementPartner) return;
    setSaving(true);
    try {
      await api.accounting.createPartnerMovement(movementPartner.id, {
        ...movementForm,
        amount: Number(movementForm.amount),
      });
      showToast('تم ترحيل الحركة وتحديث الصندوق/البنك', 'success');
      setMovementPartner(null);
      await loadData();
    } catch (error: any) {
      showToast(error.response?.data?.error || error.message || 'تعذر تسجيل حركة الشريك', 'error');
    } finally {
      setSaving(false);
    }
  };

  const createDistribution = async (event: React.FormEvent) => {
    event.preventDefault();
    if (Math.abs(activeShareTotal - 100) > 0.01) {
      showToast('يجب أن يكون مجموع نسب الشركاء النشطين 100% قبل إعداد التوزيع', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.accounting.createPartnerDistribution({
        ...distributionForm,
        profitAmount: Number(distributionForm.profitAmount),
      });
      showToast('تم إنشاء مسودة التوزيع؛ لن تُرحّل محاسبيًا قبل الاعتماد', 'success');
      setDistributionForm((current) => ({ ...current, profitAmount: '', notes: '' }));
      await loadData();
    } catch (error: any) {
      showToast(error.response?.data?.error || error.message || 'تعذر إنشاء مسودة التوزيع', 'error');
    } finally {
      setSaving(false);
    }
  };

  const approveDistribution = async (distribution: any) => {
    if (!window.confirm(`اعتماد توزيع أرباح ${formatMoney(distribution.profitAmount)}؟ سيُرحّل قيد مستحقات الشركاء.`)) return;
    setSaving(true);
    try {
      await api.accounting.approvePartnerDistribution(distribution.id);
      showToast('تم اعتماد التوزيع وترحيل القيد', 'success');
      await loadData();
    } catch (error: any) {
      showToast(error.response?.data?.error || error.message || 'تعذر اعتماد التوزيع', 'error');
    } finally {
      setSaving(false);
    }
  };

  const cancelDistribution = async (distribution: any) => {
    if (!window.confirm('إلغاء مسودة توزيع الأرباح؟ لن يترتب عليها أثر محاسبي.')) return;
    setSaving(true);
    try {
      await api.accounting.cancelPartnerDistribution(distribution.id);
      showToast('تم إلغاء المسودة', 'success');
      await loadData();
    } catch (error: any) {
      showToast(error.response?.data?.error || error.message || 'تعذر إلغاء المسودة', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openPayout = (line: any) => {
    setPayoutLine(line);
    setPayoutForm({
      amount: String(Math.max(0, Number(line.amount) - Number(line.paidAmount))),
      paymentMethod: 'CASH',
      cashboxId: options.cashboxes[0]?.id || '',
      bankId: options.banks[0]?.id || '',
      date: localDate(),
    });
  };

  const payoutProfit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!payoutLine) return;
    setSaving(true);
    try {
      await api.accounting.payoutPartnerDistribution(payoutLine.id, {
        ...payoutForm,
        amount: Number(payoutForm.amount),
      });
      showToast('تم صرف نصيب الشريك وتحديث رصيده', 'success');
      setPayoutLine(null);
      await loadData();
    } catch (error: any) {
      showToast(error.response?.data?.error || error.message || 'تعذر صرف نصيب الشريك', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="rounded-2xl border bg-white p-8 text-center text-slate-500">جارٍ تحميل حسابات الشركاء...</div>;

  return (
    <div className="space-y-6 rounded-b-2xl border border-slate-200 border-t-0 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-slate-900">حسابات الشركاء</h2>
          <p className="mt-1 text-xs text-slate-500">كل حركة نقدية تُرحّل لصندوق أو بنك مع قيد محاسبي. توزيع الأرباح يحتاج اعتمادًا منفصلًا.</p>
        </div>
        <button type="button" onClick={openNewPartner} className="flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white">
          <Plus className="h-4 w-4" /> إضافة شريك
        </button>
      </div>

      <div className={`rounded-xl border p-3 text-sm ${Math.abs(activeShareTotal - 100) <= 0.01 ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
        مجموع نسب الشركاء النشطين: <b>{activeShareTotal.toLocaleString('ar-EG')}%</b>
        {Math.abs(activeShareTotal - 100) > 0.01 && ' — يلزم ضبطها إلى 100% قبل إنشاء توزيع أرباح.'}
      </div>

      {partners.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center text-slate-500">أضف الشركاء ونسب ملكيتهم لبدء إنشاء الحسابات.</div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {partners.map((partner) => (
            <section key={partner.id} className={`space-y-4 rounded-2xl border p-5 ${partner.active ? 'bg-white' : 'bg-slate-50 opacity-75'}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="flex items-center gap-2 text-lg font-black text-slate-900">
                    <Building2 className="h-5 w-5 text-blue-700" /> {partner.name}
                    {!partner.active && <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px]">غير نشط</span>}
                  </h3>
                  <p className="mt-1 flex items-center gap-1 text-sm font-bold text-blue-700"><Percent className="h-3.5 w-3.5" /> نسبة الملكية {Number(partner.sharePercent).toLocaleString('ar-EG')}%</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => openEditPartner(partner)} className="rounded-lg border px-3 py-1.5 text-xs font-bold text-slate-700">تعديل</button>
                  {partner.active && <button type="button" onClick={() => openMovement(partner)} className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white">تسجيل حركة</button>}
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl bg-slate-50 p-3"><span className="text-xs text-slate-500">رأس المال المتبقي</span><strong className="mt-1 block">{formatMoney(partner.capitalBalance)}</strong></div>
                <div className="rounded-xl bg-slate-50 p-3"><span className="text-xs text-slate-500">مستحق للشريك (قروض)</span><strong className="mt-1 block">{formatMoney(partner.loanPayableBalance)}</strong></div>
                <div className="rounded-xl bg-slate-50 p-3"><span className="text-xs text-slate-500">قروض مستحقة على الشريك</span><strong className="mt-1 block">{formatMoney(partner.loanReceivableBalance)}</strong></div>
                <div className="rounded-xl bg-emerald-50 p-3"><span className="text-xs text-emerald-700">أرباح معتمدة غير مصروفة</span><strong className="mt-1 block text-emerald-800">{formatMoney(partner.profitDue)}</strong></div>
              </div>
              <div className="space-y-2 border-t pt-3">
                <h4 className="text-xs font-bold text-slate-600">آخر الحركات</h4>
                {partner.movements.length === 0 ? <p className="text-xs text-slate-400">لا توجد حركات مسجلة بعد</p> : partner.movements.slice(0, 5).map((movement: any) => (
                  <div key={movement.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span>{new Date(movement.date).toLocaleDateString('ar-EG')} · {movementLabels[movement.type] || movement.type}</span>
                    <b className="font-mono">{formatMoney(movement.amount)}</b>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <section className="space-y-4 border-t pt-5">
        <div>
          <h3 className="font-black text-slate-900">توزيع الأرباح</h3>
          <p className="mt-1 text-xs text-slate-500">أدخل صافي الربح القابل للتوزيع بعد مراجعته محاسبيًا؛ يُنشئ النظام مسودة حسب نسب الملكية.</p>
        </div>
        <form onSubmit={createDistribution} className="grid gap-3 rounded-xl border bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-xs font-bold text-slate-600">من تاريخ<input required type="date" value={distributionForm.periodStart} onChange={(event) => setDistributionForm({ ...distributionForm, periodStart: event.target.value })} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal" /></label>
          <label className="text-xs font-bold text-slate-600">إلى تاريخ<input required type="date" value={distributionForm.periodEnd} onChange={(event) => setDistributionForm({ ...distributionForm, periodEnd: event.target.value })} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal" /></label>
          <label className="text-xs font-bold text-slate-600">الربح القابل للتوزيع<input required type="number" min="0.01" step="0.01" value={distributionForm.profitAmount} onChange={(event) => setDistributionForm({ ...distributionForm, profitAmount: event.target.value })} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal" /></label>
          <label className="text-xs font-bold text-slate-600">ملاحظات<input value={distributionForm.notes} onChange={(event) => setDistributionForm({ ...distributionForm, notes: event.target.value })} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal" /></label>
          <button type="submit" disabled={saving || Math.abs(activeShareTotal - 100) > 0.01 || partners.filter((partner) => partner.active).length === 0} className="self-end rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">إنشاء مسودة</button>
        </form>

        <div className="space-y-3">
          {distributions.length === 0 ? <p className="rounded-xl border p-5 text-center text-sm text-slate-400">لا توجد توزيعات أرباح محفوظة</p> : distributions.map((distribution) => (
            <div key={distribution.id} className="space-y-3 rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <strong>{new Date(distribution.periodStart).toLocaleDateString('ar-EG')} — {new Date(distribution.periodEnd).toLocaleDateString('ar-EG')}</strong>
                  <span className="mr-3 text-sm text-slate-500">إجمالي {formatMoney(distribution.profitAmount)}</span>
                  <span className={`mr-2 rounded-full px-2 py-1 text-xs font-bold ${distribution.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : distribution.status === 'DRAFT' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
                    {distribution.status === 'APPROVED' ? 'معتمد' : distribution.status === 'DRAFT' ? 'مسودة' : 'ملغي'}
                  </span>
                </div>
                {distribution.status === 'DRAFT' && (
                  <div className="flex gap-2">
                    <button type="button" disabled={saving} onClick={() => void approveDistribution(distribution)} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">اعتماد وترحيل</button>
                    <button type="button" disabled={saving} onClick={() => void cancelDistribution(distribution)} className="rounded-lg border px-3 py-1.5 text-xs font-bold text-slate-600 disabled:opacity-50">إلغاء المسودة</button>
                  </div>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {distribution.lines.map((line: any) => {
                  const remaining = Math.max(0, Number(line.amount) - Number(line.paidAmount));
                  return (
                    <div key={line.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm">
                      <div>
                        <b>{line.partner.name}</b>
                        <span className="block text-xs text-slate-500">{line.sharePercent}% · مستحق {formatMoney(line.amount)} · مصروف {formatMoney(line.paidAmount)}</span>
                      </div>
                      {distribution.status === 'APPROVED' && remaining > 0 && (
                        <button type="button" onClick={() => openPayout(line)} className="shrink-0 rounded-lg bg-blue-700 px-2.5 py-1.5 text-xs font-bold text-white">صرف المتبقي</button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {partnerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={savePartner} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-black">{partnerForm.id ? 'تعديل شريك' : 'إضافة شريك'}</h3>
            <label className="block text-xs font-bold text-slate-600">اسم الشريك<input required maxLength={120} value={partnerForm.name} onChange={(event) => setPartnerForm({ ...partnerForm, name: event.target.value })} className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal" /></label>
            <label className="block text-xs font-bold text-slate-600">نسبة الملكية %<input required type="number" min="0" max="100" step="0.01" value={partnerForm.sharePercent} onChange={(event) => setPartnerForm({ ...partnerForm, sharePercent: event.target.value })} className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal" /></label>
            <label className="block text-xs font-bold text-slate-600">ملاحظات<input value={partnerForm.notes} onChange={(event) => setPartnerForm({ ...partnerForm, notes: event.target.value })} className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal" /></label>
            <label className="flex items-center gap-2 text-sm font-bold text-slate-700"><input type="checkbox" checked={partnerForm.active} onChange={(event) => setPartnerForm({ ...partnerForm, active: event.target.checked })} /> شريك نشط</label>
            <div className="flex justify-end gap-2 border-t pt-4">
              <button type="button" onClick={() => setPartnerModalOpen(false)} className="rounded-xl border px-4 py-2 text-sm font-bold">إلغاء</button>
              <button type="submit" disabled={saving} className="rounded-xl bg-blue-700 px-5 py-2 text-sm font-bold text-white disabled:opacity-50">حفظ</button>
            </div>
          </form>
        </div>
      )}

      {movementPartner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={saveMovement} className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-black">تسجيل حركة: {movementPartner.name}</h3>
            <label className="block text-xs font-bold text-slate-600">نوع الحركة
              <select value={movementForm.type} onChange={(event) => setMovementForm({ ...movementForm, type: event.target.value })} className="mt-1 w-full rounded-xl border bg-white px-3 py-2.5 text-sm font-normal">
                <option value="CAPITAL_IN">إيداع / زيادة رأس المال</option>
                <option value="CAPITAL_WITHDRAWAL">مسحوبات من رأس المال</option>
                <option value="LOAN_FROM_PARTNER">قرض من الشريك للشركة</option>
                <option value="LOAN_TO_PARTNER">قرض من الشركة للشريك</option>
                <option value="LOAN_REPAYMENT_TO_PARTNER">سداد قرض للشريك</option>
                <option value="LOAN_REPAYMENT_FROM_PARTNER">تحصيل سداد من الشريك</option>
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-600">المبلغ<input required type="number" min="0.01" step="0.01" value={movementForm.amount} onChange={(event) => setMovementForm({ ...movementForm, amount: event.target.value })} className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal" /></label>
              <label className="text-xs font-bold text-slate-600">التاريخ<input required type="date" max={localDate()} value={movementForm.date} onChange={(event) => setMovementForm({ ...movementForm, date: event.target.value })} className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal" /></label>
            </div>
            <label className="block text-xs font-bold text-slate-600">طريقة الحركة
              <select value={movementForm.paymentMethod} onChange={(event) => setMovementForm({ ...movementForm, paymentMethod: event.target.value, cashboxId: options.cashboxes[0]?.id || '', bankId: options.banks[0]?.id || '' })} className="mt-1 w-full rounded-xl border bg-white px-3 py-2.5 text-sm font-normal">
                <option value="CASH">نقدًا من/إلى الصندوق</option>
                <option value="BANK">تحويل من/إلى البنك</option>
              </select>
            </label>
            {movementForm.paymentMethod === 'CASH' ? (
              <label className="block text-xs font-bold text-slate-600">الصندوق
                <select required value={movementForm.cashboxId} onChange={(event) => setMovementForm({ ...movementForm, cashboxId: event.target.value })} className="mt-1 w-full rounded-xl border bg-white px-3 py-2.5 text-sm font-normal">
                  <option value="">اختر الصندوق</option>{options.cashboxes.map((cashbox: any) => <option key={cashbox.id} value={cashbox.id}>{cashbox.name}</option>)}
                </select>
              </label>
            ) : (
              <label className="block text-xs font-bold text-slate-600">الحساب البنكي
                <select required value={movementForm.bankId} onChange={(event) => setMovementForm({ ...movementForm, bankId: event.target.value })} className="mt-1 w-full rounded-xl border bg-white px-3 py-2.5 text-sm font-normal">
                  <option value="">اختر البنك</option>{options.banks.map((bank: any) => <option key={bank.id} value={bank.id}>{bank.bankName}</option>)}
                </select>
              </label>
            )}
            <label className="block text-xs font-bold text-slate-600">الوصف<input value={movementForm.description} onChange={(event) => setMovementForm({ ...movementForm, description: event.target.value })} className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal" /></label>
            <div className="flex justify-end gap-2 border-t pt-4">
              <button type="button" onClick={() => setMovementPartner(null)} className="rounded-xl border px-4 py-2 text-sm font-bold">إلغاء</button>
              <button type="submit" disabled={saving || (movementForm.paymentMethod === 'CASH' ? !options.cashboxes.length : !options.banks.length)} className="rounded-xl bg-blue-700 px-5 py-2 text-sm font-bold text-white disabled:opacity-50">حفظ وترحيل</button>
            </div>
          </form>
        </div>
      )}

      {payoutLine && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={payoutProfit} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-black">صرف نصيب {payoutLine.partner.name}</h3>
            <p className="text-sm text-slate-600">المتبقي: {formatMoney(Number(payoutLine.amount) - Number(payoutLine.paidAmount))}</p>
            <label className="block text-xs font-bold text-slate-600">المبلغ<input required type="number" min="0.01" step="0.01" max={Number(payoutLine.amount) - Number(payoutLine.paidAmount)} value={payoutForm.amount} onChange={(event) => setPayoutForm({ ...payoutForm, amount: event.target.value })} className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal" /></label>
            <label className="block text-xs font-bold text-slate-600">طريقة الصرف
              <select value={payoutForm.paymentMethod} onChange={(event) => setPayoutForm({ ...payoutForm, paymentMethod: event.target.value, cashboxId: options.cashboxes[0]?.id || '', bankId: options.banks[0]?.id || '' })} className="mt-1 w-full rounded-xl border bg-white px-3 py-2.5 text-sm font-normal">
                <option value="CASH">نقدًا</option><option value="BANK">تحويل بنكي</option>
              </select>
            </label>
            {payoutForm.paymentMethod === 'CASH' ? (
              <label className="block text-xs font-bold text-slate-600">الصندوق<select required value={payoutForm.cashboxId} onChange={(event) => setPayoutForm({ ...payoutForm, cashboxId: event.target.value })} className="mt-1 w-full rounded-xl border bg-white px-3 py-2.5 text-sm"><option value="">اختر الصندوق</option>{options.cashboxes.map((cashbox: any) => <option key={cashbox.id} value={cashbox.id}>{cashbox.name}</option>)}</select></label>
            ) : (
              <label className="block text-xs font-bold text-slate-600">الحساب البنكي<select required value={payoutForm.bankId} onChange={(event) => setPayoutForm({ ...payoutForm, bankId: event.target.value })} className="mt-1 w-full rounded-xl border bg-white px-3 py-2.5 text-sm"><option value="">اختر البنك</option>{options.banks.map((bank: any) => <option key={bank.id} value={bank.id}>{bank.bankName}</option>)}</select></label>
            )}
            <div className="flex justify-end gap-2 border-t pt-4">
              <button type="button" onClick={() => setPayoutLine(null)} className="rounded-xl border px-4 py-2 text-sm font-bold">إلغاء</button>
              <button type="submit" disabled={saving} className="rounded-xl bg-emerald-700 px-5 py-2 text-sm font-bold text-white disabled:opacity-50">صرف المبلغ</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
