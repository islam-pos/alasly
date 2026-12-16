import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownWideNarrow, FileSpreadsheet, History, LoaderCircle, Search, Upload, X } from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { readSupplierPriceFile } from '../../utils/supplierPriceImport';

type SupplierOffer = {
  supplierName: string;
  itemName: string;
  partNumber?: string;
  price: number;
  discountPercent?: number;
  packQuantity?: number;
  packUnit?: string;
  netUnitPrice: number;
};

type ItemComparison = {
  itemKey: string;
  itemName: string;
  offers: SupplierOffer[];
  cheapestSupplier: string;
  savingsPercent: number;
  savingsAmount: number;
};

type SavedComparison = {
  id: string;
  title: string;
  sourceFiles: string[];
  offerCount: number;
  createdAt: string;
  comparison: ItemComparison[];
};

type PendingFile = { file: File; supplierName: string };

const money = (value: number) => `${Number(value || 0).toLocaleString('ar-EG', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})} ج.م`;

const supplierFromFileName = (fileName: string) => fileName.replace(/\.[^.]+$/, '').trim();

export const SupplierPriceComparison: React.FC = () => {
  const { success, error } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [title, setTitle] = useState('');
  const [offers, setOffers] = useState<SupplierOffer[]>([]);
  const [comparison, setComparison] = useState<ItemComparison[]>([]);
  const [savedComparisons, setSavedComparisons] = useState<SavedComparison[]>([]);
  const [activeComparisonId, setActiveComparisonId] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [search, setSearch] = useState('');

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const response = await api.getSupplierPriceComparisons();
      const history = response.data || [];
      setSavedComparisons(history);
    } catch (loadError) {
      error(loadError instanceof Error ? loadError.message : 'تعذر تحميل سجل مقارنات الموردين');
    } finally {
      setLoadingHistory(false);
    }
  }, [error]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const visibleComparisons = useMemo(() => comparison.filter((item) =>
    `${item.itemName} ${item.offers.map((offer) => `${offer.supplierName} ${offer.partNumber || ''}`).join(' ')}`
      .toLocaleLowerCase('ar')
      .includes(search.trim().toLocaleLowerCase('ar')),
  ), [comparison, search]);

  const handleFilesSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = '';
    if (!selected.length) return;
    if (pendingFiles.length + selected.length > 20) {
      error('الحد الأقصى 20 ملفًا في المقارنة الواحدة');
      return;
    }
    if ([...pendingFiles.map((entry) => entry.file), ...selected]
      .reduce((total, file) => total + file.size, 0) > 40 * 1024 * 1024) {
      error('إجمالي حجم الملفات يتجاوز 40 ميجابايت');
      return;
    }
    setPendingFiles((current) => [
      ...current,
      ...selected.map((file) => ({ file, supplierName: supplierFromFileName(file.name) })),
    ]);
    setComparison([]);
    setOffers([]);
    setActiveComparisonId('');
    if (!title.trim()) setTitle(`مقارنة ${new Date().toLocaleDateString('ar-EG')}`);
  };

  const updateSupplierName = (index: number, supplierName: string) => {
    setPendingFiles((current) => current.map((entry, currentIndex) =>
      currentIndex === index ? { ...entry, supplierName } : entry,
    ));
  };

  const removePendingFile = (index: number) => {
    setPendingFiles((current) => current.filter((_, currentIndex) => currentIndex !== index));
    setComparison([]);
    setOffers([]);
  };

  const importOffers = async () => {
    if (!pendingFiles.length) {
      error('اختر ملفات أسعار الموردين أولًا');
      return;
    }
    setProcessing(true);
    try {
      const imported = await Promise.all(pendingFiles.map(({ file, supplierName }) =>
        readSupplierPriceFile(file, supplierName),
      ));
      const nextOffers = imported.flat();
      if (nextOffers.length > 2000) throw new Error('إجمالي العروض يتجاوز الحد الأقصى (2000)');
      const response = await api.createSupplierPriceComparison({
        title: title.trim() || `مقارنة ${new Date().toLocaleDateString('ar-EG')}`,
        sourceFiles: pendingFiles.map(({ file }) => file.name),
        offers: nextOffers,
      });
      const saved = response.data || response;
      setOffers(saved.offers);
      setComparison(saved.comparison);
      setActiveComparisonId(saved.id);
      setTitle(saved.title);
      await loadHistory();
      success(`تمت مقارنة وحفظ ${saved.offerCount} عرض سعر`);
    } catch (importError) {
      error(importError instanceof Error ? importError.message : 'تعذرت قراءة ملفات الموردين');
    } finally {
      setProcessing(false);
    }
  };

  const loadSavedComparison = (id: string) => {
    const selected = savedComparisons.find((entry) => entry.id === id);
    if (!selected) return;
    setActiveComparisonId(id);
    setTitle(selected.title);
    setComparison(selected.comparison);
    setOffers(selected.comparison.flatMap((item) => item.offers));
    setPendingFiles([]);
  };

  const clearComparison = () => {
    setActiveComparisonId('');
    setOffers([]);
    setComparison([]);
    setPendingFiles([]);
  };

  return (
    <div className="space-y-5 pb-12" dir="rtl">
      <header className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-black text-slate-900">
            <ArrowDownWideNarrow className="h-5 w-5 text-brand-600" />
            مقارنة أسعار الموردين
          </h1>
          <p className="mt-1 text-xs text-slate-500">وحّد سعر الوحدة بعد الخصم والعبوات، واعرف المورد الأرخص لكل قطعة.</p>
        </div>
        {savedComparisons.length > 0 && (
          <label className="flex items-center gap-2 text-xs font-bold text-slate-600">
            <History className="h-4 w-4" />
            <span>السجل</span>
            <select
              value={activeComparisonId}
              onChange={(event) => loadSavedComparison(event.target.value)}
              className="max-w-64 rounded-xl border border-slate-300 bg-white px-3 py-2"
            >
              <option value="">مقارنة جديدة</option>
              {savedComparisons.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.title} · {new Date(entry.createdAt).toLocaleDateString('ar-EG')}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <label className="text-xs font-bold text-slate-700">
            اسم المقارنة
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
              placeholder="مثال: أسعار موردين ديسمبر"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
          </label>
          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.pdf"
              multiple
              onChange={handleFilesSelected}
              className="hidden"
              aria-label="اختيار كشوف أسعار الموردين"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-xs font-black text-brand-800 hover:bg-brand-100"
            >
              <Upload className="h-4 w-4" />
              إضافة ملفات
            </button>
            <button
              type="button"
              onClick={importOffers}
              disabled={!pendingFiles.length || processing}
              className="flex items-center gap-2 rounded-xl bg-brand-700 px-4 py-2.5 text-xs font-black text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {processing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
              استخرج وقارن واحفظ
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-6 text-amber-900">
          ملفات Excel وPDF النصية مدعومة. ملف PDF المصوّر يحتاج OCR غير متاح حاليًا؛ سيظهر تنبيه بذلك.
          اكتب اسم المورد لكل ملف إن لم يكن موجودًا في أحد أعمدته.
          عناوين الأعمدة المتوقعة: اسم الصنف، السعر، (اختياري) رقم القطعة، الخصم، كمية العبوة، واسم المورد.
          يتم حفظ النتائج والبيانات المستخرجة داخل النظام، ولا يُحفظ الملف الأصلي.
        </div>

        {pendingFiles.length > 0 && (
          <div className="space-y-2">
            {pendingFiles.map((entry, index) => (
              <div key={`${entry.file.name}-${index}`} className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-center">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-800">{entry.file.name}</p>
                  <p className="text-[10px] text-slate-500">{(entry.file.size / 1024).toFixed(0)} كيلوبايت</p>
                </div>
                <label className="text-[10px] font-bold text-slate-600">
                  المورد الافتراضي
                  <input
                    value={entry.supplierName}
                    onChange={(event) => updateSupplierName(index, event.target.value)}
                    maxLength={150}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => removePendingFile(index)}
                  aria-label={`إزالة ${entry.file.name}`}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {comparison.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs font-bold text-slate-700">
              {comparison.length} صنف · {offers.length} عرض سعر · محفوظة في سجل المقارنات
            </div>
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="ابحث عن صنف أو مورد أو رقم قطعة"
                className="w-full text-xs outline-none sm:w-64"
              />
            </label>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full min-w-[760px] text-right text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-3">الصنف</th>
                  <th className="p-3">رقم القطعة</th>
                  <th className="p-3">أفضل مورد</th>
                  <th className="p-3">سعر الوحدة الصافي</th>
                  <th className="p-3">أقل عرض</th>
                  <th className="p-3">التوفير</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleComparisons.map((item) => (
                  <tr key={item.itemKey} className="align-top">
                    <td className="p-3 font-black text-slate-800">{item.itemName}</td>
                    <td className="p-3 text-slate-500">{item.offers.find((offer) => offer.partNumber)?.partNumber || '—'}</td>
                    <td className="p-3 font-bold text-emerald-700">{item.cheapestSupplier}</td>
                    <td className="p-3 font-black text-slate-800">{money(item.offers[0].netUnitPrice)}</td>
                    <td className="p-3">
                      <div className="space-y-1">
                        {item.offers.map((offer, offerIndex) => (
                          <div key={`${offer.supplierName}-${offerIndex}`} className={offerIndex === 0 ? 'font-bold text-emerald-700' : 'text-slate-600'}>
                            {offer.supplierName}: {money(offer.netUnitPrice)}
                            {offer.discountPercent ? ` · خصم ${offer.discountPercent}%` : ''}
                            {offer.packQuantity && offer.packQuantity > 1 ? ` · عبوة ${offer.packQuantity}` : ''}
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="p-3 font-bold text-brand-700">{item.savingsPercent}% · {money(item.savingsAmount)}</td>
                  </tr>
                ))}
                {visibleComparisons.length === 0 && (
                  <tr><td colSpan={6} className="p-8 text-center text-slate-500">لا توجد نتائج مطابقة للبحث.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <button type="button" onClick={clearComparison} className="rounded-xl px-3 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100">
            بدء مقارنة جديدة
          </button>
        </section>
      )}

      {loadingHistory && (
        <p className="flex items-center gap-2 text-xs text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" /> جارٍ تحميل سجل المقارنات...</p>
      )}
    </div>
  );
};
