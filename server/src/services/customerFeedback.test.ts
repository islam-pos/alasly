import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeRepairFeedback } from './customerFeedback';

test('repair feedback accepts whole-star ratings and normalizes optional comments', () => {
  assert.deepEqual(normalizeRepairFeedback(5, ' ممتاز '), {
    value: { rating: 5, comment: 'ممتاز' },
  });
  assert.deepEqual(normalizeRepairFeedback(4, ''), {
    value: { rating: 4, comment: null },
  });
});

test('repair feedback rejects invalid ratings and oversized or non-text comments', () => {
  assert.match(normalizeRepairFeedback(0, null).error || '', /من 1 إلى 5/);
  assert.match(normalizeRepairFeedback(4.5, null).error || '', /من 1 إلى 5/);
  assert.match(normalizeRepairFeedback(4, 'x'.repeat(501)).error || '', /500 حرف/);
  assert.match(normalizeRepairFeedback(4, 12).error || '', /غير صالحة/);
});
