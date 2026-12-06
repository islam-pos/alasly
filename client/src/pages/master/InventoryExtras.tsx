import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDownUp, Boxes, CircleDollarSign, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

type KitComponentForm = {
  targetType: 'item' | 'kit';
  targetId: string;
  quantity: number;
};

type KitForm = {
  id: string;
  code: string;
  name: string;
  description: string;
  discountPercent: number;
  active: boolean;
  components: KitComponentForm[];
};

const emptyKitForm = (): KitForm => ({
  id: '',
  code: '',
  name: '',
  description: '',
  discountPercent: 0,
  active: true,
  components: [{ targetType: 'item', targetId: '', quantity: 1 }],
});

export const InventoryExtras: React.FC = () => {
  const { hasPermission } = useAuth();
  const canManagePrices = hasPermission('manage_item_prices');
  const { success, error } = useToast();
  const [activeTab, setActiveTab] = useState<'rates' | 'kits' | 'alternatives'>(canManagePrices ? 'rates' : 'kits');
  const [items, setItems] = useState<any[]>([]);
  const [kits, setKits] = useState<any[]>([]);
  const [rates, setRates] = useState<any[]>([]);
  const [alternatives, setAlternatives] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingRate, setSavingRate] = useState('');
  const [refreshingRate, setRefreshingRate] = useState('');
  const [newRate, setNewRate] = useState({ currencyCode: '', globalRate: '', addedMargin: '0', roundTo: '5' });
  const [kitForm, setKitForm] = useState<KitForm>(emptyKitForm());
  const [savingKit, setSavingKit] = useState(false);
  const [alternativeForm, setAlternativeForm] = useState({ itemId: '', alternativeItemId: '' });
  const [savingAlternative, setSavingAlternative] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [itemsResponse, kitsResponse, alternativesResponse] = await Promise.all([
        api.getItems(),
        api.getPartKitDefinitions(),
        api.getItemAlternativeMappings(),
      ]);
      setItems(itemsResponse.data);
      setKits(kitsResponse.data);
      setAlternatives(alternativesResponse.data);
      if (canManagePrices) {
        const ratesResponse = await api.getExchangeRates();
        setRates(ratesResponse.data);
      }
    } catch (loadError: any) {
      console.error('Failed to load inventory pricing, kits, and alternatives:', loadError);
      error(loadError.message || 'تعذر تحميل بيانات إدارة المخزون');
    } finally {
      setLoading(false);
    }
  }, [canManagePrices, error]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const saveRate = async (rate: any) => {
    setSavingRate(rate.currencyCode);
    try {
      const updated = await api.updateExchangeRate(rate.currencyCode, {
        globalRate: Number(rate.globalRate),
        addedMargin: Number(rate.addedMargin),
        roundTo: Number(rate.roundTo),
      });
      setRates((previous) => previous.map((entry) => entry.currencyCode === updated.currencyCode ? updated : entry));
      success(`تم حفظ سعر ${rate.currencyCode} وإعادة تسعير ${updated.repricedCount} صنف`);
    } catch (saveError: any) {
      error(saveError.message || 'تعذر حفظ سعر الصرف');
    } finally {
      setSavingRate('');
    }
  };

  const refreshRate = async (rate: any) => {
    setRefreshingRate(rate.currencyCode);
    try {
      const updated = await api.refreshExchangeRate(rate.currencyCode, {
        addedMargin: Number(rate.addedMargin),
        roundTo: Number(rate.roundTo),
      });
      setRates((previous) => {
        const exists = previous.some((entry) => entry.currencyCode === updated.currencyCode);
        return exists
          ? previous.map((entry) => entry.currencyCode === updated.currencyCode ? updated : entry)
          : [...previous, updated].sort((a, b) => a.currencyCode.localeCompare(b.currencyCode));
      });
      success(`تم تحديث ${rate.currencyCode} من المصدر الخارجي وإعادة تسعير ${updated.repricedCount} صنف`);
    } catch (refreshError: any) {
      error(refreshError.message || 'تعذر تحديث سعر الصرف؛ سيظل السعر المحفوظ مستخدمًا');
    } finally {
      setRefreshingRate('');
    }
  };

  const addManualRate = async (event: React.FormEvent) => {
    event.preventDefault();
    const currencyCode = newRate.currencyCode.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currencyCode)) {
      error('أدخل رمز عملة من ثلاثة أحرف مثل USD أو EUR');
      return;
    }
    const candidate = {
      currencyCode,
      globalRate: Number(newRate.globalRate),
      addedMargin: Number(newRate.addedMargin),
      roundTo: Number(newRate.roundTo),
    };
    if (
      !Number.isFinite(candidate.globalRate) || candidate.globalRate <= 0
      || !Number.isFinite(candidate.addedMargin) || candidate.addedMargin < 0
      || !Number.isFinite(candidate.roundTo) || candidate.roundTo < 0
    ) {
      error('تحقق من سعر الصرف والهامش وقيمة التقريب');
      return;
    }
    setSavingRate(currencyCode);
    try {
      const updated = await api.updateExchangeRate(currencyCode, candidate);
      setRates((previous) => [
        ...previous.filter((rate) => rate.currencyCode !== currencyCode),
        updated,
      ].sort((a, b) => a.currencyCode.localeCompare(b.currencyCode)));
      setNewRate({ currencyCode: '', globalRate: '', addedMargin: '0', roundTo: '5' });
      success(`تم تسجيل ${currencyCode} وإعادة تسعير ${updated.repricedCount} صنف`);
    } catch (saveError: any) {
      error(saveError.message || 'تعذر تسجيل العملة');
    } finally {
      setSavingRate('');
    }
  };

  const saveKit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!kitForm.code.trim() || !kitForm.name.trim() || !kitForm.components.length
      || kitForm.components.some((component) => !component.targetId || !Number.isSafeInteger(Number(component.quantity)) || Number(component.quantity) < 1)) {
      error('أدخل كود الطقم واسمه ومكوناته بكميات صحيحة');
      return;
    }
    const payload = {
      code: kitForm.code.trim(),
      name: kitForm.name.trim(),
      description: kitForm.description.trim(),
      discountPercent: Number(kitForm.discountPercent),
      active: kitForm.active,
      components: kitForm.components.map((component) => ({
        itemId: component.targetType === 'item' ? component.targetId : null,
        childKitId: component.targetType === 'kit' ? component.targetId : null,
        quantity: Number(component.quantity),
      })),
    };
    setSavingKit(true);
    try {
      if (kitForm.id) await api.updatePartKit(kitForm.id, payload);
      else await api.createPartKit(payload);
      setKitForm(emptyKitForm());
      await loadData();
      success(kitForm.id ? 'تم تحديث تعريف الطقم' : 'تم إنشاء الطقم');
    } catch (saveError: any) {
      error(saveError.message || 'تعذر حفظ تعريف الطقم');
    } finally {
      setSavingKit(false);
    }
  };

  const editKit = (kit: any) => {
    setKitForm({
      id: kit.id,
      code: kit.code,
      name: kit.name,
      description: kit.description || '',
      discountPercent: kit.discountPercent,
      active: kit.active,
      components: kit.components.map((component: any): KitComponentForm => ({
        targetType: component.childKitId ? 'kit' : 'item',
        targetId: component.childKitId || component.itemId || '',
        quantity: component.quantity,
      })),
    });
    setActiveTab('kits');
  };

  const createAlternative = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!alternativeForm.itemId || !alternativeForm.alternativeItemId
      || alternativeForm.itemId === alternativeForm.alternativeItemId) {
      error('اختر صنفين مختلفين لربطهما كبدائل');
      return;
    }
    setSavingAlternative(true);
    try {
      await api.createItemAlternative(alternativeForm.itemId, alternativeForm.alternativeItemId);
      setAlternativeForm({ itemId: '', alternativeItemId: '' });
      setAlternatives((await api.getItemAlternativeMappings()).data);
      success('تم ربط الصنفين كبدائل متبادلة');
    } catch (saveError: any) {
      error(saveError.message || 'تعذر حفظ رابط البدائل');
    } finally {
      setSavingAlternative(false);
    }
  };

  const removeAlternative = async (itemId: string, alternativeItemId: string) => {
    try {
      await api.deleteItemAlternative(itemId, alternativeItemId);
      setAlternatives((previous) => previous.filter((entry) =>
        !((entry.itemId === itemId && entry.alternativeItemId === alternativeItemId)
          || (entry.itemId === alternativeItemId && entry.alternativeItemId === itemId)),
      ));
      success('تم حذف رابط البدائل');
    } catch (removeError: any) {
      error(removeError.message || 'تعذر حذف رابط البدائل');
    }
  };

  const uniqueAlternativePairs = alternatives.filter((entry) =>
    entry.itemId.localeCompare(entry.alternativeItemId) < 0,
  );
  const visibleKits = kits.filter((kit) => kit.id !== kitForm.id && kit.active);
  const getCurrentKitComponent = (component: KitComponentForm) => {
    const currentKit = kits.find((kit) => kit.id === kitForm.id);
    return currentKit?.components.find((entry: any) =>
      component.targetType === 'item'
        ? entry.itemId === component.targetId
        : entry.childKitId === component.targetId,
    );
  };

  if (loading) return <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500">جارٍ تحميل بيانات إدارة المخزون...</div>;

  return (
    <div className="space-y-5 pb-12">
      <header className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <Boxes className="h-6 w-6 text-brand-600" />
          <div>
            <h1 className="text-xl font-black text-slate-900">أدوات المخزون المتقدمة</h1>
            <p className="mt-1 text-xs text-slate-500">أسعار الصرف والتسعير، أطقم البيع، والبدائل الصريحة للأصناف.</p>
          </div>
        </div>
        <nav className="mt-4 flex flex-wrap gap-2">
          {canManagePrices && (
            <button type="button" onClick={() => setActiveTab('rates')} className={`rounded-xl px-4 py-2 text-xs font-bold ${activeTab === 'rates' ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-700'}`}>
              <CircleDollarSign className="ml-1 inline h-4 w-4" /> أسعار الصرف
            </button>
          )}
          <button type="button" onClick={() => setActiveTab('kits')} className={`rounded-xl px-4 py-2 text-xs font-bold ${activeTab === 'kits' ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-700'}`}>
            <Boxes className="ml-1 inline h-4 w-4" /> الأطقم
          </button>
          <button type="button" onClick={() => setActiveTab('alternatives')} className={`rounded-xl px-4 py-2 text-xs font-bold ${activeTab === 'alternatives' ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-700'}`}>
            <ArrowDownUp className="ml-1 inline h-4 w-4" /> بدائل الأصناف
          </button>
        </nav>
      </header>

      {activeTab === 'rates' && canManagePrices && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <h2 className="font-black text-slate-900">أسعار العملات والتسعير المحلي</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">التحديث الخارجي لا يحدث إلا عند الضغط على الزر. عند فشل الاتصال يحتفظ النظام بالسعر المسجل ولا يعيد تسعير الأصناف.</p>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[780px] text-right text-xs">
              <thead className="bg-slate-50 text-slate-600"><tr>
                <th className="p-3">العملة</th><th className="p-3">السعر العام</th><th className="p-3">هامش العملة</th><th className="p-3">التقريب لأعلى</th><th className="p-3">المصدر وآخر تحديث</th><th className="p-3">إجراءات</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rates.map((rate) => (
                  <tr key={rate.currencyCode}>
                    <td className="p-3 font-black">{rate.currencyCode}</td>
                    <td className="p-3"><input type="number" min="0.000001" step="0.0001" value={rate.globalRate} disabled={rate.currencyCode === 'EGP'} onChange={(event) => setRates((previous) => previous.map((entry) => entry.currencyCode === rate.currencyCode ? { ...entry, globalRate: event.target.value } : entry))} className="w-28 rounded-lg border border-slate-200 px-2 py-1 font-mono disabled:bg-slate-100" /></td>
                    <td className="p-3"><input type="number" min="0" step="0.0001" value={rate.addedMargin} disabled={rate.currencyCode === 'EGP'} onChange={(event) => setRates((previous) => previous.map((entry) => entry.currencyCode === rate.currencyCode ? { ...entry, addedMargin: event.target.value } : entry))} className="w-24 rounded-lg border border-slate-200 px-2 py-1 font-mono disabled:bg-slate-100" /></td>
                    <td className="p-3"><input type="number" min="0" step="0.01" value={rate.roundTo} disabled={rate.currencyCode === 'EGP'} onChange={(event) => setRates((previous) => previous.map((entry) => entry.currencyCode === rate.currencyCode ? { ...entry, roundTo: event.target.value } : entry))} className="w-24 rounded-lg border border-slate-200 px-2 py-1 font-mono disabled:bg-slate-100" /></td>
                    <td className="p-3 text-slate-500">{rate.source} · {new Date(rate.updatedAt).toLocaleString('ar-EG')}</td>
                    <td className="p-3">
                      <div className="flex gap-1">
                        <button type="button" onClick={() => void saveRate(rate)} disabled={savingRate === rate.currencyCode || rate.currencyCode === 'EGP'} className="rounded-lg bg-emerald-100 p-2 text-emerald-800 disabled:opacity-40" title="حفظ السعر"><Save className="h-4 w-4" /></button>
                        <button type="button" onClick={() => void refreshRate(rate)} disabled={refreshingRate === rate.currencyCode || rate.currencyCode === 'EGP'} className="rounded-lg bg-sky-100 p-2 text-sky-800 disabled:opacity-40" title="تحديث حي عند الطلب"><RefreshCw className={`h-4 w-4 ${refreshingRate === rate.currencyCode ? 'animate-spin' : ''}`} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form onSubmit={addManualRate} className="grid grid-cols-1 items-end gap-3 rounded-xl border border-dashed border-slate-300 p-4 md:grid-cols-5">
            <label className="text-xs font-bold">رمز العملة<input value={newRate.currencyCode} maxLength={3} onChange={(event) => setNewRate({ ...newRate, currencyCode: event.target.value.toUpperCase() })} placeholder="USD" className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-mono uppercase" /></label>
            <label className="text-xs font-bold">السعر مقابل الجنيه<input type="number" min="0.000001" step="0.0001" value={newRate.globalRate} onChange={(event) => setNewRate({ ...newRate, globalRate: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-mono" /></label>
            <label className="text-xs font-bold">هامش العملة<input type="number" min="0" step="0.0001" value={newRate.addedMargin} onChange={(event) => setNewRate({ ...newRate, addedMargin: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-mono" /></label>
            <label className="text-xs font-bold">التقريب لأعلى<input type="number" min="0" step="0.01" value={newRate.roundTo} onChange={(event) => setNewRate({ ...newRate, roundTo: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-mono" /></label>
            <button type="submit" disabled={Boolean(savingRate)} className="rounded-xl bg-brand-700 px-4 py-2.5 text-xs font-black text-white disabled:opacity-50">إضافة سعر يدوي</button>
          </form>
        </section>
      )}

      {activeTab === 'kits' && (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(360px,0.85fr)]">
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-black text-slate-900">تعريف الأطقم</h2>
            {kits.length === 0 ? <p className="rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">لا توجد أطقم معرفة.</p> : kits.map((kit) => (
              <div key={kit.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 p-3">
                <div className="min-w-0">
                  <div className="truncate text-xs font-black text-slate-900">{kit.name} <span className="font-mono text-slate-400">({kit.code})</span></div>
                  <div className="mt-1 text-[10px] text-slate-500">{kit.components.length} مكون · خصم {kit.discountPercent}% · {kit.active ? 'نشط' : 'موقوف'}</div>
                </div>
                <button type="button" onClick={() => editKit(kit)} className="shrink-0 rounded-lg bg-sky-100 px-3 py-2 text-[10px] font-bold text-sky-900">تعديل</button>
              </div>
            ))}
          </section>
          {canManagePrices ? <form onSubmit={saveKit} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-black text-slate-900">{kitForm.id ? 'تعديل طقم' : 'إضافة طقم'}</h2>
              {kitForm.id && <button type="button" onClick={() => setKitForm(emptyKitForm())} className="text-xs font-bold text-slate-500">إلغاء</button>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-bold">كود الطقم<input required maxLength={50} value={kitForm.code} onChange={(event) => setKitForm({ ...kitForm, code: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-mono" /></label>
              <label className="text-xs font-bold">نسبة الخصم %<input required type="number" min="0" max="100" step="0.1" value={kitForm.discountPercent} onChange={(event) => setKitForm({ ...kitForm, discountPercent: Number(event.target.value) })} className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-mono" /></label>
            </div>
            <label className="block text-xs font-bold">اسم الطقم<input required maxLength={150} value={kitForm.name} onChange={(event) => setKitForm({ ...kitForm, name: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 p-2" /></label>
            <label className="block text-xs font-bold">الوصف<input maxLength={500} value={kitForm.description} onChange={(event) => setKitForm({ ...kitForm, description: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 p-2" /></label>
            {kitForm.id && <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={kitForm.active} onChange={(event) => setKitForm({ ...kitForm, active: event.target.checked })} />طقم نشط وقابل للبيع</label>}
            <div className="space-y-2">
              <div className="flex items-center justify-between"><h3 className="text-xs font-black">مكونات الطقم</h3><button type="button" onClick={() => setKitForm({ ...kitForm, components: [...kitForm.components, { targetType: 'item', targetId: '', quantity: 1 }] })} className="rounded-lg bg-slate-100 p-2 text-slate-700"><Plus className="h-4 w-4" /></button></div>
              {kitForm.components.map((component, index) => (
                <div key={index} className="grid grid-cols-[90px_minmax(0,1fr)_70px_32px] gap-1.5">
                  <select value={component.targetType} onChange={(event) => setKitForm({
                    ...kitForm,
                    components: kitForm.components.map((entry, rowIndex) => rowIndex === index
                      ? { ...entry, targetType: event.target.value as 'item' | 'kit', targetId: '' }
                      : entry),
                  })} className="rounded-lg border border-slate-200 px-2 text-[10px]">
                    <option value="item">صنف</option><option value="kit">طقم فرعي</option>
                  </select>
                  <select required value={component.targetId} onChange={(event) => setKitForm({
                    ...kitForm,
                    components: kitForm.components.map((entry, rowIndex) => rowIndex === index ? { ...entry, targetId: event.target.value } : entry),
                  })} className="min-w-0 rounded-lg border border-slate-200 px-2 text-[10px]">
                    <option value="">اختر المكون</option>
                    {component.targetType === 'item'
                      ? <>
                        {items.map((item) => <option key={item.id} value={item.id}>{item.nameAr} · {item.sku}</option>)}
                        {!items.some((item) => item.id === component.targetId) && getCurrentKitComponent(component)?.item && (
                          <option value={component.targetId}>
                            {getCurrentKitComponent(component).item.nameAr} · {getCurrentKitComponent(component).item.sku}
                            {getCurrentKitComponent(component).item.active ? ' · المكون الحالي' : ' · غير نشط (مكون محفوظ)'}
                          </option>
                        )}
                      </>
                      : <>
                        {visibleKits.map((kit) => <option key={kit.id} value={kit.id}>{kit.name} · {kit.code}</option>)}
                        {!visibleKits.some((kit) => kit.id === component.targetId) && getCurrentKitComponent(component)?.childKit && (
                          <option value={component.targetId}>
                            {getCurrentKitComponent(component).childKit.name} · {getCurrentKitComponent(component).childKit.code}
                            {getCurrentKitComponent(component).childKit.active ? ' · المكون الحالي' : ' · غير نشط (مكون محفوظ)'}
                          </option>
                        )}
                      </>}
                  </select>
                  <input aria-label="كمية المكون" type="number" min="1" step="1" value={component.quantity} onChange={(event) => setKitForm({
                    ...kitForm,
                    components: kitForm.components.map((entry, rowIndex) => rowIndex === index ? { ...entry, quantity: Number(event.target.value) } : entry),
                  })} className="rounded-lg border border-slate-200 px-2 text-center font-mono text-xs" />
                  <button type="button" onClick={() => setKitForm({ ...kitForm, components: kitForm.components.filter((_, rowIndex) => rowIndex !== index) })} disabled={kitForm.components.length <= 1} aria-label="حذف المكون" className="rounded-lg text-rose-600 disabled:opacity-30"><Trash2 className="mx-auto h-4 w-4" /></button>
                </div>
              ))}
              <p className="text-[10px] leading-relaxed text-slate-500">تُخصم مكونات الطقم الفعلية من المخزون في معاملة البيع، ويُحسب توفر الطقم من أضعف مكون. منع الأطقم الدائرية مفعل بالخادم.</p>
            </div>
            <button type="submit" disabled={savingKit} className="w-full rounded-xl bg-brand-700 px-4 py-2.5 text-xs font-black text-white disabled:opacity-50">{savingKit ? 'جارٍ الحفظ...' : 'حفظ تعريف الطقم'}</button>
          </form> : <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-xs font-bold text-amber-900">تتطلب إضافة الأطقم وتعديل خصمها صلاحية إدارة أسعار الأصناف.</div>}
        </div>
      )}

      {activeTab === 'alternatives' && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <h2 className="font-black text-slate-900">البدائل الصريحة المتبادلة</h2>
            <p className="mt-1 text-xs text-slate-500">يظهر البديل في شاشة البيع عند نفاد الصنف الأساسي، وتُحفظ العلاقة في الاتجاهين.</p>
          </div>
          <form onSubmit={createAlternative} className="grid grid-cols-1 items-end gap-3 rounded-xl bg-slate-50 p-4 md:grid-cols-[1fr_1fr_auto]">
            <label className="text-xs font-bold">الصنف الأساسي<select value={alternativeForm.itemId} onChange={(event) => setAlternativeForm({ ...alternativeForm, itemId: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2"><option value="">اختر الصنف</option>{items.map((item) => <option key={item.id} value={item.id}>{item.nameAr} · {item.sku}</option>)}</select></label>
            <label className="text-xs font-bold">الصنف البديل<select value={alternativeForm.alternativeItemId} onChange={(event) => setAlternativeForm({ ...alternativeForm, alternativeItemId: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2"><option value="">اختر البديل</option>{items.filter((item) => item.id !== alternativeForm.itemId).map((item) => <option key={item.id} value={item.id}>{item.nameAr} · {item.sku}</option>)}</select></label>
            <button type="submit" disabled={savingAlternative} className="rounded-xl bg-brand-700 px-4 py-2.5 text-xs font-black text-white disabled:opacity-50">ربط البديل</button>
          </form>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[520px] text-right text-xs">
              <thead className="bg-slate-50"><tr><th className="p-3">الصنف</th><th className="p-3">بديله</th><th className="p-3">إجراء</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {uniqueAlternativePairs.length === 0 ? <tr><td colSpan={3} className="p-6 text-center text-slate-500">لم تُسجل بدائل بعد.</td></tr> : uniqueAlternativePairs.map((entry) => (
                  <tr key={entry.id}>
                    <td className="p-3 font-bold">{entry.item.nameAr} <span className="font-mono text-slate-400">{entry.item.sku}</span></td>
                    <td className="p-3 font-bold">{entry.alternativeItem.nameAr} <span className="font-mono text-slate-400">{entry.alternativeItem.sku}</span></td>
                    <td className="p-3"><button type="button" onClick={() => void removeAlternative(entry.itemId, entry.alternativeItemId)} className="rounded-lg bg-rose-50 p-2 text-rose-700"><Trash2 className="h-4 w-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
