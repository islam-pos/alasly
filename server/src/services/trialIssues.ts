export type TrialIssueInputLine = {
  itemId: string;
  quantity: number;
  unitPrice: number;
};

export type TrialIssueLineState = TrialIssueInputLine & {
  returnedQty: number;
};

export const parseTrialIssueLines = (value: unknown): TrialIssueInputLine[] | null => {
  if (!Array.isArray(value) || value.length === 0 || value.length > 100) return null;

  const lines: TrialIssueInputLine[] = [];
  const itemIds = new Set<string>();
  for (const rawLine of value) {
    if (!rawLine || typeof rawLine !== 'object' || Array.isArray(rawLine)) return null;
    const line = rawLine as Record<string, unknown>;
    const itemId = typeof line.itemId === 'string' ? line.itemId.trim() : '';
    const quantity = Number(line.quantity);
    const unitPrice = Number(line.unitPrice);
    if (
      !itemId
      || itemId.length > 100
      || itemIds.has(itemId)
      || !Number.isSafeInteger(quantity)
      || quantity < 1
      || quantity > 100000
      || !Number.isFinite(unitPrice)
      || unitPrice < 0
      || unitPrice > 1_000_000_000
    ) return null;
    itemIds.add(itemId);
    lines.push({ itemId, quantity, unitPrice });
  }
  return lines;
};

export const getTrialIssueInstalledItems = (lines: readonly TrialIssueLineState[]) =>
  lines
    .map(({ itemId, quantity, returnedQty, unitPrice }) => ({
      itemId,
      quantity: Math.max(0, quantity - returnedQty),
      unitPrice,
    }))
    .filter((line) => line.quantity > 0);

export const nextTrialIssueReturnedQuantity = (quantity: number, returnedQty: number) =>
  returnedQty < quantity ? returnedQty + 1 : null;
