import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canPayPosQuickPurchaseCash,
  canSeePosSupplierOffers,
  canUsePosQuickPurchase,
} from './posQuickPurchaseAccess';

test('quick purchase is unavailable to POS-only cashiers', () => {
  assert.equal(canUsePosQuickPurchase('cashier', ['pos_access']), false);
  assert.equal(canUsePosQuickPurchase('buyer', ['manage_purchases', 'manage_items']), false);
  assert.equal(canUsePosQuickPurchase('buyer', ['manage_purchases', 'manage_items', 'manage_item_prices']), true);
});

test('cash payment requires cashbox access while administrators retain access', () => {
  assert.equal(canPayPosQuickPurchaseCash('buyer', ['manage_purchases']), false);
  assert.equal(canPayPosQuickPurchaseCash('cashier', ['manage_cashbox']), true);
  assert.equal(canPayPosQuickPurchaseCash('admin'), true);
  assert.equal(canUsePosQuickPurchase('admin'), true);
});

test('supplier prices stay hidden unless the user can manage purchases and item prices', () => {
  assert.equal(canSeePosSupplierOffers('cashier', ['pos_access', 'manage_item_prices']), false);
  assert.equal(canSeePosSupplierOffers('buyer', ['manage_purchases']), false);
  assert.equal(canSeePosSupplierOffers('buyer', ['manage_purchases', 'manage_item_prices']), true);
});
