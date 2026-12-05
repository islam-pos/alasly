import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePayrollTotals } from './payrollCalculations';

test('payroll totals include monthly bonuses and deductions to piastres', () => {
  assert.deepEqual(calculatePayrollTotals({
    basicSalary: 4250.255,
    commissions: 300,
    bonuses: 125.25,
    deductions: 75.5,
  }), {
    basicSalary: 4250.26,
    commissions: 300,
    bonuses: 125.25,
    deductions: 75.5,
    netSalary: 4600.01,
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
    netSalary: 0,
  });
});
