"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateClearingAmount = exports.availableClearingBalance = exports.ClearingNotFoundError = exports.ClearingConflictError = exports.ClearingValidationError = void 0;
const roundMoney = (amount) => Math.round((amount + Number.EPSILON) * 100) / 100;
class ClearingValidationError extends Error {
}
exports.ClearingValidationError = ClearingValidationError;
class ClearingConflictError extends Error {
}
exports.ClearingConflictError = ClearingConflictError;
class ClearingNotFoundError extends Error {
}
exports.ClearingNotFoundError = ClearingNotFoundError;
const availableClearingBalance = (customerBalance, supplierBalance) => {
    if (!Number.isFinite(customerBalance) || !Number.isFinite(supplierBalance)) {
        throw new ClearingValidationError('أرصدة العميل أو المورد غير صالحة');
    }
    return roundMoney(Math.min(Math.max(0, customerBalance), Math.max(0, supplierBalance)));
};
exports.availableClearingBalance = availableClearingBalance;
const validateClearingAmount = (requestedAmount, customerBalance, supplierBalance) => {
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
    const limit = (0, exports.availableClearingBalance)(customerBalance, supplierBalance);
    if (limit <= 0)
        throw new ClearingValidationError('لا يوجد رصيد مدين ودائن قابل للمقاصة');
    if (roundedAmount > limit) {
        throw new ClearingValidationError(`أقصى مبلغ متاح للمقاصة هو ${limit.toFixed(2)} ج.م`);
    }
    return roundedAmount;
};
exports.validateClearingAmount = validateClearingAmount;
