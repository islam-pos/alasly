"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.calculateLocalSellingPrice = exports.parseExchangeRateInput = exports.isValidCurrencyCode = exports.normalizeCurrencyCode = void 0;
const normalizeCurrencyCode = (value) => typeof value === 'string' ? value.trim().toUpperCase() : '';
exports.normalizeCurrencyCode = normalizeCurrencyCode;
const isValidCurrencyCode = (value) => /^[A-Z]{3}$/.test((0, exports.normalizeCurrencyCode)(value));
exports.isValidCurrencyCode = isValidCurrencyCode;
const parseExchangeRateInput = (input) => {
    const currencyCode = (0, exports.normalizeCurrencyCode)(input.currencyCode);
    const globalRate = Number(input.globalRate);
    const addedMargin = input.addedMargin === undefined ? 0 : Number(input.addedMargin);
    const roundTo = input.roundTo === undefined ? 5 : Number(input.roundTo);
    if (!(0, exports.isValidCurrencyCode)(currencyCode)
        || !Number.isFinite(globalRate) || globalRate <= 0 || globalRate > 1_000_000
        || !Number.isFinite(addedMargin) || addedMargin < 0 || addedMargin > 1_000_000
        || globalRate + addedMargin <= 0
        || !Number.isFinite(roundTo) || roundTo < 0 || roundTo > 100_000)
        return null;
    return { currencyCode, globalRate, addedMargin, roundTo };
};
exports.parseExchangeRateInput = parseExchangeRateInput;
const calculateLocalSellingPrice = (foreignPrice, rate, profitMarginPct) => {
    if (!Number.isFinite(foreignPrice) || foreignPrice < 0
        || !Number.isFinite(profitMarginPct) || profitMarginPct < 0 || profitMarginPct > 10_000
        || !Number.isFinite(rate.globalRate) || rate.globalRate <= 0
        || !Number.isFinite(rate.addedMargin) || rate.addedMargin < 0
        || !Number.isFinite(rate.roundTo) || rate.roundTo < 0)
        throw new Error('بيانات التسعير بالعملة الأجنبية غير صالحة');
    const rawPrice = foreignPrice * (rate.globalRate + rate.addedMargin) * (1 + profitMarginPct / 100);
    if (!Number.isFinite(rawPrice) || rawPrice > 1_000_000_000) {
        throw new Error('سعر البيع المحسوب يتجاوز الحد المسموح');
    }
    if (rate.roundTo === 0)
        return Math.ceil(rawPrice * 100) / 100;
    return Math.ceil((rawPrice - Number.EPSILON) / rate.roundTo) * rate.roundTo;
};
exports.calculateLocalSellingPrice = calculateLocalSellingPrice;
