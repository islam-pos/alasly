import type { Prisma } from '../lib/prisma-client';
import { supplierItemKey } from './supplierPriceComparison';

export type ShortageItemIdentity = {
  id?: string | null;
  itemName: string;
  partNumber?: string | null;
};

export type SupplierOfferSummary = {
  supplierName: string;
  itemName: string;
  partNumber?: string;
  netUnitPrice: number;
};

export const matchesShortageItem = (request: ShortageItemIdentity, item: ShortageItemIdentity) => {
  if (request.id) return request.id === item.id;
  if (request.partNumber && item.partNumber) {
    return supplierItemKey(request.itemName, request.partNumber)
      === supplierItemKey(item.itemName, item.partNumber);
  }
  return supplierItemKey(request.itemName) === supplierItemKey(item.itemName);
};

export const findCheapestSupplierOffer = (
  request: ShortageItemIdentity,
  offers: SupplierOfferSummary[],
) => {
  const matchingOffers = offers.filter((offer) => {
    if (request.partNumber && offer.partNumber) {
      return supplierItemKey(request.itemName, request.partNumber)
        === supplierItemKey(offer.itemName, offer.partNumber);
    }
    return supplierItemKey(request.itemName) === supplierItemKey(offer.itemName);
  });
  return matchingOffers.sort((left, right) => left.netUnitPrice - right.netUnitPrice)[0] || null;
};

export const markCustomerShortageRequestsReady = async (
  tx: Prisma.TransactionClient,
  input: {
    itemId: string;
    itemName: string;
    partNumber?: string | null;
    warehouseId: string;
    branchId?: string | null;
    purchaseInvoiceId: string;
  },
) => {
  const stock = await tx.stockBalance.findUnique({
    where: { itemId_warehouseId: { itemId: input.itemId, warehouseId: input.warehouseId } },
    select: { quantity: true, reservedQty: true },
  });
  let available = Math.max(0, (stock?.quantity || 0) - (stock?.reservedQty || 0));
  if (available === 0) return 0;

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
    if (!matchesShortageItem({
      id: request.itemId,
      itemName: request.itemName,
      partNumber: request.partNumber,
    }, {
      id: input.itemId,
      itemName: input.itemName,
      partNumber: input.partNumber,
    })) continue;
    if (request.requestedQuantity > available) continue;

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
