import assert from 'node:assert/strict';
import test from 'node:test';
import { calculatePosPaymentAllocation } from './posPaymentAllocation';

test('allocates cash, card, and InstaPay while leaving the unpaid remainder as credit', () => {
  assert.deepEqual(calculatePosPaymentAllocation({
    grandTotal: 1000,
    paymentMethod: 'SPLIT',
    cashPaid: 200,
    cardPaid: 300,
    bankPaid: 150,
  }), {
    cash: 200,
    card: 300,
    bank: 150,
    paid: 650,
    remainingAmount: 350,
  });
});

test('rounds split tenders to piastres', () => {
  assert.deepEqual(calculatePosPaymentAllocation({
    grandTotal: 10,
    paymentMethod: 'SPLIT',
    cashPaid: 1.006,
    cardPaid: 8.994,
  }), {
    cash: 1.01,
    card: 8.99,
    bank: 0,
    paid: 10,
    remainingAmount: 0,
  });
});

test('rejects invalid tender values and overpayment', () => {
  assert.equal(calculatePosPaymentAllocation({
    grandTotal: 100,
    paymentMethod: 'SPLIT',
    cashPaid: -1,
  }), null);
  assert.equal(calculatePosPaymentAllocation({
    grandTotal: 100,
    paymentMethod: 'SPLIT',
    cashPaid: 60,
    cardPaid: 30,
    bankPaid: 10.01,
  }), null);
});

test('allocates single-method and credit checkouts consistently', () => {
  assert.deepEqual(calculatePosPaymentAllocation({ grandTotal: 75.5, paymentMethod: 'CASH' }), {
    cash: 75.5,
    card: 0,
    bank: 0,
    paid: 75.5,
    remainingAmount: 0,
  });
  assert.deepEqual(calculatePosPaymentAllocation({ grandTotal: 75.5, paymentMethod: 'CREDIT' }), {
    cash: 0,
    card: 0,
    bank: 0,
    paid: 0,
    remainingAmount: 75.5,
  });
});
