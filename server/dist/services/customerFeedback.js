"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeRepairFeedback = void 0;
const normalizeRepairFeedback = (rating, comment) => {
    if (!Number.isInteger(rating) || typeof rating !== 'number' || rating < 1 || rating > 5) {
        return { error: 'التقييم يجب أن يكون رقمًا صحيحًا من 1 إلى 5' };
    }
    if (comment !== undefined && comment !== null && typeof comment !== 'string') {
        return { error: 'ملاحظة التقييم غير صالحة' };
    }
    const normalizedComment = typeof comment === 'string' ? comment.trim() : '';
    if (normalizedComment.length > 500)
        return { error: 'يجب ألا تتجاوز الملاحظة 500 حرف' };
    return { value: { rating, comment: normalizedComment || null } };
};
exports.normalizeRepairFeedback = normalizeRepairFeedback;
