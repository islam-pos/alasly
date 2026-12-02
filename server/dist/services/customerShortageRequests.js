"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.markCustomerShortageRequestsReady = exports.findCheapestSupplierOffer = exports.matchesShortageItem = void 0;
const supplierPriceComparison_1 = require("./supplierPriceComparison");
const matchesShortageItem = (request, item) => {
    if (request.id)
        return request.id === item.id;
    if (request.partNumber && item.partNumber) {
        return (0, supplierPriceComparison_1.supplierItemKey)(request.itemName, request.partNumber)
            === (0, supplierPriceComparison_1.supplierItemKey)(item.itemName, item.partNumber);
    }
    return (0, supplierPriceComparison_1.supplierItemKey)(request.itemName) === (0, supplierPriceComparison_1.supplierItemKey)(item.itemName);
};
exports.matchesShortageItem = matchesShortageItem;
const findCheapestSupplierOffer = (request, offers) => {
    const matchingOffers = offers.filter((offer) => {
        if (request.partNumber && offer.partNumber) {
            return (0, supplierPriceComparison_1.supplierItemKey)(request.itemName, request.partNumber)
                === (0, supplierPriceComparison_1.supplierItemKey)(offer.itemName, offer.partNumber);
        }
        return (0, supplierPriceComparison_1.supplierItemKey)(request.itemName) === (0, supplierPriceComparison_1.supplierItemKey)(offer.itemName);
    });
    return matchingOffers.sort((left, right) => left.netUnitPrice - right.netUnitPrice)[0] || null;
};
exports.findCheapestSupplierOffer = findCheapestSupplierOffer;
const markCustomerShortageRequestsReady = async (tx, input) => {
    const stock = await tx.stockBalance.findUnique({
        where: { itemId_warehouseId: { itemId: input.itemId, warehouseId: input.warehouseId } },
        select: { quantity: true, reservedQty: true },
    });
    let available = Math.max(0, (stock?.quantity || 0) - (stock?.reservedQty || 0));
    if (available === 0)
        return 0;
    const branchFilter = input.branchId
        ? { OR: [{ branchId: input.branchId }, { branchId: null }] }
        : { branchId: null };
    const requests = await tx.customerShortageRequest.findMany({
        where: {
            status: 'OPEN',
            warehouseId: input.warehouseId,
            AND: [
                { OR: [{ itemId: input.itemId }, { itemId: null }] },
                branchFilter,
            ],
        },
        orderBy: { createdAt: 'asc' },
        take: 5000,
    });
    let markedReady = 0;
    for (const request of requests) {
        if (!(0, exports.matchesShortageItem)({
            id: request.itemId,
            itemName: request.itemName,
            partNumber: request.partNumber,
        }, {
            id: input.itemId,
            itemName: input.itemName,
            partNumber: input.partNumber,
        }))
            continue;
        if (request.requestedQuantity > available)
            continue;
        const updated = await tx.customerShortageRequest.updateMany({
            where: { id: request.id, status: 'OPEN' },
            data: {
                itemId: input.itemId,
                status: 'READY_TO_CONTACT',
                readyAt: new Date(),
                stockArrivalInvoiceId: input.purchaseInvoiceId,
            },
        });
        if (updated.count === 1) {
            available -= request.requestedQuantity;
            markedReady += 1;
        }
    }
    return markedReady;
};
exports.markCustomerShortageRequestsReady = markCustomerShortageRequestsReady;
