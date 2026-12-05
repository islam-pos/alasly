import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CalendarDays, Car, ReceiptText, Wrench } from 'lucide-react';
import { api } from '../services/api';

export const CustomerPortal: React.FC = () => {
  const { token } = useParams();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, { rating: string; comment: string }>>({});
  const [feedbackError, setFeedbackError] = useState('');
  const [feedbackSuccess, setFeedbackSuccess] = useState('');
  const [submittingFeedbackId, setSubmittingFeedbackId] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    api.getPublicCustomerPortal(token).then((result) => setData(result.data)).catch((e) => setError(e.response?.data?.error || e.message));
  }, [token]);

  const submitRepairFeedback = async (repairOrderId: string) => {
    const draft = feedbackDrafts[repairOrderId] || { rating: '', comment: '' };
    const rating = Number(draft.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      setFeedbackError('اختر تقييمًا من نجمة إلى خمس نجوم.');
      return;
    }
    setFeedbackError('');
    setFeedbackSuccess('');
    setSubmittingFeedbackId(repairOrderId);
    try {
      const response = await api.submitRepairFeedback(token!, repairOrderId, {
        rating,
        comment: draft.comment,
      });
      const savedFeedback = response.data ?? response;
      setData((current: any) => ({
        ...current,
        repairOrders: current.repairOrders.map((order: any) =>
          order.id === repairOrderId ? { ...order, customerFeedback: savedFeedback } : order,
        ),
      }));
      setFeedbackSuccess('شكرًا لك، تم تسجيل تقييمك.');
    } catch (feedbackSubmissionError: any) {
      setFeedbackError(feedbackSubmissionError.response?.data?.error || feedbackSubmissionError.message || 'تعذر تسجيل التقييم.');
    } finally {
      setSubmittingFeedbackId(null);
    }
  };

  if (error) return <div dir="rtl" className="min-h-screen flex items-center justify-center bg-slate-100 p-6"><div className="rounded-2xl bg-white p-8 text-center text-rose-700 shadow">{error}</div></div>;
  if (!data) return <div dir="rtl" className="min-h-screen flex items-center justify-center bg-slate-100">جارٍ تحميل بوابة العميل...</div>;

  return (
    <div dir="rtl" className="min-h-screen bg-slate-100 p-4 md:p-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <header className="rounded-3xl bg-slate-900 p-6 text-white"><h1 className="text-2xl font-black">بوابة العميل — {data.customer.name}</h1><p className="mt-1 text-sm text-slate-300">سياراتك، الصيانة، المواعيد والفواتير</p></header>
        <div className="grid gap-4 md:grid-cols-2">
          <section className="rounded-2xl bg-white p-5"><h2 className="mb-3 flex items-center gap-2 font-black"><Car className="h-5 w-5 text-brand-600" />السيارات</h2>{data.vehicles.map((v: any) => <div key={v.id} className="border-b py-3 text-sm"><b>{v.plateNumber}</b> — {v.make} {v.model}<div className="text-xs text-slate-500">العداد: {v.currentOdometer?.toLocaleString()} كم</div></div>)}</section>
          <section className="rounded-2xl bg-white p-5"><h2 className="mb-3 flex items-center gap-2 font-black"><CalendarDays className="h-5 w-5 text-amber-600" />المواعيد</h2>{data.appointments.map((a: any) => <div key={a.id} className="border-b py-3 text-sm"><b>{a.serviceName}</b><div className="text-xs text-slate-500">{new Date(a.startsAt).toLocaleString('ar-EG')} | {a.status}</div></div>)}</section>
        </div>
        <section className="rounded-2xl bg-white p-5">
          <h2 className="mb-3 flex items-center gap-2 font-black"><Wrench className="h-5 w-5 text-blue-600" />أوامر الإصلاح</h2>
          {data.repairOrders.map((r: any) => (
            <div key={r.id} className="border-b py-3 text-sm">
              <b>{r.orderNumber}</b> — {r.vehicle?.plateNumber}
              <div className="text-xs text-slate-500">{r.status} | الإجمالي: {r.grandTotal?.toLocaleString()} ج.م</div>
              {r.customerFeedback ? (
                <div className="mt-2 text-xs text-emerald-700">
                  تقييمك: {'★'.repeat(r.customerFeedback.rating)}{'☆'.repeat(5 - r.customerFeedback.rating)}
                  {r.customerFeedback.comment ? ` — ${r.customerFeedback.comment}` : ''}
                </div>
              ) : r.status === 'CLOSED' && r.deliveredAt ? (
                <div className="mt-3 max-w-xl space-y-2 rounded-xl bg-slate-50 p-3">
                  <label className="block text-xs font-bold text-slate-700">
                    قيّم تجربة الصيانة
                    <select
                      value={feedbackDrafts[r.id]?.rating || ''}
                      onChange={(event) => setFeedbackDrafts((current) => ({
                        ...current,
                        [r.id]: { rating: event.target.value, comment: current[r.id]?.comment || '' },
                      }))}
                      className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2"
                    >
                      <option value="">اختر عدد النجوم</option>
                      {[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} من 5</option>)}
                    </select>
                  </label>
                  <textarea
                    maxLength={500}
                    value={feedbackDrafts[r.id]?.comment || ''}
                    onChange={(event) => setFeedbackDrafts((current) => ({
                      ...current,
                      [r.id]: { rating: current[r.id]?.rating || '', comment: event.target.value },
                    }))}
                    placeholder="ملاحظتك (اختيارية)"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={submittingFeedbackId === r.id}
                    onClick={() => void submitRepairFeedback(r.id)}
                    className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {submittingFeedbackId === r.id ? 'جارٍ الإرسال...' : 'إرسال التقييم'}
                  </button>
                </div>
              ) : null}
            </div>
          ))}
          {feedbackError && <p role="alert" className="mt-3 text-xs font-semibold text-rose-700">{feedbackError}</p>}
          {feedbackSuccess && <p role="status" className="mt-3 text-xs font-semibold text-emerald-700">{feedbackSuccess}</p>}
        </section>
        <section className="rounded-2xl bg-white p-5"><h2 className="mb-3 flex items-center gap-2 font-black"><ReceiptText className="h-5 w-5 text-emerald-600" />الفواتير</h2>{data.invoices.map((i: any) => <div key={i.id} className="border-b py-3 text-sm"><b>{i.invoiceNumber}</b><div className="text-xs text-slate-500">{i.status} | الإجمالي: {i.grandTotal?.toLocaleString()} ج.م | المتبقي: {i.remainingAmount?.toLocaleString()} ج.م</div></div>)}</section>
      </div>
    </div>
  );
};
