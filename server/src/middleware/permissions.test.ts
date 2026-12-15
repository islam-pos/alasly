import assert from 'node:assert/strict';
import test from 'node:test';
import { getRequiredPermissions } from './permissions';

test('workshop employee lookup requires workshop access and does not expose the full HR endpoint', () => {
  assert.deepEqual(getRequiredPermissions('/master/workshop-employees', 'GET'), ['manage_workshop']);
  assert.deepEqual(getRequiredPermissions('/master/employees', 'GET'), ['manage_employees']);
});

test('assistant chat needs no data permission while inventory search requires inventory access', () => {
  assert.equal(getRequiredPermissions('/assistant/chat', 'POST'), null);
  assert.deepEqual(getRequiredPermissions('/assistant/inventory-search', 'POST'), ['manage_inventory']);
  assert.deepEqual(getRequiredPermissions('/assistant/repair-customers', 'GET'), ['manage_workshop']);
  assert.deepEqual(getRequiredPermissions('/assistant/repair-vehicles', 'GET'), ['manage_workshop']);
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

test('payroll adjustments and payroll employee lookup require payroll access', () => {
  assert.deepEqual(getRequiredPermissions('/hr/salary-adjustments', 'GET'), ['manage_payroll']);
  assert.deepEqual(getRequiredPermissions('/hr/salary-adjustments', 'POST'), ['manage_payroll']);
  assert.deepEqual(getRequiredPermissions('/hr/payroll/employees', 'GET'), ['manage_payroll']);
  assert.deepEqual(getRequiredPermissions('/hr/advances', 'GET'), ['manage_payroll']);
  assert.deepEqual(getRequiredPermissions('/hr/advances/advance-id/repay', 'POST'), ['manage_payroll']);
  assert.deepEqual(getRequiredPermissions('/hr/custody', 'GET'), ['manage_employees']);
  assert.deepEqual(getRequiredPermissions('/hr/custody/custody-id/return', 'POST'), ['manage_employees']);
});

test('credit limit edits inherit customer and supplier master-data permissions', () => {
  assert.deepEqual(
    getRequiredPermissions('/master/customers/customer-id/credit-limit', 'PATCH'),
    ['manage_sales', 'manage_workshop', 'manage_purchases'],
  );
  assert.deepEqual(
    getRequiredPermissions('/master/suppliers/supplier-id/credit-limit', 'PATCH'),
    ['manage_purchases', 'manage_expenses'],
  );
  assert.deepEqual(getRequiredPermissions('/inventory/items/item-id/prices', 'PUT'), ['manage_inventory']);
});

test('manual WhatsApp document sends require the matching business permission', () => {
  assert.deepEqual(
    getRequiredPermissions('/settings/integrations/documents/salesInvoice/invoice-id/send', 'POST'),
    ['manage_sales'],
  );
  assert.deepEqual(
    getRequiredPermissions('/settings/integrations/documents/repairOrder/order-id/send', 'POST'),
    ['manage_workshop', 'manage_jobcards'],
  );
  assert.deepEqual(
    getRequiredPermissions('/settings/integrations/documents/purchaseReturn/return-id/send', 'POST'),
    ['manage_purchases'],
  );
  assert.deepEqual(
    getRequiredPermissions('/settings/integrations/documents/queue', 'GET'),
    ['manage_settings'],
  );
});

test('repair part deletion requires workshop management access', () => {
  assert.deepEqual(
    getRequiredPermissions('/workshop/job-cards/order-id/parts/part-id', 'DELETE'),
    ['manage_workshop', 'manage_jobcards'],
  );
});

test('commission management requires payroll access', () => {
  assert.deepEqual(getRequiredPermissions('/hr/commissions', 'GET'), ['manage_payroll']);
  assert.deepEqual(getRequiredPermissions('/hr/commissions/commission-id', 'PUT'), ['manage_payroll']);
});
