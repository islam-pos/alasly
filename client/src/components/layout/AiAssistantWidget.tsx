import React, { FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Bot, ChevronDown, Send, Sparkles, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';
import type {
  AssistantInventorySearchResponse,
  AssistantRepairCustomer,
  AssistantRepairVehicle,
} from '../../services/api';
import { isRepairOrderCreationRequest } from './assistantActions';
import { getInventoryLookup } from './assistantInventorySearch';

type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  sources?: { title: string; url: string }[];
  localOnly?: boolean;
  link?: { to: string; label: string };
};

type RepairOrderDraft = {
  customer: AssistantRepairCustomer | null;
  vehicle: AssistantRepairVehicle | null;
  complaint: string;
  odometer: string;
  fuelLevel: string;
  technicianName: string;
  serviceAdvisorName: string;
  intakeNotes: string;
};

const createEmptyRepairDraft = (): RepairOrderDraft => ({
  customer: null,
  vehicle: null,
  complaint: '',
  odometer: '',
  fuelLevel: 'غير مسجل',
  technicianName: '',
  serviceAdvisorName: '',
  intakeNotes: '',
});

const quickPrompts = [
  'إزايك؟',
  'أين قطعة فلتر الزيت؟',
  'افتح أمر إصلاح جديد',
  'كيف أفتح أمر إصلاح؟',
  'كيف أسجل بيعًا مقسّم الدفع؟',
  'أين أجد التقارير؟',
];

