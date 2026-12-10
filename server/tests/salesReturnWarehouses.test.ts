import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allocateSalesReturnWarehouses } from '../src/services/salesReturnWarehouses';

test('returns maintenance parts to the warehouses they were issued from', () => {
  const allocations = allocateSalesReturnWarehouses({
    items: [{ itemId: 'item-1', quantity: 3, unitPrice: 10, total: 30, costPrice: 4 }],
    repairParts: [
      { itemId: 'item-1', usedQty: 2, warehouseId: 'warehouse-a' },
      { itemId: 'item-1', usedQty: 3, warehouseId: 'warehouse-b' },
    ],
    existingReturns: [],
    fallbackWarehouseId: null,
  });

  assert.deepEqual(allocations.map(({ quantity, warehouseId }) => ({ quantity, warehouseId })), [
    { quantity: 2, warehouseId: 'warehouse-a' },
    { quantity: 1, warehouseId: 'warehouse-b' },
  ]);
  assert.equal(allocations.reduce((sum, item) => sum + item.total, 0), 30);
});

test('prefers the warehouse stored on the original invoice item', () => {
  const allocations = allocateSalesReturnWarehouses({
    items: [{
      itemId: 'item-1',
      quantity: 1,
      unitPrice: 10,
      total: 10,
      costPrice: 4,
      warehouseId: 'invoice-item-warehouse',
    }],
    repairParts: [{ itemId: 'item-1', usedQty: 1, warehouseId: 'other-warehouse' }],
    existingReturns: [],
    fallbackWarehouseId: null,
  });

  assert.equal(allocations[0].warehouseId, 'invoice-item-warehouse');
});

test('allocates later partial returns after previously returned quantities', () => {
  const allocations = allocateSalesReturnWarehouses({
    items: [{ itemId: 'item-1', quantity: 2, unitPrice: 10, total: 20, costPrice: 4 }],
    repairParts: [
      { itemId: 'item-1', usedQty: 2, warehouseId: 'warehouse-a' },
      { itemId: 'item-1', usedQty: 3, warehouseId: 'warehouse-b' },
    ],
    existingReturns: [{ itemId: 'item-1', quantity: 2 }],
    fallbackWarehouseId: null,
  });

  assert.deepEqual(allocations.map(({ quantity, warehouseId }) => ({ quantity, warehouseId })), [
    { quantity: 2, warehouseId: 'warehouse-b' },
  ]);
});

test('uses the invoice warehouse when no repair-part source warehouse is available', () => {
  const allocations = allocateSalesReturnWarehouses({
    items: [{ itemId: 'item-1', quantity: 1, unitPrice: 10, total: 10, costPrice: 4 }],
    repairParts: [],
    existingReturns: [],
    fallbackWarehouseId: 'invoice-warehouse',
  });

  assert.equal(allocations[0].warehouseId, 'invoice-warehouse');
});

test('rejects a return when the original issue warehouse cannot be determined', () => {
  assert.throws(() => allocateSalesReturnWarehouses({
    items: [{ itemId: 'item-1', quantity: 1, unitPrice: 10, total: 10, costPrice: 4 }],
    repairParts: [{ itemId: 'item-1', usedQty: 1, warehouseId: null }],
    existingReturns: [],
    fallbackWarehouseId: null,
  }), /لا يوجد مستودع صرف مسجل/);
});
