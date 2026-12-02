import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateZakat } from './zakatCalculation';

test('calculates 2.5 percent of net eligible assets at or above the gold nisab', () => {
  assert.deepEqual(calculateZakat({
    cashAmount: 10_000,
    bankAmount: 20_000,
    inventoryAmount: 30_000,
    receivablesAmount: 5_000,
    liabilitiesAmount: 15_000,
    goldPricePerGram: 1_000,
  }), {
    grossAssets: 65_000,
    netAssets: 50_000,
    nisabAmount: 85_000,
    zakatRate: 0.025,
    zakatAmount: 0,
  });

  const aboveNisab = calculateZakat({
    cashAmount: 100_000,
    bankAmount: 20_000,
    inventoryAmount: 30_000,
    receivablesAmount: 5_000,
    liabilitiesAmount: 15_000,
    goldPricePerGram: 1_000,
  });
  assert.equal(aboveNisab.netAssets, 140_000);
  assert.equal(aboveNisab.nisabAmount, 85_000);
  assert.equal(aboveNisab.zakatAmount, 3_500);

  assert.equal(calculateZakat({
    cashAmount: 85_000,
    bankAmount: 0,
    inventoryAmount: 0,
    receivablesAmount: 0,
    liabilitiesAmount: 0,
    goldPricePerGram: 1_000,
  }).zakatAmount, 2_125);
});

test('treats net assets below zero as zero and rejects invalid amounts', () => {
  assert.equal(calculateZakat({
    cashAmount: 0,
    bankAmount: 0,
    inventoryAmount: 0,
    receivablesAmount: 0,
    liabilitiesAmount: 1_000,
    goldPricePerGram: 100,
  }).netAssets, 0);

  assert.throws(() => calculateZakat({
    cashAmount: -1,
    bankAmount: 0,
    inventoryAmount: 0,
    receivablesAmount: 0,
    liabilitiesAmount: 0,
    goldPricePerGram: 100,
  }), /غير سالبة/);
  assert.throws(() => calculateZakat({
    cashAmount: 0,
    bankAmount: 0,
    inventoryAmount: 0,
    receivablesAmount: 0,
    liabilitiesAmount: 0,
    goldPricePerGram: 0,
  }), /سعر جرام الذهب/);
});
