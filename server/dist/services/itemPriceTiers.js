"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseItemPriceTier = void 0;
const MAX_ITEM_PRICE = 1_000_000_000;
const parseItemPriceTier = (value) => {
    if (value === undefined || value === null || value === '')
        return 0;
    const price = typeof value === 'number' || typeof value === 'string' ? Number(value) : Number.NaN;
    return Number.isFinite(price) && price >= 0 && price <= MAX_ITEM_PRICE ? price : null;
};
exports.parseItemPriceTier = parseItemPriceTier;
