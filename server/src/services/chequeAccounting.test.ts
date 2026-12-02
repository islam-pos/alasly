import assert from 'node:assert/strict';
import test from 'node:test';
import { getChequePostingLines, getChequeReversalLines } from './chequeAccounting';
import { validateJournalLines } from './accounting';

test('received cheque posting and reversal balance and restore customer debt', () => {
  const posting = getChequePostingLines('RECEIVED', 125.5, 'customer-1');
  const reversal = getChequeReversalLines('RECEIVED', 125.5, 'customer-1');

  assert.deepEqual(validateJournalLines(posting), { debitTotal: 12550, creditTotal: 12550 });
  assert.deepEqual(validateJournalLines(reversal), { debitTotal: 12550, creditTotal: 12550 });
  assert.equal(posting[0].accountCode, '1020');
  assert.equal(posting[1].accountCode, '1100');
  assert.equal(reversal[0].accountCode, '1100');
  assert.equal(reversal[1].accountCode, '1020');
  assert.equal(reversal[0].partnerId, 'customer-1');
});

test('issued cheque posting and reversal balance and restore supplier debt', () => {
  const posting = getChequePostingLines('ISSUED', 80, 'supplier-1');
  const reversal = getChequeReversalLines('ISSUED', 80, 'supplier-1');

  assert.deepEqual(validateJournalLines(posting), { debitTotal: 8000, creditTotal: 8000 });
  assert.deepEqual(validateJournalLines(reversal), { debitTotal: 8000, creditTotal: 8000 });
  assert.equal(posting[0].accountCode, '2000');
  assert.equal(posting[1].accountCode, '1020');
  assert.equal(reversal[0].accountCode, '1020');
  assert.equal(reversal[1].accountCode, '2000');
  assert.equal(reversal[1].partnerId, 'supplier-1');
});

test('cash-sale cheque journal lines do not invent customer subledger links', () => {
  const posting = getChequePostingLines('RECEIVED', 30);
  const reversal = getChequeReversalLines('RECEIVED', 30);

  assert.deepEqual(validateJournalLines(posting), { debitTotal: 3000, creditTotal: 3000 });
  assert.deepEqual(validateJournalLines(reversal), { debitTotal: 3000, creditTotal: 3000 });
  assert.equal(posting[1].partnerId, undefined);
  assert.equal(reversal[0].partnerId, undefined);
});
