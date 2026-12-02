"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.allocatePartnerProfit = void 0;
const allocatePartnerProfit = (profitAmount, partners) => {
    if (!Number.isFinite(profitAmount) || profitAmount <= 0) {
        throw new Error('أدخل مبلغ أرباح موجبًا للتوزيع');
    }
    if (partners.length === 0 || partners.some((partner) => !Number.isFinite(partner.sharePercent) || partner.sharePercent < 0)) {
        throw new Error('لا توجد نسب شراكة صالحة للتوزيع');
    }
    const totalShare = partners.reduce((sum, partner) => sum + partner.sharePercent, 0);
    if (Math.abs(totalShare - 100) > 0.01) {
        throw new Error('يجب أن يكون مجموع نسب الشراكة 100% قبل إعداد التوزيع');
    }
    const roundMoney = (amount) => Math.round((amount + Number.EPSILON) * 100) / 100;
    const eligiblePartners = partners.filter((partner) => partner.sharePercent > 0);
    const allocations = eligiblePartners.map((partner) => ({
        partnerId: partner.id,
        sharePercent: partner.sharePercent,
        amount: roundMoney((profitAmount * partner.sharePercent) / 100),
    }));
    const allocatedTotal = roundMoney(allocations.reduce((sum, allocation) => sum + allocation.amount, 0));
    const roundingDifference = roundMoney(profitAmount - allocatedTotal);
    if (roundingDifference !== 0 && allocations.length > 0) {
        allocations[allocations.length - 1].amount = roundMoney(allocations[allocations.length - 1].amount + roundingDifference);
    }
    return allocations;
};
exports.allocatePartnerProfit = allocatePartnerProfit;
