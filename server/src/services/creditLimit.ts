const MAX_CREDIT_LIMIT = Number.MAX_SAFE_INTEGER / 100;

export const parseCreditLimit = (value: unknown): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MAX_CREDIT_LIMIT) {
    return null;
  }
  return Math.round(value * 100) / 100;
};
