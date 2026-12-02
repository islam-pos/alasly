import assert from 'node:assert/strict';
import test from 'node:test';
import { allocatePartnerProfit } from './partnerProfitAllocation';

test('allocates profit by fixed ownership shares and preserves every piastre', () => {
  const allocations = allocatePartnerProfit(1_000.01, [
    { id: 'partner-a', sharePercent: 33.33 },
    { id: 'partner-b', sharePercent: 33.33 },
    { id: 'partner-c', sharePercent: 33.34 },
  ]);

  assert.deepEqual(allocations.map((allocation) => allocation.amount), [333.3, 333.3, 333.41]);
  assert.equal(allocations.reduce((sum, allocation) => sum + allocation.amount, 0), 1_000.01);
});

test('rejects profit distribution when active ownership shares do not total 100 percent', () => {
  assert.throws(
    () => allocatePartnerProfit(500, [{ id: 'partner-a', sharePercent: 60 }]),
    /مجموع نسب الشراكة 100%/,
  );
});
