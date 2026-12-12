"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getNextItemSku = void 0;
const getNextItemSku = (existingSkus) => {
    const highestNumber = existingSkus.reduce((highest, value) => {
        const match = /^(?:SKU-)?(\d+)$/i.exec(value.trim());
        if (!match)
            return highest;
        return Math.max(highest, Number(match[1]));
    }, 0);
    return `SKU-${String(highestNumber + 1).padStart(4, '0')}`;
};
exports.getNextItemSku = getNextItemSku;
