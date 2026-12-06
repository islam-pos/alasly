import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateLocalSellingPrice, parseExchangeRateInput } from './fxPricing';

test('parses valid exchange-rate settings and normalizes currency codes', () => {
  assert.deepEqual(parseExchangeRateInput({
    currencyCode: ' usd ',
    globalRate: 50,
    addedMargin: 2,
    roundTo: 5,
  }), { currencyCode: 'USD', globalRate: 50, addedMargin: 2, roundTo: 5 });
});

test('rejects invalid exchange rates and computes rounded foreign-currency prices', () => {
  assert.equal(parseExchangeRateInput({ currencyCode: 'US', globalRate: 50 }), null);
  assert.equal(parseExchangeRateInput({ currencyCode: 'USD', globalRate: 0 }), null);
  assert.equal(calculateLocalSellingPrice(2, {
    globalRate: 50,
    addedMargin: 0,
    roundTo: 5,
  }, 25), 125);
  assert.equal(calculateLocalSellingPrice(2.1, {
    globalRate: 50,
    addedMargin: 0,
    roundTo: 5,
  }, 25), 135);
});
