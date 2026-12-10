"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const payrollCalculations_1 = require("./payrollCalculations");
(0, node_test_1.default)('payroll totals include monthly bonuses and deductions to piastres', () => {
    strict_1.default.deepEqual((0, payrollCalculations_1.calculatePayrollTotals)({
        basicSalary: 4250.255,
        commissions: 300,
        bonuses: 125.25,
        deductions: 75.5,
        advances: 100,
    }), {
        basicSalary: 4250.26,
        commissions: 300,
        bonuses: 125.25,
        deductions: 75.5,
        advances: 100,
        netSalary: 4500.01,
    });
});
(0, node_test_1.default)('payroll totals reject deductions greater than gross pay', () => {
    strict_1.default.throws(() => (0, payrollCalculations_1.calculatePayrollTotals)({
        basicSalary: 100,
        commissions: 0,
        bonuses: 10,
        deductions: 110.01,
    }), /يتجاوز إجمالي استحقاق الموظف/);
});
(0, node_test_1.default)('payroll amounts are rounded before calculating the net total', () => {
    strict_1.default.deepEqual((0, payrollCalculations_1.calculatePayrollTotals)({
        basicSalary: 0.004,
        commissions: 0.004,
        bonuses: 0.004,
        deductions: 0,
    }), {
        basicSalary: 0,
        commissions: 0,
        bonuses: 0,
        deductions: 0,
        advances: 0,
        netSalary: 0,
    });
});
(0, node_test_1.default)('salary bonuses update allowances and net salary on an existing payroll', () => {
    strict_1.default.deepEqual((0, payrollCalculations_1.calculatePayrollWithAdjustment)({
        basicSalary: 4000,
        commissions: 200,
        allowances: 100,
        deductions: 50,
        advances: 0,
    }, 'BONUS', 250), {
        basicSalary: 4000,
        commissions: 200,
        bonuses: 350,
        deductions: 50,
        advances: 0,
        netSalary: 4500,
    });
});
(0, node_test_1.default)('salary deductions update payroll totals and cannot exceed earnings', () => {
    const payroll = {
        basicSalary: 4000,
        commissions: 200,
        allowances: 100,
        deductions: 50,
        advances: 0,
    };
    strict_1.default.deepEqual((0, payrollCalculations_1.calculatePayrollWithAdjustment)(payroll, 'DEDUCTION', 200), {
        basicSalary: 4000,
        commissions: 200,
        bonuses: 100,
        deductions: 250,
        advances: 0,
        netSalary: 4050,
    });
    strict_1.default.throws(() => (0, payrollCalculations_1.calculatePayrollWithAdjustment)(payroll, 'DEDUCTION', 5000), /يتجاوز إجمالي استحقاق الموظف/);
});
(0, node_test_1.default)('advance installments are capped by the balance, installment, and available net pay', () => {
    strict_1.default.deepEqual((0, payrollCalculations_1.calculateAdvanceRepayments)([
        { id: 'first', remainingAmount: 125.25, installmentAmount: 100 },
        { id: 'second', remainingAmount: 300, installmentAmount: 150 },
    ], 180), {
        repayments: [
            { advanceId: 'first', amount: 100 },
            { advanceId: 'second', amount: 80 },
        ],
        total: 180,
    });
});
(0, node_test_1.default)('advance installments settle the final balance without creating negative available pay', () => {
    strict_1.default.deepEqual((0, payrollCalculations_1.calculateAdvanceRepayments)([
        { id: 'last', remainingAmount: 40.55, installmentAmount: 100 },
    ], 20.25), {
        repayments: [{ advanceId: 'last', amount: 20.25 }],
        total: 20.25,
    });
});
