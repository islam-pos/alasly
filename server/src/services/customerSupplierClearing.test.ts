import assert from 'node:assert/strict';
import test from 'node:test';
import { availableClearingBalance, validateClearingAmount } from './customerSupplierClearing';

test('clearing limit is the smaller positive partner balance', () => {
  assert.equal(availableClearingBalance(125.5, 80), 80);
  assert.equal(availableClearingBalance(-10, 80), 0);
});

test('clearing accepts exact amounts up to the available balance', () => {
  assert.equal(validateClearingAmount('80.00', 125.5, 80), 80);
});

test('clearing rejects zero, invalid precision, and amounts over either balance', () => {
  assert.throws(() => validateClearingAmount('', 100, 100), /أدخل مبلغ مقاصة/);
  assert.throws(() => validateClearingAmount(1.005, 100, 100), /منزلتين عشريتين/);
  assert.throws(() => validateClearingAmount(80.01, 125.5, 80), /أقصى مبلغ/);
  assert.throws(() => validateClearingAmount(1, 0, 80), /لا يوجد رصيد/);
});
