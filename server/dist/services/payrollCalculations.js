"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.calculateAdvanceRepayments = exports.calculatePayrollWithAdjustment = exports.calculatePayrollTotals = void 0;
const roundMoney = (amount) => Math.round((amount + Number.EPSILON) * 100) / 100;
const calculatePayrollTotals = ({ basicSalary, commissions, bonuses, deductions, advances = 0, }) => {
    const amounts = [basicSalary, commissions, bonuses, deductions, advances];
    if (amounts.some((amount) => !Number.isFinite(amount) || amount < 0)) {
        throw new Error('مبالغ مسير الرواتب غير صالحة');
    }
    const roundedBasicSalary = roundMoney(basicSalary);
    const roundedCommissions = roundMoney(commissions);
    const roundedBonuses = roundMoney(bonuses);
    const roundedDeductions = roundMoney(deductions);
    const roundedAdvances = roundMoney(advances);
    const grossSalary = roundMoney(roundedBasicSalary + roundedCommissions + roundedBonuses);
    if (roundMoney(roundedDeductions + roundedAdvances) > grossSalary) {
        throw new Error('إجمالي الخصومات يتجاوز إجمالي استحقاق الموظف');
    }
    return {
        basicSalary: roundedBasicSalary,
        commissions: roundedCommissions,
        bonuses: roundedBonuses,
        deductions: roundedDeductions,
        advances: roundedAdvances,
        netSalary: roundMoney(grossSalary - roundedDeductions - roundedAdvances),
    };
};
exports.calculatePayrollTotals = calculatePayrollTotals;
const calculatePayrollWithAdjustment = (payroll, type, amount) => {
    if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error('مبلغ التعديل غير صالح');
    }
    return (0, exports.calculatePayrollTotals)({
        basicSalary: payroll.basicSalary,
        commissions: payroll.commissions,
        bonuses: payroll.allowances + (type === 'BONUS' ? amount : 0),
        deductions: payroll.deductions + (type === 'DEDUCTION' ? amount : 0),
        advances: payroll.advances,
    });
};
exports.calculatePayrollWithAdjustment = calculatePayrollWithAdjustment;
const calculateAdvanceRepayments = (advances, availableAmount) => {
    if (!Number.isFinite(availableAmount) || availableAmount < 0) {
        throw new Error('المبلغ المتاح لخصم السلف غير صالح');
    }
    const repayments = [];
    let remainingAvailable = roundMoney(availableAmount);
    for (const advance of advances) {
        if (!Number.isFinite(advance.remainingAmount) || advance.remainingAmount <= 0
            || !Number.isFinite(advance.installmentAmount) || advance.installmentAmount <= 0) {
            throw new Error('بيانات قسط السلفة غير صالحة');
        }
        if (remainingAvailable <= 0)
            break;
        const amount = roundMoney(Math.min(advance.remainingAmount, advance.installmentAmount, remainingAvailable));
        if (amount <= 0)
            continue;
        repayments.push({ advanceId: advance.id, amount });
        remainingAvailable = roundMoney(remainingAvailable - amount);
    }
    return {
        repayments,
        total: roundMoney(repayments.reduce((sum, repayment) => sum + repayment.amount, 0)),
    };
};
exports.calculateAdvanceRepayments = calculateAdvanceRepayments;
