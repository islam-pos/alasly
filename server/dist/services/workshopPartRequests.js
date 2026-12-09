"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeWorkshopPartRequestItems = void 0;
const toRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value
    : null;
const normalizeWorkshopPartRequestItems = (value) => {
    if (!Array.isArray(value) || value.length === 0 || value.length > 100) {
        throw new Error('أضف من صنفًا واحدًا إلى 100 صنف أو بند حر');
    }
    const items = value.map((rawEntry) => {
        const entry = toRecord(rawEntry);
        if (!entry)
            throw new Error('بيانات بند قطع الغيار غير صالحة');
        if (entry.itemId !== undefined && entry.itemId !== null && typeof entry.itemId !== 'string') {
            throw new Error('معرّف الصنف المخزني غير صالح');
        }
        const itemId = typeof entry.itemId === 'string' ? entry.itemId.trim() || null : null;
        const description = typeof entry.description === 'string' ? entry.description.trim().slice(0, 250) : '';
        const quantity = Number(entry.quantity);
        if ((!itemId && !description) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10000) {
            throw new Error('حدد صنفًا مخزنيًا أو وصف البند الحر، مع كمية صحيحة من 1 إلى 10000');
        }
        return { itemId, description, quantity };
    });
    const itemIds = items.map((item) => item.itemId).filter((itemId) => Boolean(itemId));
    if (new Set(itemIds).size !== itemIds.length) {
        throw new Error('لا تكرر الصنف نفسه في الطلب؛ اجمع الكمية في سطر واحد');
    }
    const customDescriptions = items
        .filter((item) => !item.itemId)
        .map((item) => item.description.toLocaleLowerCase());
    if (new Set(customDescriptions).size !== customDescriptions.length) {
        throw new Error('لا تكرر وصف البند الحر؛ اجمع الكمية في سطر واحد');
    }
    return items;
};
exports.normalizeWorkshopPartRequestItems = normalizeWorkshopPartRequestItems;
