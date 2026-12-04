import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPurchaseReturnSnapshot } from '../src/services/purchaseReturns';

test('returns only remaining purchase quantity using the discounted source price', () => {
  const snapshot = buildPurchaseReturnSnapshot({
    invoiceSubtotal: 300,
    invoiceDiscount: 30,
    invoiceTaxAmount: 0,
    invoiceItems: [{ itemId: 'item-1', quantity: 3, unitPrice: 100, total: 300 }],
    existingReturns: [{ itemId: 'item-1', quantity: 1 }],
    requestedItems: [{ itemId: 'item-1', quantity: 1 }],
  });

  assert.deepEqual(snapshot, {
    items: [{ itemId: 'item-1', quantity: 1, unitPrice: 90, total: 90 }],
    subtotal: 90,
    taxAmount: 0,
    totalAmount: 90,
  });
});

test('rejects purchase return quantities that exceed the unreturned invoice quantity', () => {
  assert.throws(() => buildPurchaseReturnSnapshot({
    invoiceSubtotal: 100,
    invoiceDiscount: 0,
    invoiceTaxAmount: 0,
    invoiceItems: [{ itemId: 'item-1', quantity: 2, unitPrice: 50, total: 100 }],
    existingReturns: [{ itemId: 'item-1', quantity: 1 }],
    requestedItems: [{ itemId: 'item-1', quantity: 2 }],
  }), /تتجاوز الكمية المتبقية/);
});

test('rejects items and quantities that are not valid for a purchase return', () => {
  assert.throws(() => buildPurchaseReturnSnapshot({
    invoiceSubtotal: 50,
    invoiceDiscount: 0,
    invoiceTaxAmount: 0,
    invoiceItems: [{ itemId: 'item-1', quantity: 1, unitPrice: 50, total: 50 }],
    existingReturns: [],
    requestedItems: [{ itemId: 'missing-item', quantity: 1 }],
  }), /تتجاوز الكمية المتبقية/);

  assert.throws(() => buildPurchaseReturnSnapshot({
    invoiceSubtotal: 50,
    invoiceDiscount: 0,
    invoiceTaxAmount: 0,
    invoiceItems: [{ itemId: 'item-1', quantity: 1, unitPrice: 50, total: 50 }],
    existingReturns: [],
    requestedItems: [{ itemId: 'item-1', quantity: 0 }],
  }), /كمية المرتجع غير صالحة/);
});