export const AiAssistantWidget: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [mode, setMode] = useState<'local' | 'ai' | 'inventory'>('local');
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'assistant', content: 'أهلًا، أنا مساعد Alasly. اسألني عن أي موضوع أو عن خطوات العمل في النظام. أستطيع البحث على الويب وإرفاق المصادر عند تفعيل الخدمة، كما يمكنك البحث عن القطع داخل مخزونك.' },
  ]);
  const [repairFlowOpen, setRepairFlowOpen] = useState(false);
  const [repairReviewOpen, setRepairReviewOpen] = useState(false);
  const [repairDraft, setRepairDraft] = useState<RepairOrderDraft>(createEmptyRepairDraft);
  const [repairCustomerQuery, setRepairCustomerQuery] = useState('');
  const [repairVehicleQuery, setRepairVehicleQuery] = useState('');
  const [repairCustomerResults, setRepairCustomerResults] = useState<AssistantRepairCustomer[]>([]);
  const [repairVehicleResults, setRepairVehicleResults] = useState<AssistantRepairVehicle[]>([]);
  const [repairSearchingCustomers, setRepairSearchingCustomers] = useState(false);
  const [repairSearchingVehicles, setRepairSearchingVehicles] = useState(false);
  const [repairSubmitting, setRepairSubmitting] = useState(false);
  const [repairFlowError, setRepairFlowError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const formatInventoryResults = (result: AssistantInventorySearchResponse) => {
    if (result.items.length === 0) {
      return `لم أجد صنفًا مطابقًا لـ «${result.query}». جرّب الاسم أو رقم القطعة أو الباركود.`;
    }

    const items = result.items.slice(0, 6).map((item) => {
      const location = item.defaultLocation || 'موقع التخزين غير مسجل';
      const balances = item.warehouses.length
        ? item.warehouses.map((warehouse) =>
          `- ${warehouse.name}: ${warehouse.availableQuantity} متاح من ${warehouse.quantity}`).join('\n')
        : 'لا يوجد رصيد مسجل في مخازن فرعك.';
      return `${item.nameAr} (${item.sku}${item.partNumber ? ` · ${item.partNumber}` : ''})\nالمتاح: ${item.availableQuantity} ${item.unit.symbol || item.unit.name} · الموقع: ${location}\n${balances}`;
    });

    return `نتائج البحث عن «${result.query}»:\n\n${items.join('\n\n')}`;
  };

  const searchRepairCustomers = async (event: FormEvent) => {
    event.preventDefault();
    setRepairFlowError('');
    setRepairSearchingCustomers(true);
    try {
      const result = await api.assistantSearchRepairCustomers(repairCustomerQuery.trim());
      setRepairCustomerResults(result.customers);
      if (result.customers.length === 0) setRepairFlowError('لم أجد عميلًا مطابقًا. تأكد من الاسم أو الهاتف.');
    } catch (requestError: any) {
      setRepairFlowError(requestError.message || 'تعذر البحث عن العميل.');
    } finally {
      setRepairSearchingCustomers(false);
    }
  };

  const searchRepairVehicles = async (event: FormEvent) => {
    event.preventDefault();
    if (!repairDraft.customer) return;
    setRepairFlowError('');
    setRepairSearchingVehicles(true);
    try {
      const result = await api.assistantSearchRepairVehicles(repairDraft.customer.id, repairVehicleQuery.trim());
      setRepairVehicleResults(result.vehicles);
      if (result.vehicles.length === 0) setRepairFlowError('لم أجد سيارة مسجلة لهذا العميل. تحقق من اللوحة أو الموديل.');
    } catch (requestError: any) {
      setRepairFlowError(requestError.message || 'تعذر البحث عن السيارة.');
    } finally {
      setRepairSearchingVehicles(false);
    }
  };

  const reviewRepairOrder = () => {
    setRepairFlowError('');
    if (!repairDraft.customer || !repairDraft.vehicle || !repairDraft.complaint.trim()) {
      setRepairFlowError('اختر العميل والسيارة واكتب شكوى العميل أولًا.');
      return;
    }
    const odometer = Number(repairDraft.odometer);
    if (!Number.isSafeInteger(odometer) || odometer < repairDraft.vehicle.currentOdometer) {
      setRepairFlowError(`قراءة العداد يجب أن تكون رقمًا صحيحًا لا يقل عن ${repairDraft.vehicle.currentOdometer}.`);
      return;
    }
    setRepairReviewOpen(true);
  };

  const confirmRepairOrder = async () => {
    if (!repairDraft.customer || !repairDraft.vehicle || !repairReviewOpen) return;
    setRepairSubmitting(true);
    setRepairFlowError('');
    try {
      const response = await api.createJobCard({
        customerId: repairDraft.customer.id,
        vehicleId: repairDraft.vehicle.id,
        currentOdometer: Number(repairDraft.odometer),
        fuelLevel: repairDraft.fuelLevel,
        technicianName: repairDraft.technicianName.trim() || null,
        serviceAdvisorName: repairDraft.serviceAdvisorName.trim() || null,
        customerComplaint: repairDraft.complaint.trim(),
        intakeNotes: repairDraft.intakeNotes.trim() || null,
      });
      const order = response.data?.id ? response.data : response;
      setRepairFlowOpen(false);
      setRepairReviewOpen(false);
      setMessages((current) => [...current, {
        role: 'assistant' as const,
        content: `تم إنشاء أمر الإصلاح ${order.orderNumber} بنجاح.`,
        localOnly: true,
        link: { to: `/workshop/job-cards/${order.id}`, label: 'فتح أمر الإصلاح' },
      }].slice(-13));
    } catch (requestError: any) {
      setRepairFlowError(requestError.message || 'تعذر إنشاء أمر الإصلاح. لم يتم تأكيد نجاح الحفظ.');
    } finally {
      setRepairSubmitting(false);
    }
  };

  const cancelRepairOrder = () => {
    setRepairFlowOpen(false);
    setRepairReviewOpen(false);
    setRepairDraft(createEmptyRepairDraft());
    setRepairCustomerQuery('');
    setRepairVehicleQuery('');
    setRepairCustomerResults([]);
    setRepairVehicleResults([]);
    setRepairFlowError('');
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, open, sending]);

  const sendMessage = async (event?: FormEvent) => {
    event?.preventDefault();
    const content = draft.trim();
    if (!content || sending) return;

    const repairOrderAction = isRepairOrderCreationRequest(content);
    const inventoryLookup = getInventoryLookup(content);
    const nextMessages = [
      ...messages,
      { role: 'user' as const, content, ...(inventoryLookup.isLookup || repairOrderAction ? { localOnly: true } : {}) },
    ].slice(-12);
    setMessages(nextMessages);
    setDraft('');
    setSending(true);
    try {
      if (repairOrderAction) {
        setMode('local');
        setRepairDraft(createEmptyRepairDraft());
        setRepairCustomerQuery('');
        setRepairVehicleQuery('');
        setRepairCustomerResults([]);
        setRepairVehicleResults([]);
        setRepairReviewOpen(false);
        setRepairFlowError('');
        setRepairFlowOpen(true);
        setMessages((current) => [...current, {
          role: 'assistant' as const,
          content: 'هساعدك تفتح أمر الإصلاح. ابحث عن العميل والسيارة، أكمل البيانات، ثم راجع الملخص واضغط «تأكيد إنشاء أمر الإصلاح» للحفظ.',
          localOnly: true,
        }].slice(-13));
        return;
      }

      if (inventoryLookup.isLookup) {
        const reply = inventoryLookup.query
          ? formatInventoryResults(await api.assistantInventorySearch(inventoryLookup.query))
          : 'اكتب اسم القطعة أو رقمها أو الباركود، وسأبحث عن كميتها وموقعها في مخازن فرعك.';
        setMode(inventoryLookup.query ? 'inventory' : 'local');
        setMessages((current) => [...current, { role: 'assistant' as const, content: reply, localOnly: true }].slice(-13));
        return;
      }

      const response = await api.assistantChat(
        nextMessages.filter((message) => !message.localOnly).map(({ role, content: messageContent }) => ({
          role,
          content: messageContent,
        })),
      );
      const result = response.data || response;
      setMode(result.mode === 'ai' ? 'ai' : 'local');
      setMessages((current) => [...current, {
        role: 'assistant' as const,
        content: result.reply || 'لم أتمكن من إعداد إجابة الآن. حاول صياغة السؤال بطريقة أخرى.',
        ...(Array.isArray(result.sources) ? { sources: result.sources } : {}),
      }].slice(-13));
    } catch (requestError: any) {
      setMessages((current) => [...current, {
        role: 'assistant' as const,
        content: requestError.message || 'تعذر الوصول للمساعد. تحقق من اتصال الخادم وحاول مجددًا.',
      }].slice(-13));
    } finally {
      setSending(false);
    }
  };

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  };

  return (
    <div className="fixed bottom-4 left-4 z-40 flex flex-col items-start gap-3" dir="rtl">
      {open && (
        <section
          className="flex h-[min(34rem,calc(100dvh-6rem))] w-[min(23rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/20"
          aria-label="مساعد Alasly الذكي"
        >
          <header className="flex items-center justify-between gap-3 bg-gradient-to-l from-slate-950 via-brand-950 to-brand-700 px-4 py-3.5 text-white">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/10">
                <Bot className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-black">مساعد Alasly</h2>
                <p className="mt-0.5 text-[10px] text-blue-100">
                  {mode === 'ai' ? 'إجابة من Gemini' : mode === 'inventory' ? 'بحث مباشر في المخزون' : 'إرشاد داخل النظام'}
                </p>
              </div>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-2 text-blue-100 transition hover:bg-white/10 hover:text-white" aria-label="إغلاق المساعد">
              <ChevronDown className="h-5 w-5" />
            </button>
          </header>

          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-slate-50 px-3 py-4">
            <div className="mx-auto max-w-[19rem] rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-center text-[10px] leading-5 text-amber-900">
              الأسئلة العادية تُرسل إلى مزوّد الذكاء الاصطناعي المُعدّ (Gemini عند ضبط مفتاحه)، وقد يُفعّل مسؤول النظام بحث Google الذي قد تترتب عليه رسوم. بحث المخزون يبقى داخل النظام ولا يُرسل إلى المزوّد. إنشاء أمر الإصلاح يتطلب مراجعتك وتأكيدك. لا ترسل كلمات مرور أو بيانات دفع.
            </div>
            {messages.map((message, index) => (
              <div key={`${index}-${message.role}`} className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-xs leading-6 shadow-sm ${
                message.role === 'user'
                  ? 'mr-auto rounded-br-md bg-brand-700 text-white'
                  : 'ml-auto rounded-bl-md border border-slate-200 bg-white text-slate-800'
              }`}>
                {message.content}
                {message.sources && message.sources.length > 0 && (
                  <div className="mt-2 border-t border-slate-100 pt-2">
                    <p className="mb-1 font-bold text-slate-600">المصادر</p>
                    <ul className="space-y-1">
                      {message.sources.map((source) => (
                        <li key={source.url}>
                          <a
                            href={source.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="break-all text-brand-700 underline"
                          >
                            {source.title}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {message.link && (
                  <Link to={message.link.to} className="mt-1 block font-black text-brand-700 underline">
                    {message.link.label}
                  </Link>
                )}
              </div>
            ))}
            {repairFlowOpen && (
              <section className="ml-auto w-full max-w-[20rem] rounded-2xl border border-brand-200 bg-white p-3 shadow-sm">
                <h3 className="text-sm font-black text-slate-900">إنشاء أمر إصلاح</h3>
                <p className="mt-1 text-[10px] leading-5 text-slate-500">لن يُحفظ أي شيء قبل مراجعتك والضغط على زر التأكيد النهائي.</p>

                {!repairReviewOpen ? (
                  <div className="mt-3 space-y-3">
                    <form onSubmit={(event) => void searchRepairCustomers(event)} className="space-y-1.5">
                      <label htmlFor="assistant-repair-customer" className="text-xs font-bold text-slate-700">ابحث عن العميل بالاسم أو الهاتف</label>
                      <div className="flex gap-2">
                        <input
                          id="assistant-repair-customer"
                          value={repairCustomerQuery}
                          onChange={(event) => setRepairCustomerQuery(event.target.value)}
                          minLength={2}
                          maxLength={100}
                          className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 py-2 text-xs"
                          placeholder="اسم العميل أو الهاتف"
                        />
                        <button type="submit" disabled={repairSearchingCustomers || repairCustomerQuery.trim().length < 2} className="rounded-lg bg-brand-700 px-3 text-xs font-bold text-white disabled:opacity-50">
                          {repairSearchingCustomers ? 'بحث…' : 'بحث'}
                        </button>
                      </div>
                    </form>

                    {repairCustomerResults.map((customer) => (
                      <button
                        key={customer.id}
                        type="button"
                        onClick={() => {
                          setRepairDraft((current) => ({ ...current, customer, vehicle: null, odometer: '' }));
                          setRepairVehicleQuery('');
                          setRepairVehicleResults([]);
                          setRepairCustomerResults([]);
                          setRepairFlowError('');
                        }}
                        className="block w-full rounded-lg border border-slate-200 px-2 py-2 text-right text-xs hover:border-brand-400 hover:bg-brand-50"
                      >
                        {customer.name} · {customer.phone}
                      </button>
                    ))}
                    {repairDraft.customer && (
                      <p className="rounded-lg bg-emerald-50 px-2 py-2 text-xs text-emerald-800">
                        العميل: {repairDraft.customer.name} · {repairDraft.customer.phone}
                      </p>
                    )}

                    <form onSubmit={(event) => void searchRepairVehicles(event)} className="space-y-1.5">
                      <label htmlFor="assistant-repair-vehicle" className="text-xs font-bold text-slate-700">ابحث عن سيارة العميل</label>
                      <div className="flex gap-2">
                        <input
                          id="assistant-repair-vehicle"
                          value={repairVehicleQuery}
                          onChange={(event) => setRepairVehicleQuery(event.target.value)}
                          minLength={2}
                          maxLength={100}
                          disabled={!repairDraft.customer}
                          className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 py-2 text-xs disabled:bg-slate-100"
                          placeholder="رقم اللوحة أو الماركة أو الموديل"
                        />
                        <button type="submit" disabled={!repairDraft.customer || repairSearchingVehicles || repairVehicleQuery.trim().length < 2} className="rounded-lg bg-brand-700 px-3 text-xs font-bold text-white disabled:opacity-50">
                          {repairSearchingVehicles ? 'بحث…' : 'بحث'}
                        </button>
                      </div>
                    </form>

                    {repairVehicleResults.map((vehicle) => (
                      <button
                        key={vehicle.id}
                        type="button"
                        onClick={() => {
                          setRepairDraft((current) => ({
                            ...current,
                            vehicle,
                            odometer: String(vehicle.currentOdometer),
                          }));
                          setRepairVehicleResults([]);
                          setRepairFlowError('');
                        }}
                        className="block w-full rounded-lg border border-slate-200 px-2 py-2 text-right text-xs hover:border-brand-400 hover:bg-brand-50"
                      >
                        {vehicle.plateNumber} · {vehicle.make} {vehicle.model} ({vehicle.year})
                      </button>
                    ))}
                    {repairDraft.vehicle && (
                      <p className="rounded-lg bg-emerald-50 px-2 py-2 text-xs text-emerald-800">
                        السيارة: {repairDraft.vehicle.plateNumber} · {repairDraft.vehicle.make} {repairDraft.vehicle.model}
                      </p>
                    )}

                    <label className="block space-y-1.5 text-xs font-bold text-slate-700">
                      شكوى العميل والأعطال *
                      <textarea
                        value={repairDraft.complaint}
                        onChange={(event) => setRepairDraft((current) => ({ ...current, complaint: event.target.value }))}
                        maxLength={2_000}
                        rows={3}
                        className="w-full rounded-lg border border-slate-200 p-2 text-xs font-normal"
                        placeholder="اكتب وصف المشكلة"
                      />
                    </label>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1 text-xs font-bold text-slate-700">
                        قراءة العداد
                        <input
                          type="number"
                          min={repairDraft.vehicle?.currentOdometer || 0}
                          step="1"
                          value={repairDraft.odometer}
                          onChange={(event) => setRepairDraft((current) => ({ ...current, odometer: event.target.value }))}
                          className="w-full rounded-lg border border-slate-200 p-2 font-normal"
                        />
                      </label>
                      <label className="space-y-1 text-xs font-bold text-slate-700">
                        مستوى الوقود
                        <select
                          value={repairDraft.fuelLevel}
                          onChange={(event) => setRepairDraft((current) => ({ ...current, fuelLevel: event.target.value }))}
                          className="w-full rounded-lg border border-slate-200 p-2 font-normal"
                        >
                          <option value="غير مسجل">غير مسجل</option>
                          <option value="0%">0%</option>
                          <option value="25%">25%</option>
                          <option value="50%">50%</option>
                          <option value="75%">75%</option>
                          <option value="100%">100%</option>
                        </select>
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1 text-xs font-bold text-slate-700">
                        الفني (اختياري)
                        <input
                          value={repairDraft.technicianName}
                          onChange={(event) => setRepairDraft((current) => ({ ...current, technicianName: event.target.value }))}
                          maxLength={120}
                          className="w-full rounded-lg border border-slate-200 p-2 font-normal"
                        />
                      </label>
                      <label className="space-y-1 text-xs font-bold text-slate-700">
                        مهندس الاستقبال (اختياري)
                        <input
                          value={repairDraft.serviceAdvisorName}
                          onChange={(event) => setRepairDraft((current) => ({ ...current, serviceAdvisorName: event.target.value }))}
                          maxLength={120}
                          className="w-full rounded-lg border border-slate-200 p-2 font-normal"
                        />
                      </label>
                    </div>
                    <label className="block space-y-1 text-xs font-bold text-slate-700">
                      ملاحظات الاستلام (اختياري)
                      <textarea
                        value={repairDraft.intakeNotes}
                        onChange={(event) => setRepairDraft((current) => ({ ...current, intakeNotes: event.target.value }))}
                        maxLength={1_000}
                        rows={2}
                        className="w-full rounded-lg border border-slate-200 p-2 text-xs font-normal"
                      />
                    </label>

                    {repairFlowError && <p role="alert" className="rounded-lg bg-rose-50 px-2 py-2 text-xs text-rose-700">{repairFlowError}</p>}
                    <div className="flex gap-2">
                      <button type="button" onClick={reviewRepairOrder} className="flex-1 rounded-lg bg-brand-700 px-3 py-2 text-xs font-bold text-white">
                        مراجعة أمر الإصلاح
                      </button>
                      <button type="button" onClick={cancelRepairOrder} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600">
                        إلغاء
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 space-y-2 text-xs">
                    <p><strong>العميل:</strong> {repairDraft.customer?.name} · {repairDraft.customer?.phone}</p>
                    <p><strong>السيارة:</strong> {repairDraft.vehicle?.plateNumber} · {repairDraft.vehicle?.make} {repairDraft.vehicle?.model} ({repairDraft.vehicle?.year})</p>
                    <p><strong>شكوى العميل:</strong> {repairDraft.complaint}</p>
                    <p><strong>العداد:</strong> {repairDraft.odometer} كم · <strong>الوقود:</strong> {repairDraft.fuelLevel}</p>
                    {repairDraft.technicianName.trim() && <p><strong>الفني:</strong> {repairDraft.technicianName}</p>}
                    {repairDraft.serviceAdvisorName.trim() && <p><strong>مهندس الاستقبال:</strong> {repairDraft.serviceAdvisorName}</p>}
                    {repairDraft.intakeNotes.trim() && <p><strong>ملاحظات:</strong> {repairDraft.intakeNotes}</p>}
                    <p className="rounded-lg bg-amber-50 p-2 text-amber-800">لن يتم الحفظ إلا بعد ضغطك على «تأكيد إنشاء أمر الإصلاح».</p>
                    {repairFlowError && <p role="alert" className="rounded-lg bg-rose-50 px-2 py-2 text-rose-700">{repairFlowError}</p>}
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setRepairReviewOpen(false)} disabled={repairSubmitting} className="flex-1 rounded-lg border border-slate-200 px-3 py-2 font-bold text-slate-600 disabled:opacity-50">
                        تعديل
                      </button>
                      <button type="button" onClick={() => void confirmRepairOrder()} disabled={repairSubmitting} className="flex-1 rounded-lg bg-emerald-700 px-3 py-2 font-bold text-white disabled:opacity-50">
                        {repairSubmitting ? 'جارٍ الحفظ…' : 'تأكيد إنشاء أمر الإصلاح'}
                      </button>
                    </div>
                    <button type="button" onClick={cancelRepairOrder} disabled={repairSubmitting} className="w-full rounded-lg px-3 py-2 text-slate-500 disabled:opacity-50">
                      إلغاء الأمر
                    </button>
                  </div>
                )}
              </section>
            )}
            {sending && (
              <div role="status" className="ml-auto rounded-2xl rounded-bl-md border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-500">
                يكتب المساعد…
              </div>
            )}
            {messages.length === 1 && (
              <div className="mt-1 flex flex-wrap justify-center gap-2">
                {quickPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => setDraft(prompt)}
                    className="rounded-full border border-brand-200 bg-white px-3 py-1.5 text-[10px] font-bold text-brand-800 transition hover:border-brand-400 hover:bg-brand-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={(event) => void sendMessage(event)} className="border-t border-slate-200 bg-white p-3">
            <div className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-2 focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-100">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={handleComposerKeyDown}
                rows={1}
                maxLength={2_000}
                placeholder="اكتب سؤالك…"
                aria-label="اكتب سؤالك للمساعد"
                className="max-h-24 min-h-9 flex-1 resize-y bg-transparent px-1 py-2 text-xs leading-5 text-slate-800 outline-none placeholder:text-slate-400"
              />
              <button
                type="submit"
                disabled={!draft.trim() || sending}
                aria-label="إرسال السؤال"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-white transition hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-center text-[9px] text-slate-400">Enter للإرسال · Shift+Enter لسطر جديد</p>
          </form>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={open ? 'إغلاق مساعد Alasly' : 'فتح مساعد Alasly'}
        className="group flex h-14 items-center gap-2 rounded-full border border-white/70 bg-gradient-to-l from-slate-950 to-brand-700 px-4 text-white shadow-xl shadow-brand-900/25 transition duration-200 hover:-translate-y-0.5 hover:shadow-2xl focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
      >
        {open ? <X className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}
        <span className="text-xs font-black">مساعد Alasly</span>
      </button>
    </div>
  );
};
