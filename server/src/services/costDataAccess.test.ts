import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canViewCostData,
  hideItemCostFields,
  hideSalesInvoiceCostFields,
} from './costDataAccess';

test('cost visibility is granted only to authorized financial and purchasing roles', () => {
  assert.equal(canViewCostData({ authenticatedRole: 'cashier', rolePermissions: ['pos_access'] }), false);
  assert.equal(canViewCostData({ authenticatedRole: 'stockkeeper', rolePermissions: ['manage_inventory'] }), false);
  assert.equal(canViewCostData({ authenticatedRole: 'buyer', rolePermissions: ['manage_purchases'] }), true);
  assert.equal(canViewCostData({ authenticatedRole: 'admin', rolePermissions: [] }), true);
});

test('hides item cost values while preserving public sale prices', () => {
  assert.deepEqual(hideItemCostFields({
    id: 'item-1',
    purchasePrice: 70,
    avgCost: 65,
    sellPrice: 100,
  }), {
    id: 'item-1',
    sellPrice: 100,
  });
});

test('hides invoice line costs and nested item costs without mutating the invoice', () => {
  const invoice = {
    invoiceNumber: 'POS-1',
    items: [{
      quantity: 1,
      unitPrice: 100,
      costPrice: 65,
      item: { id: 'item-1', avgCost: 65, purchasePrice: 70, sellPrice: 100 },
    }],
  };

  assert.deepEqual(hideSalesInvoiceCostFields(invoice), {
    invoiceNumber: 'POS-1',
    items: [{
      quantity: 1,
      unitPrice: 100,
      item: { id: 'item-1', sellPrice: 100 },
    }],
  });
  assert.equal(invoice.items[0].costPrice, 65);
});
