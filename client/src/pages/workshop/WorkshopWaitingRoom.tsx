import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Car, Clock, RefreshCw, Users } from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';

const waitingStatuses: Record<string, string> = {
  NEW: 'استقبال جديد',
  PENDING_INSPECTION: 'بانتظار الفحص',
  PENDING_APPROVAL: 'بانتظار موافقة العميل',
  APPROVED: 'معتمد',
  IN_PROGRESS: 'قيد التنفيذ',
  WAITING_PARTS: 'بانتظار قطع الغيار',
  COMPLETED: 'بانتظار التسليم',
  READY_FOR_DELIVERY: 'جاهز للتسليم',
};

const elapsedTime = (createdAt: string, now: number) => {
  const minutes = Math.max(0, Math.floor((now - new Date(createdAt).getTime()) / 60_000));
  if (minutes < 60) return `${minutes} دقيقة`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours} ساعة و${remainder} دقيقة` : `${hours} ساعة`;
};

export const WorkshopWaitingRoom: React.FC = () => {
  const [jobCards, setJobCards] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(Date.now());
  const { error } = useToast();

  const load = useCallback(async () => {
    try {
      const response = await api.getJobCards();
      const cards = Array.isArray(response.data) ? response.data : [];
      setJobCards(cards
        .filter((job: any) => Object.prototype.hasOwnProperty.call(waitingStatuses, job.status))
        .sort((left: any, right: any) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()));
    } catch (loadError: any) {
      error(loadError.message || 'تعذر تحميل قائمة انتظار الورشة');
    } finally {
      setLoading(false);
    }
  }, [error]);

  useEffect(() => {
    void load();
    const refresh = window.setInterval(() => {
      setNow(Date.now());
      void load();
    }, 60_000);
    return () => window.clearInterval(refresh);
  }, [load]);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-black text-slate-900"><Users className="h-6 w-6 text-brand-600" />شاشة انتظار عملاء الورشة</h1>
          <p className="mt-1 text-sm text-slate-500">أوامر الإصلاح المفتوحة مرتبة من الأقدم، مع وقت الانتظار والحالة الحالية.</p>
        </div>
        <button type="button" onClick={() => void load()} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700">
          <RefreshCw className="h-4 w-4" />تحديث القائمة
        </button>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-sm text-slate-500">العملاء المنتظرون</span>
          <strong className="mt-1 block text-2xl font-black text-slate-900">{loading ? '…' : jobCards.length}</strong>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-sm text-slate-500">أطول مدة انتظار</span>
          <strong className="mt-1 block text-2xl font-black text-amber-700">{jobCards.length ? elapsedTime(jobCards[0].createdAt, now) : '—'}</strong>
        </div>
      </div>

      {loading ? (
        <div role="status" className="rounded-2xl bg-white p-10 text-center text-slate-500">جارٍ تحميل القائمة…</div>
      ) : jobCards.length ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {jobCards.map((job) => (
            <Link key={job.id} to={`/workshop/job-cards/${job.id}`} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-300 hover:shadow">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="font-mono text-sm font-black text-brand-700">{job.orderNumber}</span>
                  <h2 className="mt-1 font-bold text-slate-900">{job.customer?.name || 'عميل'}</h2>
                  <p className="mt-1 flex items-center gap-1 text-sm text-slate-600"><Car className="h-4 w-4" />{job.vehicle?.make} {job.vehicle?.model} · {job.vehicle?.plateNumber}</p>
                </div>
                <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">{waitingStatuses[job.status]}</span>
              </div>
              <p className="mt-3 line-clamp-2 text-sm text-slate-600">{job.customerComplaint}</p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span className="flex items-center gap-1"><Clock className="h-4 w-4" />وقت الانتظار: {elapsedTime(job.createdAt, now)}</span>
                <span>الفني: {job.technician?.name || job.technicianName || 'غير محدد'}</span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">
          لا توجد أوامر إصلاح مفتوحة في قائمة الانتظار.
        </div>
      )}
    </div>
  );
};
