"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.compareSupplierPriceOffers = exports.normalizeSupplierPriceOffers = exports.supplierItemKey = exports.normalizeSupplierItemName = void 0;
const synonymGroups = [
    ['طقم دبرياج', 'ديسك واسطوانه', 'ديسك و اسطوانه', 'ديسك واسطوانة', 'ديسك وأسطوانة', 'طقم كلتش'],
    ['فلتر هواء', 'فلتر الهوا', 'فلتر هوا'],
    ['فلتر زيت', 'فلتر زيت المحرك'],
    ['تيل فرامل', 'فحمات فرامل', 'تيل بريك'],
    ['طقم كاتينه', 'سير كاتينه', 'سير التوقيت'],
    ['طنابير فرامل', 'ديسكات فرامل', 'طنابير'],
];
const normalizeSupplierItemName = (value) => value
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLocaleLowerCase('ar');
exports.normalizeSupplierItemName = normalizeSupplierItemName;
const synonymAliases = [];
for (const group of synonymGroups) {
    const canonical = (0, exports.normalizeSupplierItemName)(group[0]);
    for (const alias of group) {
        synonymAliases.push({ alias: (0, exports.normalizeSupplierItemName)(alias), canonical });
    }
}
synonymAliases.sort((a, b) => b.alias.length - a.alias.length);
const supplierItemKey = (name, partNumber) => {
    const normalizedPartNumber = partNumber
        ? partNumber.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toLocaleLowerCase('ar')
        : '';
    if (normalizedPartNumber)
        return `part:${normalizedPartNumber}`;
    let normalizedName = (0, exports.normalizeSupplierItemName)(name);
    for (const { alias, canonical } of synonymAliases) {
        normalizedName = normalizedName.replace(new RegExp(`(^| )${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?= |$)`, 'g'), `$1${canonical}`);
    }
    return `name:${normalizedName}`;
};
exports.supplierItemKey = supplierItemKey;
const normalizeSupplierPriceOffers = (input) => {
    if (!Array.isArray(input) || input.length === 0 || input.length > 2000) {
        throw new Error('يجب إضافة من 1 إلى 2000 عرض سعر');
    }
    return input.map((entry, index) => {
        if (!entry || typeof entry !== 'object')
            throw new Error(`بيانات عرض السعر رقم ${index + 1} غير صالحة`);
        const offer = entry;
        const supplierName = typeof offer.supplierName === 'string' ? offer.supplierName.trim() : '';
        const itemName = typeof offer.itemName === 'string' ? offer.itemName.trim() : '';
        const partNumber = typeof offer.partNumber === 'string' ? offer.partNumber.trim() : '';
        const price = Number(offer.price);
        const discountPercent = offer.discountPercent === undefined || offer.discountPercent === ''
            ? 0
            : Number(offer.discountPercent);
        const packQuantity = offer.packQuantity === undefined || offer.packQuantity === ''
            ? 1
            : Number(offer.packQuantity);
        const packUnit = typeof offer.packUnit === 'string' ? offer.packUnit.trim() : '';
        if (!supplierName || supplierName.length > 150 || !itemName || itemName.length > 250
            || partNumber.length > 100 || !Number.isFinite(price) || price < 0
            || !Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100
            || !Number.isFinite(packQuantity) || packQuantity <= 0 || packQuantity > 100000
            || packUnit.length > 40) {
            throw new Error(`تحقق من اسم المورد والصنف والسعر والخصم والكمية داخل العبوة في السطر ${index + 1}`);
        }
        const netUnitPrice = Math.round((price * (1 - discountPercent / 100) / packQuantity) * 100) / 100;
        return {
            supplierName,
            itemName,
            ...(partNumber ? { partNumber } : {}),
            price,
            discountPercent,
            packQuantity,
            ...(packUnit ? { packUnit } : {}),
            netUnitPrice,
            itemKey: (0, exports.supplierItemKey)(itemName, partNumber),
        };
    });
};
exports.normalizeSupplierPriceOffers = normalizeSupplierPriceOffers;
const compareSupplierPriceOffers = (offers) => {
    const grouped = new Map();
    for (const offer of offers) {
        const group = grouped.get(offer.itemKey) || [];
        group.push(offer);
        grouped.set(offer.itemKey, group);
    }
    return [...grouped.entries()].map(([itemKey, itemOffers]) => {
        const sortedOffers = [...itemOffers].sort((a, b) => a.netUnitPrice - b.netUnitPrice);
        const cheapest = sortedOffers[0];
        const highestPrice = Math.max(...sortedOffers.map((offer) => offer.netUnitPrice));
        const savingsPercent = highestPrice > 0
            ? Math.round(((highestPrice - cheapest.netUnitPrice) / highestPrice) * 10000) / 100
            : 0;
        return {
            itemKey,
            itemName: cheapest.itemName,
            offers: sortedOffers,
            cheapestSupplier: cheapest.supplierName,
            savingsPercent,
            savingsAmount: Math.round((highestPrice - cheapest.netUnitPrice) * 100) / 100,
        };
    }).sort((a, b) => a.itemName.localeCompare(b.itemName, 'ar'));
};
exports.compareSupplierPriceOffers = compareSupplierPriceOffers;
