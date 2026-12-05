const MAX_ITEM_PRICE = 1_000_000_000;

export const parseItemPriceTier = (value: unknown): number | null => {
  if (value === undefined || value === null || value === '') return 0;
  const price = typeof value === 'number' || typeof value === 'string' ? Number(value) : Number.NaN;
  return Number.isFinite(price) && price >= 0 && price <= MAX_ITEM_PRICE ? price : null;
};
