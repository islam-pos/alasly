type PurchaseInvoiceLine = {
  itemId: string;
  quantity: number;
  unitPrice: number;
  total: number;
};

type ExistingPurchaseReturnLine = {
  itemId: string;
  quantity: number;
};

type PurchaseReturnRequestLine = {
  itemId: string;
  quantity: number;
};

const roundMoney = (amount: number) => Math.round((amount + Number.EPSILON) * 100) / 100;

export const buildPurchaseReturnSnapshot = (input: {
  invoiceSubtotal: number;
  invoiceDiscount: number;
  invoiceTaxAmount: number;
  invoiceItems: PurchaseInvoiceLine[];
  existingReturns: ExistingPurchaseReturnLine[];
  requestedItems: PurchaseReturnRequestLine[];
}) => {
  if (!Array.isArray(input.requestedItems) || input.requestedItems.length === 0) {
    throw new Error('حدد صنفاً واحداً على الأقل لإرجاعه');
  }

  const requestedByItem = new Map<string, number>();
  for (const request of input.requestedItems) {
    if (
      typeof request.itemId !== 'string' || !request.itemId
      || !Number.isSafeInteger(request.quantity) || request.quantity <= 0
    ) {
      throw new Error('الصنف أو كمية المرتجع غير صالحة');
    }
    requestedByItem.set(request.itemId, (requestedByItem.get(request.itemId) || 0) + request.quantity);
  }

  const existingByItem = new Map<string, number>();
  for (const returned of input.existingReturns) {
    existingByItem.set(returned.itemId, (existingByItem.get(returned.itemId) || 0) + returned.quantity);
  }

  const grossLines: Array<{ itemId: string; quantity: number; unitPrice: number; grossTotal: number }> = [];
  for (const [itemId, requestedQuantity] of requestedByItem) {
    const sourceLines = input.invoiceItems.filter((line) => line.itemId === itemId);
    let alreadyReturned = existingByItem.get(itemId) || 0;
    let remainingToAllocate = requestedQuantity;

    for (const source of sourceLines) {
      const alreadyReturnedFromLine = Math.min(source.quantity, alreadyReturned);
      alreadyReturned -= alreadyReturnedFromLine;
      const available = source.quantity - alreadyReturnedFromLine;
      const quantity = Math.min(available, remainingToAllocate);
      if (quantity <= 0) continue;

      const sourceUnitPrice = source.quantity > 0 ? source.total / source.quantity : source.unitPrice;
      const grossTotal = roundMoney(sourceUnitPrice * quantity);
      grossLines.push({
        itemId,
        quantity,
        unitPrice: sourceUnitPrice,
        grossTotal,
      });
      remainingToAllocate -= quantity;
      if (remainingToAllocate === 0) break;
    }

    if (remainingToAllocate > 0) {
      throw new Error(`كمية المرتجع للصنف ${itemId} تتجاوز الكمية المتبقية في الفاتورة`);
    }
  }

  const grossSubtotal = roundMoney(grossLines.reduce((sum, line) => sum + line.grossTotal, 0));
  const discountRatio = input.invoiceSubtotal > 0
    ? Math.min(1, Math.max(0, input.invoiceDiscount / input.invoiceSubtotal))
    : 0;
  const taxRatio = input.invoiceSubtotal > 0
    ? input.invoiceTaxAmount / input.invoiceSubtotal
    : 0;
  const items = grossLines.map((line) => {
    const unitPrice = roundMoney(line.unitPrice * (1 - discountRatio));
    return {
      itemId: line.itemId,
      quantity: line.quantity,
      unitPrice,
      total: roundMoney(unitPrice * line.quantity),
    };
  });
  const subtotal = roundMoney(items.reduce((sum, item) => sum + item.total, 0));
  const taxAmount = roundMoney(grossSubtotal * taxRatio);

  return {
    items,
    subtotal,
    taxAmount,
    totalAmount: roundMoney(subtotal + taxAmount),
  };
};
