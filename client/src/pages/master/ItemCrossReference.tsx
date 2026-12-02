import React, { useState } from 'react';
import { ArrowLeftRight, Search, Warehouse } from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';

type CrossReferenceItem = {
  id: string;
  sku: string;
  barcode: string | null;
  nameAr: string;
  partNumber: string | null;
  oemPartNumber: string | null;
  manufacturer: string | null;
  countryOfOrigin: string | null;
  qualityGrade: string | null;
  sizeSpec: string | null;
  amperage: number | null;
  viscosity: string | null;
  pinCount: number | null;
  defaultLocation: string | null;
  availableQuantity: number;
  category: { name: string };
  unit: { name: string; symbol: string };
  stockBalances: {
    quantity: number;
    reservedQty: number;
    warehouse: { id: string; name: string };
  }[];
};

const qualityLabels: Record<string, string> = {
  OEM: 'أصلي وكالة OEM',
  OES: 'أصلي مصنع OES',
  COMMERCIAL_FIRST: 'تجاري أول',
  USED_IMPORT: 'استيراد استعمال',
};

const qualityStyles: Record<string, string> = {
  OEM: 'bg-emerald-100 text-emerald-800',
  OES: 'bg-sky-100 text-sky-800',
  COMMERCIAL_FIRST: 'bg-amber-100 text-amber-800',
  USED_IMPORT: 'bg-violet-100 text-violet-800',
};

