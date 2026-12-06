import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCreditLimit } from './creditLimit';

test('parses non-negative credit limits to two decimal places, including zero', () => {
  assert.equal(parseCreditLimit(0), 0);
  assert.equal(parseCreditLimit(50000), 50000);
  assert.equal(parseCreditLimit(1250.456), 1250.46);
});

test('rejects invalid credit limits', () => {
  for (const value of [-1, Number.NaN, Number.POSITIVE_INFINITY, '5000', Number.MAX_SAFE_INTEGER]) {
    assert.equal(parseCreditLimit(value), null);
  }
});
