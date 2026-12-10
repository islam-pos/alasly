type ReturnItem = {
  itemId: string;
  warehouseId?: string | null;
  quantity: number;
  unitPrice: number;
  total: number;
  costPrice: number;
};

type RepairPartIssue = {
  itemId: string | null;
  usedQty: number;
  warehouseId: string | null;
};

type ExistingReturnItem = {
  itemId: string;
  quantity: number;
};

const roundMoney = (amount: number) => Math.round((amount + Number.EPSILON) * 100) / 100;

export const allocateSalesReturnWarehouses = (input: {
  items: ReturnItem[];
  repairParts: RepairPartIssue[];
  existingReturns: ExistingReturnItem[];
  fallbackWarehouseId: string | null;
}) => {
  const sourceLinesByItem = new Map<string, Array<{ remainingQuantity: number; warehouseId: string | null }>>();
  for (const part of input.repairParts) {
    if (!part.itemId || part.usedQty <= 0) continue;
    const sourceLines = sourceLinesByItem.get(part.itemId) || [];
    sourceLines.push({ remainingQuantity: part.usedQty, warehouseId: part.warehouseId });
    sourceLinesByItem.set(part.itemId, sourceLines);
  }

  const priorReturnsByItem = new Map<string, number>();
  for (const returned of input.existingReturns) {
    priorReturnsByItem.set(
      returned.itemId,
      (priorReturnsByItem.get(returned.itemId) || 0) + returned.quantity,
    );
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
    if (item.warehouseId) return [{ ...item, warehouseId: item.warehouseId }];

    const sourceLines = sourceLinesByItem.get(item.itemId);
    if (!sourceLines?.length) {
      if (!input.fallbackWarehouseId) {
        throw new Error('لا يوجد مستودع صرف مسجل للصنف لإعادة القطعة إليه');
      }
      return [{ ...item, warehouseId: input.fallbackWarehouseId }];
    }

    let remainingQuantity = item.quantity;
    let remainingTotal = item.total;
    const allocations: Array<ReturnItem & { warehouseId: string }> = [];
    for (const sourceLine of sourceLines) {
      const quantity = Math.min(sourceLine.remainingQuantity, remainingQuantity);
      if (quantity <= 0) continue;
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
      if (remainingQuantity === 0) break;
    }

    if (remainingQuantity > 0) {
      throw new Error(`تعذر تحديد مستودع الصرف الأصلي للصنف ${item.itemId}`);
    }
    return allocations;
  });
};