export const ItemCrossReference: React.FC = () => {
  const { error } = useToast();
  const [partNumber, setPartNumber] = useState('');
  const [sizeSpec, setSizeSpec] = useState('');
  const [amperage, setAmperage] = useState('');
  const [viscosity, setViscosity] = useState('');
  const [pinCount, setPinCount] = useState('');
  const [results, setResults] = useState<CrossReferenceItem[]>([]);
  const [total, setTotal] = useState(0);
  const [searched, setSearched] = useState(false);
  const [searching, setSearching] = useState(false);

  const handleSearch = async (event: React.FormEvent) => {
    event.preventDefault();
    if (![partNumber, sizeSpec, amperage, viscosity, pinCount].some((value) => value.trim())) {
      error('أدخل رقم القطعة أو مواصفة واحدة على الأقل للبحث');
      return;
    }

    setSearching(true);
    setSearched(true);
    try {
      const response = await api.searchItemCrossReferences({
        partNumber: partNumber.trim(),
        sizeSpec: sizeSpec.trim(),
        amperage: amperage.trim(),
        viscosity: viscosity.trim(),
        pinCount: pinCount.trim(),
      });
      setResults(response.data.items || []);
      setTotal(response.data.total || 0);
    } catch (searchError) {
      error(searchError instanceof Error ? searchError.message : 'تعذر البحث عن بدائل القطعة');
      setResults([]);
      setTotal(0);
    } finally {
      setSearching(false);
    }
  };

  const clearSearch = () => {
    setPartNumber('');
    setSizeSpec('');
    setAmperage('');
    setViscosity('');
    setPinCount('');
    setResults([]);
    setTotal(0);
    setSearched(false);
  };

  return (
    <div className="space-y-5 pb-12" dir="rtl">
      <header className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="flex items-center gap-2 text-xl font-black text-slate-900">
          <ArrowLeftRight className="h-5 w-5 text-brand-600" />
          محرك بدائل OEM والقطع المتطابقة
        </h1>
        <p className="mt-1 text-xs text-slate-500">ابحث برقم القطعة حتى مع اختلاف الشرطات والمسافات، أو بمواصفات القطعة.</p>
      </header>

      <form onSubmit={handleSearch} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-xs font-bold text-slate-700">
            رقم القطعة أو OEM
            <input
              value={partNumber}
              onChange={(event) => setPartNumber(event.target.value)}
              maxLength={100}
              placeholder="مثال: 04465-33480"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-sm"
            />
          </label>
          <label className="text-xs font-bold text-slate-700">
            المقاس / الحجم
            <input
              value={sizeSpec}
              onChange={(event) => setSizeSpec(event.target.value)}
              maxLength={100}
              placeholder="مثال: 205/55 R16"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </label>
          <label className="text-xs font-bold text-slate-700">
            الأمبير
            <input
              type="number"
              value={amperage}
              onChange={(event) => setAmperage(event.target.value)}
              min="0"
              max="10000"
              step="0.1"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </label>
          <label className="text-xs font-bold text-slate-700">
            اللزوجة
            <input
              value={viscosity}
              onChange={(event) => setViscosity(event.target.value)}
              maxLength={100}
              placeholder="مثال: 5W-30"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </label>
          <label className="text-xs font-bold text-slate-700">
            عدد السنون
            <input
              type="number"
              value={pinCount}
              onChange={(event) => setPinCount(event.target.value)}
              min="1"
              max="100"
              step="1"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={searching}
            className="flex items-center gap-2 rounded-xl bg-brand-700 px-5 py-2.5 text-xs font-black text-white hover:bg-brand-800 disabled:opacity-50"
          >
            <Search className="h-4 w-4" />
            {searching ? 'جارٍ البحث...' : 'ابحث عن البدائل'}
          </button>
          <button type="button" onClick={clearSearch} className="rounded-xl px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100">
            مسح البحث
          </button>
        </div>
      </form>

      {searched && !searching && results.length === 0 && (
        <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center text-sm font-bold text-amber-900">
          لم نجد صنفًا مطابقًا. تأكد من رقم OEM أو أضف مواصفات القطعة إلى بطاقة الصنف.
        </div>
      )}

      {results.length > 0 && (
        <>
          <div className="rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-xs font-bold text-brand-900">
            تم العثور على {total} بديلًا متوافقًا.
          </div>
          <section className="grid gap-3 lg:grid-cols-2">
            {results.map((item) => (
              <article key={item.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-black text-slate-900">{item.nameAr}</h2>
                    <p className="mt-1 text-[11px] text-slate-500">{item.category.name} · SKU {item.sku}</p>
                  </div>
                  {item.qualityGrade && (
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${qualityStyles[item.qualityGrade] || 'bg-slate-100 text-slate-700'}`}>
                      {qualityLabels[item.qualityGrade] || item.qualityGrade}
                    </span>
                  )}
                </div>

                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px]">
                  <div><dt className="text-slate-400">رقم القطعة</dt><dd className="font-mono font-bold text-slate-700">{item.partNumber || '—'}</dd></div>
                  <div><dt className="text-slate-400">رقم OEM المرجعي</dt><dd className="font-mono font-bold text-slate-700">{item.oemPartNumber || '—'}</dd></div>
                  <div><dt className="text-slate-400">الشركة المصنعة</dt><dd className="font-bold text-slate-700">{item.manufacturer || '—'}</dd></div>
                  <div><dt className="text-slate-400">بلد المنشأ</dt><dd className="font-bold text-slate-700">{item.countryOfOrigin || '—'}</dd></div>
                  <div><dt className="text-slate-400">المواصفات</dt><dd className="font-bold text-slate-700">
                    {[item.sizeSpec, item.amperage !== null ? `${item.amperage}A` : '', item.viscosity, item.pinCount !== null ? `${item.pinCount} سن` : ''].filter(Boolean).join(' · ') || '—'}
                  </dd></div>
                  <div><dt className="text-slate-400">المتاح</dt><dd className="font-black text-emerald-700">{item.availableQuantity} {item.unit.symbol || item.unit.name}</dd></div>
                </dl>

                <div className="flex items-start gap-2 border-t border-slate-100 pt-3 text-[11px]">
                  <Warehouse className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                  <div>
                    <p className="font-bold text-slate-700">{item.defaultLocation || 'موقع الرف غير محدد'}</p>
                    <p className="mt-1 text-slate-500">
                      {item.stockBalances
                        .filter((balance) => balance.quantity > 0)
                        .map((balance) => `${balance.warehouse.name}: متاح ${Math.max(0, balance.quantity - balance.reservedQty)}`)
                        .join(' · ') || 'لا يوجد رصيد حالي في المخازن'}
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </section>
          {total > results.length && <p className="text-center text-xs text-slate-500">يتم عرض أول {results.length} نتيجة لتسريع البحث.</p>}
        </>
      )}
    </div>
  );
};
