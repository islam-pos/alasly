import assert from 'node:assert/strict';
import test from 'node:test';
import { allocateDismantlingCost } from './dismantling';

test('allocates acquisition cost according to estimated total resale value', () => {
  const allocations = allocateDismantlingCost(1000, [
    { itemId: 'part-a', quantity: 2, estimatedUnitSellPrice: 100 },
    { itemId: 'part-b', quantity: 1, estimatedUnitSellPrice: 300 },
  ]);
  assert.deepEqual(allocations.map(({ allocatedCost }) => allocatedCost), [400, 600]);
  assert.deepEqual(allocations.map(({ unitCost }) => unitCost), [200, 600]);
});

test('keeps cent rounding remainder in the final allocation', () => {
  const allocations = allocateDismantlingCost(10, [
    { itemId: 'part-a', quantity: 1, estimatedUnitSellPrice: 1 },
    { itemId: 'part-b', quantity: 1, estimatedUnitSellPrice: 1 },
    { itemId: 'part-c', quantity: 1, estimatedUnitSellPrice: 1 },
  ]);
  assert.equal(allocations.reduce((sum, allocation) => sum + allocation.allocatedCost, 0), 10);
});

test('rejects duplicate parts and allocations without a positive resale basis', () => {
  assert.throws(() => allocateDismantlingCost(10, [
    { itemId: 'part-a', quantity: 1, estimatedUnitSellPrice: 1 },
    { itemId: 'part-a', quantity: 2, estimatedUnitSellPrice: 2 },
  ]));
  assert.throws(() => allocateDismantlingCost(10, [
    { itemId: 'part-a', quantity: 1, estimatedUnitSellPrice: 0 },
  ]));
});
