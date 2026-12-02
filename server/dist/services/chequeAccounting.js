"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getChequeReversalLines = exports.getChequePostingLines = void 0;
const getChequePostingLines = (direction, amount, partnerId) => direction === 'RECEIVED'
    ? [
        { accountCode: '1020', debit: amount, label: 'تحصيل شيك بالبنك' },
        {
            accountCode: '1100',
            credit: amount,
            label: 'تحصيل من العميل',
            ...(partnerId ? { partnerType: 'CUSTOMER', partnerId } : {}),
        },
    ]
    : [
        {
            accountCode: '2000',
            debit: amount,
            label: 'سداد للمورد',
            ...(partnerId ? { partnerType: 'SUPPLIER', partnerId } : {}),
        },
        { accountCode: '1020', credit: amount, label: 'صرف شيك من البنك' },
    ];
exports.getChequePostingLines = getChequePostingLines;
const getChequeReversalLines = (direction, amount, partnerId) => direction === 'RECEIVED'
    ? [
        {
            accountCode: '1100',
            debit: amount,
            label: 'إعادة مديونية العميل',
            ...(partnerId ? { partnerType: 'CUSTOMER', partnerId } : {}),
        },
        { accountCode: '1020', credit: amount, label: 'عكس تحصيل الشيك من البنك' },
    ]
    : [
        { accountCode: '1020', debit: amount, label: 'استرداد مبلغ الشيك من البنك' },
        {
            accountCode: '2000',
            credit: amount,
            label: 'إعادة مديونية المورد',
            ...(partnerId ? { partnerType: 'SUPPLIER', partnerId } : {}),
        },
    ];
exports.getChequeReversalLines = getChequeReversalLines;
