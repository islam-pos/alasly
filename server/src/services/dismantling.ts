export type DismantlingItemInput = {
  itemId: string;
  quantity: number;
  estimatedUnitSellPrice: number;
};

export type DismantlingItemAllocation = DismantlingItemInput & {
  allocatedCost: number;
  unitCost: number;
};

export const allocateDismantlingCost = (
  totalCost: number,
  items: DismantlingItemInput[],
): DismantlingItemAllocation[] => {
  if (!Number.isFinite(totalCost) || totalCost <= 0 || !items.length) {
    throw new Error('تكلفة الشراء أو القطع الناتجة غير صالحة');
  }
  const seenItems = new Set<string>();
  for (const item of items) {
    if (
      !item.itemId
      || seenItems.has(item.itemId)
      || !Number.isSafeInteger(item.quantity)
      || item.quantity <= 0
      || !Number.isFinite(item.estimatedUnitSellPrice)
      || item.estimatedUnitSellPrice < 0
    ) {
      throw new Error('بيانات القطع الناتجة غير صالحة');
    }
    seenItems.add(item.itemId);
  }

  const totalCents = Math.round(totalCost * 100);
  const weights = items.map((item) => item.quantity * item.estimatedUnitSellPrice);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0 || !Number.isFinite(totalWeight) || totalWeight <= 0) {
    throw new Error('يجب إدخال قيمة بيع تقديرية موجبة لقطعة واحدة على الأقل');
  }

  let allocatedCents = 0;
  let cumulativeWeight = 0;
  return items.map((item, index) => {
    cumulativeWeight += weights[index];
    const cents = index === items.length - 1
      ? totalCents - allocatedCents
      : Math.round(totalCents * cumulativeWeight / totalWeight) - allocatedCents;
    allocatedCents += cents;
    const allocatedCost = cents / 100;
    return {
      ...item,
      allocatedCost,
      unitCost: allocatedCost / item.quantity,
    };
  });
};
