"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findItemByNormalizedName = exports.normalizeItemName = void 0;
const normalizeItemName = (value) => value
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[آأإ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase();
exports.normalizeItemName = normalizeItemName;
const findItemByNormalizedName = (items, name) => {
    const normalizedName = (0, exports.normalizeItemName)(name);
    return items.find((item) => (0, exports.normalizeItemName)(item.nameAr) === normalizedName);
};
exports.findItemByNormalizedName = findItemByNormalizedName;
