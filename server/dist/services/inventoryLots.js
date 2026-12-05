"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.restoreInventoryLots = exports.transferInventoryLots = exports.consumeInventoryLots = exports.receiveInventoryLot = exports.planInventoryLotAllocation = exports.parseLotExpiryDate = exports.planInventoryLotRestoration = void 0;
const node_crypto_1 = require("node:crypto");
const planInventoryLotRestoration = (allocations, alreadyRestored, quantity) => {
    if (!Number.isSafeInteger(quantity) || quantity <= 0)
        throw new Error('كمية إرجاع الدفعات غير صالحة');
    let remaining = quantity;
    const restored = [];
    const grouped = new Map();
    for (const allocation of allocations) {
        const existing = grouped.get(allocation.lotId);
        if (existing)
            existing.quantity += allocation.quantity;
        else
            grouped.set(allocation.lotId, { ...allocation });
    }
    for (const allocation of grouped.values()) {
        const available = allocation.quantity - (alreadyRestored.get(allocation.lotId) || 0);
        if (available <= 0)
            continue;
        const restoreQuantity = Math.min(remaining, available);
        restored.push({ ...allocation, quantity: restoreQuantity });
        remaining -= restoreQuantity;
        if (remaining === 0)
            break;
    }
    if (remaining > 0)
        throw new Error('كمية الإرجاع تتجاوز الكمية المصروفة من دفعات المخزون');
    return restored;
};
exports.planInventoryLotRestoration = planInventoryLotRestoration;
const startOfUtcDay = (date) => {
    const result = new Date(date);
    result.setUTCHours(0, 0, 0, 0);
    return result;
};
const parseLotExpiryDate = (value) => {
    if (value === undefined || value === null || value === '')
        return { valid: true, expiresAt: null };
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return { valid: false, expiresAt: null };
    }
    const expiresAt = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt.toISOString().slice(0, 10) !== value) {
        return { valid: false, expiresAt: null };
    }
    return { valid: true, expiresAt };
};
exports.parseLotExpiryDate = parseLotExpiryDate;
const planInventoryLotAllocation = (lots, quantity, at = new Date(), allowExpired = false) => {
    if (!Number.isSafeInteger(quantity) || quantity <= 0)
        throw new Error('كمية صرف الدفعات غير صالحة');
    const today = startOfUtcDay(at);
    const ordered = [...lots].sort((a, b) => {
        const expiryA = a.expiresAt?.getTime() ?? Number.POSITIVE_INFINITY;
        const expiryB = b.expiresAt?.getTime() ?? Number.POSITIVE_INFINITY;
        return expiryA - expiryB || a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);
    });
    const eligible = ordered.filter((lot) => allowExpired || !lot.expiresAt || lot.expiresAt >= today);
    const available = eligible.reduce((sum, lot) => sum + lot.remainingQuantity, 0);
    if (available < quantity) {
        const expiredQuantity = ordered
            .filter((lot) => lot.expiresAt && lot.expiresAt < today)
            .reduce((sum, lot) => sum + lot.remainingQuantity, 0);
        throw new Error(expiredQuantity > 0
            ? 'الكمية الصالحة غير كافية؛ توجد كمية منتهية الصلاحية يجب استبعادها'
            : 'رصيد دفعات المخزون غير كافٍ؛ راجع الجرد أو حركات المخزون');
    }
    let remaining = quantity;
    const allocations = [];
    for (const lot of eligible) {
        if (remaining === 0)
            break;
        const allocated = Math.min(remaining, lot.remainingQuantity);
        if (allocated <= 0)
            continue;
        allocations.push({
            lotId: lot.id,
            quantity: allocated,
            unitCost: lot.unitCost,
            expiresAt: lot.expiresAt,
        });
        remaining -= allocated;
    }
    return allocations;
};
exports.planInventoryLotAllocation = planInventoryLotAllocation;
const receiveInventoryLot = async (transaction, input) => {
    if (!Number.isSafeInteger(input.quantity) || input.quantity <= 0
        || !Number.isFinite(input.unitCost) || input.unitCost < 0
        || (input.expiresAt && Number.isNaN(input.expiresAt.getTime()))) {
        throw new Error('بيانات دفعة المخزون غير صالحة');
    }
    return transaction.inventoryLot.create({
        data: {
            itemId: input.itemId,
            warehouseId: input.warehouseId,
            sourceStockTransactionId: input.stockTransactionId,
            parentLotId: input.parentLotId || null,
            receivedQuantity: input.quantity,
            remainingQuantity: input.quantity,
            unitCost: input.unitCost,
            expiresAt: input.expiresAt || null,
        },
    });
};
exports.receiveInventoryLot = receiveInventoryLot;
const consumeInventoryLots = async (transaction, input) => {
    const lots = await transaction.inventoryLot.findMany({
        where: {
            itemId: input.itemId,
            warehouseId: input.warehouseId,
            remainingQuantity: { gt: 0 },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const allocations = (0, exports.planInventoryLotAllocation)(lots, input.quantity, input.at, input.allowExpired);
    for (const allocation of allocations) {
        const updated = await transaction.inventoryLot.updateMany({
            where: { id: allocation.lotId, remainingQuantity: { gte: allocation.quantity } },
            data: { remainingQuantity: { decrement: allocation.quantity } },
        });
        if (updated.count !== 1)
            throw new Error('تغير رصيد دفعة أثناء الصرف؛ أعد المحاولة');
        await transaction.inventoryLotAllocation.create({
            data: {
                id: (0, node_crypto_1.randomUUID)(),
                lotId: allocation.lotId,
                stockTransactionId: input.stockTransactionId,
                quantity: allocation.quantity,
            },
        });
    }
    return allocations;
};
exports.consumeInventoryLots = consumeInventoryLots;
const transferInventoryLots = async (transaction, input) => {
    for (const allocation of input.allocations) {
        await (0, exports.receiveInventoryLot)(transaction, {
            itemId: input.itemId,
            warehouseId: input.warehouseId,
            stockTransactionId: input.stockTransactionId,
            parentLotId: allocation.lotId,
            quantity: allocation.quantity,
            unitCost: allocation.unitCost,
            expiresAt: allocation.expiresAt,
        });
    }
};
exports.transferInventoryLots = transferInventoryLots;
const restoreInventoryLots = async (transaction, input) => {
    const allocations = await transaction.inventoryLotAllocation.findMany({
        where: {
            stockTransaction: {
                itemId: input.itemId,
                referenceType: input.sourceReferenceType,
                referenceId: input.sourceReferenceId,
                type: input.sourceTransactionType,
            },
        },
        include: { lot: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    if (!allocations.length) {
        return (0, exports.receiveInventoryLot)(transaction, {
            itemId: input.itemId,
            warehouseId: input.warehouseId,
            stockTransactionId: input.stockTransactionId,
            quantity: input.quantity,
            unitCost: input.fallbackUnitCost,
        });
    }
    const lotIds = [...new Set(allocations.map(({ lotId }) => lotId))];
    const priorReturns = await transaction.inventoryLot.findMany({
        where: {
            parentLotId: { in: lotIds },
            sourceStockTransaction: { is: { type: input.returnTransactionType } },
        },
        select: { parentLotId: true, receivedQuantity: true },
    });
    const alreadyRestored = new Map();
    for (const returnedLot of priorReturns) {
        if (returnedLot.parentLotId) {
            alreadyRestored.set(returnedLot.parentLotId, (alreadyRestored.get(returnedLot.parentLotId) || 0) + returnedLot.receivedQuantity);
        }
    }
    const planned = (0, exports.planInventoryLotRestoration)(allocations.map(({ lotId, quantity, lot }) => ({
        lotId,
        quantity,
        unitCost: lot.unitCost,
        expiresAt: lot.expiresAt,
    })), alreadyRestored, input.quantity);
    for (const allocation of planned) {
        await (0, exports.receiveInventoryLot)(transaction, {
            itemId: input.itemId,
            warehouseId: input.warehouseId,
            stockTransactionId: input.stockTransactionId,
            parentLotId: allocation.lotId,
            quantity: allocation.quantity,
            unitCost: allocation.unitCost,
            expiresAt: allocation.expiresAt,
        });
    }
};
exports.restoreInventoryLots = restoreInventoryLots;
