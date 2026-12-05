"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.calculatePayrollTotals = void 0;
const roundMoney = (amount) => Math.round((amount + Number.EPSILON) * 100) / 100;
const calculatePayrollTotals = ({ basicSalary, commissions, bonuses, deductions, }) => {
    const amounts = [basicSalary, commissions, bonuses, deductions];
    if (amounts.some((amount) => !Number.isFinite(amount) || amount < 0)) {
        throw new Error('مبالغ مسير الرواتب غير صالحة');
    }
    const roundedBasicSalary = roundMoney(basicSalary);
    const roundedCommissions = roundMoney(commissions);
    const roundedBonuses = roundMoney(bonuses);
    const roundedDeductions = roundMoney(deductions);
    const grossSalary = roundMoney(roundedBasicSalary + roundedCommissions + roundedBonuses);
    if (roundedDeductions > grossSalary) {
        throw new Error('إجمالي الخصومات يتجاوز إجمالي استحقاق الموظف');
    }
    return {
        basicSalary: roundedBasicSalary,
        commissions: roundedCommissions,
        bonuses: roundedBonuses,
        deductions: roundedDeductions,
        netSalary: roundMoney(grossSalary - roundedDeductions),
    };
};
exports.calculatePayrollTotals = calculatePayrollTotals;
