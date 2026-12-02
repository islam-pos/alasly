import assert from 'node:assert/strict';
import test from 'node:test';
import { getRequiredPermissions } from './permissions';

test('workshop employee lookup requires workshop access and does not expose the full HR endpoint', () => {
  assert.deepEqual(getRequiredPermissions('/master/workshop-employees', 'GET'), ['manage_workshop']);
  assert.deepEqual(getRequiredPermissions('/master/employees', 'GET'), ['manage_employees']);
});

test('assistant has no business-data permission requirement beyond global authentication', () => {
  assert.equal(getRequiredPermissions('/assistant/chat', 'POST'), null);
});

test('mechanic trial issues are limited to point-of-sale access', () => {
  assert.deepEqual(getRequiredPermissions('/sales/pos/trial-issues', 'POST'), ['pos_access', 'manage_sales']);
  assert.deepEqual(getRequiredPermissions('/sales/pos/payment-banks', 'GET'), ['pos_access', 'manage_sales']);
  assert.deepEqual(getRequiredPermissions('/financials/cheques', 'GET'), ['manage_banks']);
});

test('zakat and partner accounting require accounting permission', () => {
  assert.deepEqual(getRequiredPermissions('/accounting/zakat', 'GET'), ['manage_accounting']);
  assert.deepEqual(getRequiredPermissions('/accounting/partners/distributions', 'POST'), ['manage_accounting']);
});
