const roundMoney = (amount: number) => Math.round((amount + Number.EPSILON) * 100) / 100;

export class ClearingValidationError extends Error {}
export class ClearingConflictError extends Error {}
export class ClearingNotFoundError extends Error {}

export const availableClearingBalance = (customerBalance: number, supplierBalance: number) => {
  if (!Number.isFinite(customerBalance) || !Number.isFinite(supplierBalance)) {
    throw new ClearingValidationError('أرصدة العميل أو المورد غير صالحة');
  }
  return roundMoney(Math.min(Math.max(0, customerBalance), Math.max(0, supplierBalance)));
};

export const validateClearingAmount = (
  requestedAmount: unknown,
  customerBalance: number,
  supplierBalance: number,
) => {
  const amount = typeof requestedAmount === 'number' || typeof requestedAmount === 'string'
    ? Number(requestedAmount)
    : Number.NaN;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ClearingValidationError('أدخل مبلغ مقاصة أكبر من صفر');
  }
  const roundedAmount = roundMoney(amount);
  if (Math.abs(amount - roundedAmount) > 0.000001) {
    throw new ClearingValidationError('مبلغ المقاصة يجب ألا يتجاوز منزلتين عشريتين');
  }
  const limit = availableClearingBalance(customerBalance, supplierBalance);
  if (limit <= 0) throw new ClearingValidationError('لا يوجد رصيد مدين ودائن قابل للمقاصة');
  if (roundedAmount > limit) {
    throw new ClearingValidationError(`أقصى مبلغ متاح للمقاصة هو ${limit.toFixed(2)} ج.م`);
  }
  return roundedAmount;
};
