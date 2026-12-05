import assert from 'node:assert/strict';
import test from 'node:test';
import { parseItemPriceTier } from './itemPriceTiers';

test('defaults blank optional price tiers to zero and accepts valid fractional prices', () => {
  assert.equal(parseItemPriceTier(undefined), 0);
  assert.equal(parseItemPriceTier(''), 0);
  assert.equal(parseItemPriceTier('125.50'), 125.5);
});

test('rejects negative, non-finite, non-numeric, and out-of-range price tiers', () => {
  for (const value of [-1, 'NaN', 'not-a-price', Infinity, 1_000_000_001]) {
    assert.equal(parseItemPriceTier(value), null);
  }
});
