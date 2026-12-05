import assert from 'node:assert/strict';
import test from 'node:test';
import { isRepairInvoiceSettled, isRepairTaskStage, repairTaskStages } from './workshopStages';

test('repair workflow defines seven validated stages including parts waiting', () => {
  assert.equal(repairTaskStages.length, 7);
  assert.equal(isRepairTaskStage('WAITING_PARTS'), true);
  assert.equal(isRepairTaskStage('UNKNOWN'), false);
});

test('repair handover requires the invoice balance to be settled to the nearest piastre', () => {
  assert.equal(isRepairInvoiceSettled(0), true);
  assert.equal(isRepairInvoiceSettled(0.004), true);
  assert.equal(isRepairInvoiceSettled(0.01), false);
  assert.equal(isRepairInvoiceSettled(12), false);
  assert.equal(isRepairInvoiceSettled(Number.NaN), false);
});
