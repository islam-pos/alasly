import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getTrialIssueInstalledItems,
  nextTrialIssueReturnedQuantity,
  parseTrialIssueLines,
} from './trialIssues';

test('validates trial issue lines and rejects duplicate item lines', () => {
  assert.deepEqual(parseTrialIssueLines([{ itemId: 'item-1', quantity: '2', unitPrice: '15.5' }]), [
    { itemId: 'item-1', quantity: 2, unitPrice: 15.5 },
  ]);
  assert.equal(parseTrialIssueLines([
    { itemId: 'item-1', quantity: 1, unitPrice: 10 },
    { itemId: 'item-1', quantity: 1, unitPrice: 10 },
  ]), null);
});

test('creates invoice quantities only for pieces not returned', () => {
  assert.deepEqual(getTrialIssueInstalledItems([
    { itemId: 'returned', quantity: 2, returnedQty: 2, unitPrice: 10 },
    { itemId: 'installed', quantity: 3, returnedQty: 1, unitPrice: 20 },
  ]), [{ itemId: 'installed', quantity: 2, unitPrice: 20 }]);
});

test('refuses to scan returns beyond the issued quantity', () => {
  assert.equal(nextTrialIssueReturnedQuantity(2, 1), 2);
  assert.equal(nextTrialIssueReturnedQuantity(2, 2), null);
});
