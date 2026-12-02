import { readExcelRows } from './excelImport';

const HEADER_ALIASES: Record<string, string[]> = {
  supplierName: ['اسم المورد', 'المورد', 'التاجر', 'اسم التاجر', 'supplier', 'supplier name', 'vendor', 'company'],
  itemName: ['اسم الصنف', 'الصنف', 'اسم القطعة', 'القطعة', 'البيان', 'الوصف', 'product', 'item', 'item name', 'description', 'part name'],
  partNumber: ['رقم القطعة', 'رقم الصنف', 'رقم oem', 'oem', 'part number', 'partnumber', 'sku'],
  price: ['السعر', 'سعر الوحدة', 'السعر قبل الخصم', 'السعر شامل', 'price', 'unit price', 'list price', 'amount'],
  discountPercent: ['الخصم', 'نسبة الخصم', 'خصم %', 'discount', 'discount %', 'discount percent'],
  packQuantity: ['كمية العبوة', 'عدد العبوة', 'عدد في العبوة', 'عدد الكرتونة', 'كمية الكرتونة', 'عدد الطقم', 'pack quantity', 'units per pack', 'qty per pack'],
  packUnit: ['نوع العبوة', 'الوحدة', 'العبوة', 'pack unit', 'package', 'unit'],
};

const normalizeHeader = (value: string) => value
  .normalize('NFKC')
  .replace(/[\u200B-\u200F\uFEFF]/g, '')
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .trim()
  .toLocaleLowerCase('ar')
  .replace(/\s+/g, ' ');

const normalizeDigits = (value: string) => value
  .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
  .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));

const parseNumber = (value: string) => {
  const cleaned = normalizeDigits(value)
    .replace(/٬/g, ',')
    .replace(/٫/g, '.')
    .replace(/[^\d.,+-]/g, '');
  if (!cleaned) return undefined;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  let normalized = cleaned;
  if (lastComma >= 0 && lastDot >= 0) {
    normalized = lastComma > lastDot
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(/,/g, '');
  } else if (lastComma >= 0) {
    const decimalDigits = cleaned.length - lastComma - 1;
    normalized = decimalDigits > 0 && decimalDigits <= 2
      ? cleaned.replace(',', '.')
      : cleaned.replace(/,/g, '');
  }
  const result = Number(normalized);
  return Number.isFinite(result) ? result : undefined;
};

const mapHeaderIndices = (headers: string[]) => Object.fromEntries(
  Object.entries(HEADER_ALIASES).map(([field, aliases]) => [
    field,
    headers.findIndex((header) => aliases.some((alias) => normalizeHeader(alias) === normalizeHeader(header))),
  ]),
) as Record<keyof typeof HEADER_ALIASES, number>;

export const parseSupplierPriceRows = (
  rows: string[][],
  fallbackSupplier: string,
  fileName: string,
) => {
  if (!rows.length) throw new Error(`${fileName}: الملف لا يحتوي على بيانات`);
  const columns = mapHeaderIndices(rows[0]);
  if (columns.itemName < 0 || columns.price < 0) {
    throw new Error(`${fileName}: لم أتعرف على عمودي اسم الصنف والسعر؛ استخدم عناوين مثل «اسم الصنف» و«السعر»`);
  }

  const offers: {
    supplierName: string;
    itemName: string;
    partNumber?: string;
    price: number;
    discountPercent?: number;
    packQuantity?: number;
    packUnit?: string;
  }[] = [];

  rows.slice(1).forEach((row) => {
    if (!row.some((cell) => cell.trim())) return;
    const itemName = row[columns.itemName]?.trim() || '';
    const price = parseNumber(row[columns.price] || '');
    if (!itemName || price === undefined) return;
    const discountPercent = columns.discountPercent >= 0
      ? parseNumber(row[columns.discountPercent] || '')
      : undefined;
    const packQuantity = columns.packQuantity >= 0
      ? parseNumber(row[columns.packQuantity] || '')
      : undefined;
    const supplierName = (columns.supplierName >= 0 ? row[columns.supplierName]?.trim() : '') || fallbackSupplier;
    if (!supplierName) {
      throw new Error(`${fileName}: أدخل اسم المورد؛ لم يُعثر على عمود المورد ولا اسم افتراضي`);
    }

    offers.push({
      supplierName,
      itemName,
      ...(columns.partNumber >= 0 && row[columns.partNumber]?.trim()
        ? { partNumber: row[columns.partNumber].trim() }
        : {}),
      price,
      ...(discountPercent !== undefined ? { discountPercent } : {}),
      ...(packQuantity !== undefined ? { packQuantity } : {}),
      ...(columns.packUnit >= 0 && row[columns.packUnit]?.trim()
        ? { packUnit: row[columns.packUnit].trim() }
        : {}),
    });

    if (offers.length > 2000) throw new Error(`${fileName}: الحد الأقصى 2000 عرض سعر`);
  });

  if (!offers.length) throw new Error(`${fileName}: لم يتم العثور على صفوف تحتوي اسم صنف وسعرًا صالحًا`);
  return offers;
};

const readPdfRows = async (file: File) => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/legacy/build/pdf.worker.mjs',
    import.meta.url,
  ).toString();
  const document = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  if (document.numPages > 100) throw new Error(`${file.name}: الحد الأقصى لملف PDF هو 100 صفحة`);
  const rows: string[][] = [];
  let textLength = 0;
  let itemCount = 0;

  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    const lines: { y: number; x: number; text: string }[][] = [];
    for (const entry of content.items) {
      if (!('str' in entry) || !entry.str.trim()) continue;
      itemCount += 1;
      if (itemCount > 50000) throw new Error(`${file.name}: عدد عناصر النص كبير جدًا للمعالجة`);
      textLength += entry.str.length;
      const x = entry.transform[4];
      const y = entry.transform[5];
      let line = lines.find((candidate) => Math.abs(candidate[0].y - y) < 3);
      if (!line) {
        line = [];
        lines.push(line);
      }
      line.push({ x, y, text: entry.str.trim() });
    }
    lines.sort((a, b) => b[0].y - a[0].y);
    for (const line of lines) {
      line.sort((a, b) => b.x - a.x);
      rows.push(line.map((entry) => entry.text));
    }
  }

  if (textLength < 20) {
    throw new Error('ملف PDF لا يحتوي نصًا قابلًا للاستخراج؛ يبدو ممسوحًا ضوئيًا. استخدم Excel أو PDF نصيًا، فدعم OCR غير مفعّل.');
  }
  return rows;
};

export const readSupplierPriceFile = async (file: File, fallbackSupplier: string) => {
  if (file.size > 10 * 1024 * 1024) throw new Error(`${file.name}: الحد الأقصى لحجم الملف 10 ميجابايت`);
  const extension = file.name.toLowerCase().split('.').pop();
  const rows = extension === 'pdf'
    ? await readPdfRows(file)
    : await readExcelRows(file);
  return parseSupplierPriceRows(rows, fallbackSupplier.trim(), file.name);
};
