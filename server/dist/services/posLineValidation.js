"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isValidPosLines = exports.isValidPosLine = void 0;
const isValidPosLine = (line) => {
    if (!line || typeof line !== 'object' || Array.isArray(line))
        return false;
    const candidate = line;
    const quantity = Number(candidate.quantity);
    const unitPrice = Number(candidate.unitPrice);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || !Number.isFinite(unitPrice) || unitPrice < 0) {
        return false;
    }
    if (typeof candidate.itemId === 'string')
        return candidate.itemId.trim().length > 0;
    return candidate.itemId === null
        && candidate.itemType === 'LABOR'
        && typeof candidate.description === 'string'
        && candidate.description.trim().length > 0
        && candidate.description.trim().length <= 250;
};
exports.isValidPosLine = isValidPosLine;
const isValidPosLines = (lines) => Array.isArray(lines)
    && lines.length > 0
    && lines.length <= 500
    && lines.every(exports.isValidPosLine);
exports.isValidPosLines = isValidPosLines;
