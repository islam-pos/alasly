import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAdvanceRepayments,
  calculatePayrollTotals,
  calculatePayrollWithAdjustment,
} from './payrollCalculations';

test('payroll totals include monthly bonuses and deductions to piastres', () => {
  assert.deepEqual(calculatePayrollTotals({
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

test('payroll totals reject deductions greater than gross pay', () => {
  assert.throws(() => calculatePayrollTotals({
    basicSalary: 100,
    commissions: 0,
    bonuses: 10,
    deductions: 110.01,
  }), /يتجاوز إجمالي استحقاق الموظف/);
});

test('payroll amounts are rounded before calculating the net total', () => {
  assert.deepEqual(calculatePayrollTotals({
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

test('salary bonuses update allowances and net salary on an existing payroll', () => {
  assert.deepEqual(calculatePayrollWithAdjustment({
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

test('salary deductions update payroll totals and cannot exceed earnings', () => {
  const payroll = {
    basicSalary: 4000,
    commissions: 200,
    allowances: 100,
    deductions: 50,
    advances: 0,
  };
  assert.deepEqual(calculatePayrollWithAdjustment(payroll, 'DEDUCTION', 200), {
    basicSalary: 4000,
    commissions: 200,
    bonuses: 100,
    deductions: 250,
    advances: 0,
    netSalary: 4050,
  });
  assert.throws(() => calculatePayrollWithAdjustment(payroll, 'DEDUCTION', 5000), /يتجاوز إجمالي استحقاق الموظف/);
});

test('advance installments are capped by the balance, installment, and available net pay', () => {
  assert.deepEqual(calculateAdvanceRepayments([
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

test('advance installments settle the final balance without creating negative available pay', () => {
  assert.deepEqual(calculateAdvanceRepayments([
    { id: 'last', remainingAmount: 40.55, installmentAmount: 100 },
  ], 20.25), {
    repayments: [{ advanceId: 'last', amount: 20.25 }],
    total: 20.25,
  });
});
