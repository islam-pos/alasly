"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nextTrialIssueReturnedQuantity = exports.getTrialIssueInstalledItems = exports.parseTrialIssueLines = void 0;
const parseTrialIssueLines = (value) => {
    if (!Array.isArray(value) || value.length === 0 || value.length > 100)
        return null;
    const lines = [];
    const itemIds = new Set();
    for (const rawLine of value) {
        if (!rawLine || typeof rawLine !== 'object' || Array.isArray(rawLine))
            return null;
        const line = rawLine;
        const itemId = typeof line.itemId === 'string' ? line.itemId.trim() : '';
        const quantity = Number(line.quantity);
        const unitPrice = Number(line.unitPrice);
        if (!itemId
            || itemId.length > 100
            || itemIds.has(itemId)
            || !Number.isSafeInteger(quantity)
            || quantity < 1
            || quantity > 100000
            || !Number.isFinite(unitPrice)
            || unitPrice < 0
            || unitPrice > 1_000_000_000)
            return null;
        itemIds.add(itemId);
        lines.push({ itemId, quantity, unitPrice });
    }
    return lines;
};
exports.parseTrialIssueLines = parseTrialIssueLines;
const getTrialIssueInstalledItems = (lines) => lines
    .map(({ itemId, quantity, returnedQty, unitPrice }) => ({
    itemId,
    quantity: Math.max(0, quantity - returnedQty),
    unitPrice,
}))
    .filter((line) => line.quantity > 0);
exports.getTrialIssueInstalledItems = getTrialIssueInstalledItems;
const nextTrialIssueReturnedQuantity = (quantity, returnedQty) => returnedQty < quantity ? returnedQty + 1 : null;
exports.nextTrialIssueReturnedQuantity = nextTrialIssueReturnedQuantity;
