"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.allocateSalesReturnWarehouses = void 0;
const roundMoney = (amount) => Math.round((amount + Number.EPSILON) * 100) / 100;
const allocateSalesReturnWarehouses = (input) => {
    const sourceLinesByItem = new Map();
    for (const part of input.repairParts) {
        if (!part.itemId || part.usedQty <= 0)
            continue;
        const sourceLines = sourceLinesByItem.get(part.itemId) || [];
        sourceLines.push({ remainingQuantity: part.usedQty, warehouseId: part.warehouseId });
        sourceLinesByItem.set(part.itemId, sourceLines);
    }
    const priorReturnsByItem = new Map();
    for (const returned of input.existingReturns) {
        priorReturnsByItem.set(returned.itemId, (priorReturnsByItem.get(returned.itemId) || 0) + returned.quantity);
    }
    for (const [itemId, sourceLines] of sourceLinesByItem) {
        let remainingPriorReturns = priorReturnsByItem.get(itemId) || 0;
        for (const sourceLine of sourceLines) {
            const alreadyReturned = Math.min(sourceLine.remainingQuantity, remainingPriorReturns);
            sourceLine.remainingQuantity -= alreadyReturned;
            remainingPriorReturns -= alreadyReturned;
        }
    }
    return input.items.flatMap((item) => {
        if (item.warehouseId)
            return [{ ...item, warehouseId: item.warehouseId }];
        const sourceLines = sourceLinesByItem.get(item.itemId);
        if (!sourceLines?.length) {
            if (!input.fallbackWarehouseId) {
                throw new Error('لا يوجد مستودع صرف مسجل للصنف لإعادة القطعة إليه');
            }
            return [{ ...item, warehouseId: input.fallbackWarehouseId }];
        }
        let remainingQuantity = item.quantity;
        let remainingTotal = item.total;
        const allocations = [];
        for (const sourceLine of sourceLines) {
            const quantity = Math.min(sourceLine.remainingQuantity, remainingQuantity);
            if (quantity <= 0)
                continue;
            const warehouseId = sourceLine.warehouseId || input.fallbackWarehouseId;
            if (!warehouseId) {
                throw new Error('لا يوجد مستودع صرف مسجل للصنف لإعادة القطعة إليه');
            }
            const total = quantity === remainingQuantity
                ? remainingTotal
                : roundMoney((item.total / item.quantity) * quantity);
            allocations.push({
                ...item,
                quantity,
                total,
                warehouseId,
            });
            sourceLine.remainingQuantity -= quantity;
            remainingQuantity -= quantity;
            remainingTotal = roundMoney(remainingTotal - total);
            if (remainingQuantity === 0)
                break;
        }
        if (remainingQuantity > 0) {
            throw new Error(`تعذر تحديد مستودع الصرف الأصلي للصنف ${item.itemId}`);
        }
        return allocations;
    });
};
exports.allocateSalesReturnWarehouses = allocateSalesReturnWarehouses;
