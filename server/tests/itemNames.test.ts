import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findItemByNormalizedName, normalizeItemName } from '../src/services/itemNames';

test('normalizes Arabic diacritics, alef variants, and whitespace in item names', () => {
  assert.equal(normalizeItemName('  أَطْقُم   بَسْتَم '), 'اطقم بستم');
});

test('finds an existing item by normalized Arabic name', () => {
  const item = { id: 'item-1', nameAr: 'أَطْقُم بَسْتَم' };

  assert.equal(findItemByNormalizedName([item], 'اطقم بستم'), item);
});

test('does not match different normalized item names', () => {
  assert.equal(findItemByNormalizedName([{ nameAr: 'فلتر زيت' }], 'فلتر هواء'), undefined);
});
