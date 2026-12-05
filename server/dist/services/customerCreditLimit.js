"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertCustomerCreditAvailable = void 0;
const assertCustomerCreditAvailable = (currentBalance, creditLimit, additionalCredit) => {
    if (![currentBalance, creditLimit, additionalCredit].every(Number.isFinite) || additionalCredit < 0) {
        throw new Error('بيانات الحد الائتماني غير صالحة');
    }
    if (creditLimit <= 0)
        return;
    const projectedBalance = Math.round((currentBalance + additionalCredit + Number.EPSILON) * 100) / 100;
    if (projectedBalance > creditLimit) {
        throw new Error(`تجاوز البيع الآجل الحد الائتماني للعميل (${creditLimit.toFixed(2)} ج.م)`);
    }
};
exports.assertCustomerCreditAvailable = assertCustomerCreditAvailable;
