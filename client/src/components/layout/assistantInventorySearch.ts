const lookupIntentWords = new Set([
  'موجود',
  'موجوده',
  'متوفر',
  'متوفره',
  'متاح',
  'متاحه',
  'فين',
  'اين',
  'مكان',
  'عندنا',
  'عندي',
  'عندكم',
  'مخزن',
  'المخزن',
  'مخزون',
  'المخزون',
  'ابحث',
  'دور',
  'بحث',
  'كميه',
  'الكميه',
]);

const itemMarkerWords = new Set([
  'قطعه',
  'القطعه',
  'صنف',
  'الصنف',
  'باركود',
  'sku',
  'part',
  'oem',
]);

const stopWords = new Set([
  'هل',
  'ممكن',
  'عايز',
  'عاوزه',
  'محتاج',
  'محتاجه',
  'اعرف',
  'اريد',
  'لو',
  'سمحت',
  'عن',
  'على',
  'لي',
  'من',
  'في',
  'ال',
  'قطعه',
  'القطعه',
  'صنف',
  'الصنف',
  'باركود',
  'sku',
  'part',
  'oem',
  'موجود',
  'موجوده',
  'متوفر',
  'متوفره',
  'متاح',
  'متاحه',
  'فين',
  'اين',
  'مكان',
  'عندنا',
  'عندي',
  'عندكم',
  'مخزن',
  'المخزن',
  'مخزون',
  'المخزون',
  'ابحث',
  'دور',
  'بحث',
  'كميه',
  'الكميه',
  'رف',
  'رفوف',
  'ممر',
]);

const navigationWords = new Set([
  'pos',
  'نقاط',
  'البيع',
  'بيع',
  'تقارير',
  'التقارير',
  'مبيعات',
  'المبيعات',
  'مشتريات',
  'المشتريات',
  'اعدادات',
  'الاعدادات',
  'حسابات',
  'الحسابات',
  'موظفين',
  'الموظفين',
  'العملاء',
  'عميل',
  'عملاء',
  'امر',
  'الامر',
  'اوامر',
  'اصلاح',
  'صيانه',
  'فاتوره',
  'فواتير',
  'خزنه',
  'مصروفات',
  'رواتب',
  'حضور',
  'ارباح',
  'عمليات',
  'العمليات',
  'ورشه',
  'الورشه',
]);

const normalize = (value: string) => value
  .normalize('NFKC')
  .toLocaleLowerCase('ar')
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/[؟?!.,،:;()[\]{}"']/g, ' ')
  .trim();

export const getInventoryLookup = (question: string): { isLookup: boolean; query: string | null } => {
  const words = normalize(question).split(/\s+/).filter(Boolean);
  const hasLookupIntent = words.some((word) => lookupIntentWords.has(word));
  if (!hasLookupIntent) return { isLookup: false, query: null };

  const hasItemMarker = words.some((word) => itemMarkerWords.has(word));
  const hasNonNavigationSearchTerm = words.some((word) =>
    !stopWords.has(word) && !navigationWords.has(word));
  if (!hasItemMarker && (!hasNonNavigationSearchTerm || words.some((word) => navigationWords.has(word)))) {
    return { isLookup: false, query: null };
  }

  const markerIndex = words.findIndex((word) => itemMarkerWords.has(word));
  const queryWords = markerIndex >= 0 ? words.slice(markerIndex + 1) : words;
  const qualifierIndex = queryWords.findIndex((word, index) =>
    index > 0 && ['موجود', 'موجوده', 'متوفر', 'متوفره', 'متاح', 'متاحه', 'فين', 'اين', 'مكان', 'في'].includes(word));
  const terms = (qualifierIndex >= 0 ? queryWords.slice(0, qualifierIndex) : queryWords)
    .filter((word) => !stopWords.has(word));
  const query = terms.join(' ').slice(0, 120).trim();

  return { isLookup: true, query: query.length >= 2 ? query : null };
};
