import assert from 'node:assert/strict';
import test from 'node:test';
import { assertCustomerCreditAvailable } from './customerCreditLimit';

test('allows credit up to the configured balance limit and treats zero as unconfigured', () => {
  assert.doesNotThrow(() => assertCustomerCreditAvailable(900, 1000, 100));
  assert.doesNotThrow(() => assertCustomerCreditAvailable(5000, 0, 200));
});

test('rejects a credit sale that would exceed the configured limit', () => {
  assert.throws(() => assertCustomerCreditAvailable(900, 1000, 100.01), /تجاوز البيع الآجل/);
});

test('rejects invalid credit inputs', () => {
  assert.throws(() => assertCustomerCreditAvailable(0, 100, -1), /غير صالحة/);
  assert.throws(() => assertCustomerCreditAvailable(Number.NaN, 100, 1), /غير صالحة/);
});
