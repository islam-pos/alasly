import assert from 'node:assert/strict';
import test from 'node:test';
import { hasExactlyOneAppointmentReference, normalizeAppointmentManualName } from './appointmentInput';

test('appointment references accept either an existing record or a bounded manual name', () => {
  const name = normalizeAppointmentManualName('  Ahmed  ', 120);
  assert.equal(name, 'Ahmed');
  assert.equal(hasExactlyOneAppointmentReference(null, name), true);
  assert.equal(hasExactlyOneAppointmentReference('customer-id', null), true);
});

test('appointment references reject missing, duplicate, and invalid manual names', () => {
  assert.equal(normalizeAppointmentManualName('   ', 120), null);
  assert.equal(normalizeAppointmentManualName('x'.repeat(121), 120), null);
  assert.equal(hasExactlyOneAppointmentReference(null, null), false);
  assert.equal(hasExactlyOneAppointmentReference('customer-id', 'Ahmed'), false);
});
