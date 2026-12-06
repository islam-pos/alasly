import assert from 'node:assert/strict';
import test from 'node:test';
import {
  flattenKitRequirements,
  getKitAvailableQuantity,
  getKitBasePrice,
  normalizeKitSaleLines,
} from './partKits';

const kits = [
  {
    id: 'parent',
    discountPercent: 10,
    components: [
      { itemId: 'item-a', childKitId: null, quantity: 2 },
      { itemId: null, childKitId: 'child', quantity: 1 },
    ],
  },
  {
    id: 'child',
    discountPercent: 0,
    components: [{ itemId: 'item-a', childKitId: null, quantity: 1 }],
  },
];

test('flattens nested kits and aggregates duplicate part requirements', () => {
  assert.deepEqual(flattenKitRequirements(kits, 'parent'), [{ itemId: 'item-a', quantity: 3 }]);
});

test('rejects nested-kit cycles and calculates availability and discounted bundle price', () => {
  const cyclic = [
    { id: 'a', discountPercent: 0, components: [{ itemId: null, childKitId: 'b', quantity: 1 }] },
    { id: 'b', discountPercent: 0, components: [{ itemId: null, childKitId: 'a', quantity: 1 }] },
  ];
  assert.throws(() => flattenKitRequirements(cyclic, 'a'), /حلقة/);
  const requirements = flattenKitRequirements(kits, 'parent');
  assert.equal(getKitAvailableQuantity(requirements, new Map([['item-a', 8]])), 2);
  assert.equal(getKitBasePrice(requirements, new Map([['item-a', 100]]), 10), 270);
});

test('caps kit nesting depth to avoid unbounded recursive definitions', () => {
  const deepKits = Array.from({ length: 34 }, (_, index) => ({
    id: `kit-${index}`,
    discountPercent: 0,
    components: [{
      itemId: index === 33 ? 'item-a' : null,
      childKitId: index === 33 ? null : `kit-${index + 1}`,
      quantity: 1,
    }],
  }));
  assert.throws(() => flattenKitRequirements(deepKits, 'kit-0'), /الحد الأقصى لتداخل/);
});

test('normalizes kit sale line prices and rejects incomplete component groups', () => {
  const lines = [
    { itemId: 'item-a', quantity: 3, unitPrice: 1, kitId: 'parent', kitGroupId: 'sale-group', kitQuantity: 1 },
  ];
  assert.equal(normalizeKitSaleLines(lines, kits, new Map([['item-a', 100]]))[0].unitPrice, 90);
  assert.throws(() => normalizeKitSaleLines([
    { itemId: 'item-a', quantity: 1, unitPrice: 90, kitId: 'parent', kitGroupId: 'sale-group', kitQuantity: 1 },
  ], kits, new Map([['item-a', 100]])), /كميات مكونات الطقم/);
});
