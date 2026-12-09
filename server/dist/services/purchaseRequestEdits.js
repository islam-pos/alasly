"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizePurchaseRequestEditItems = void 0;
const toRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value
    : null;
const normalizePurchaseRequestEditItems = (value) => {
    if (!Array.isArray(value) || value.length === 0 || value.length > 100) {
        throw new Error('أضف صنفًا واحدًا على الأقل إلى الطلب، وبحد أقصى 100 صنف');
    }
    const items = value.map((rawEntry) => {
        const entry = toRecord(rawEntry);
        if (!entry)
            throw new Error('بيانات صنف طلب النواقص غير صالحة');
        const itemId = typeof entry.itemId === 'string' ? entry.itemId.trim() : '';
        const quantity = Number(entry.quantity);
        const estimatedPrice = Number(entry.estimatedPrice ?? 0);
        const notes = typeof entry.notes === 'string' ? entry.notes.trim().slice(0, 500) || null : null;
        if (!itemId || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10000
            || !Number.isFinite(estimatedPrice) || estimatedPrice < 0) {
            throw new Error('تحقق من الأصناف والكميات والأسعار التقديرية في الطلب');
        }
        return { itemId, quantity, estimatedPrice, notes };
    });
    if (new Set(items.map((item) => item.itemId)).size !== items.length) {
        throw new Error('لا تكرر الصنف نفسه في الطلب؛ اجمع الكمية في سطر واحد');
    }
    return items;
};
exports.normalizePurchaseRequestEditItems = normalizePurchaseRequestEditItems;
