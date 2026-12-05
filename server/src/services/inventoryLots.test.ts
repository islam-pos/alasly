import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseLotExpiryDate,
  planInventoryLotAllocation,
  planInventoryLotRestoration,
} from './inventoryLots';

const date = (value: string) => new Date(`${value}T00:00:00.000Z`);
const lot = (id: string, remainingQuantity: number, expiresAt: string | null, createdAt: string) => ({
  id,
  remainingQuantity,
  unitCost: 10,
  expiresAt: expiresAt ? date(expiresAt) : null,
  createdAt: date(createdAt),
});

test('FEFO consumes the earliest unexpired lots first and keeps unknown expiry last', () => {
  const allocations = planInventoryLotAllocation([
    lot('unknown', 8, null, '2026-01-01'),
    lot('later', 5, '2027-01-01', '2026-02-01'),
    lot('earlier', 3, '2026-12-10', '2026-03-01'),
  ], 6, date('2026-12-05'));

  assert.deepEqual(allocations.map(({ lotId, quantity }) => ({ lotId, quantity })), [
    { lotId: 'earlier', quantity: 3 },
    { lotId: 'later', quantity: 3 },
  ]);
});

test('expired stock is excluded from normal issues but can be written off', () => {
  const lots = [
    lot('expired', 4, '2026-12-04', '2026-01-01'),
    lot('valid', 4, '2026-12-20', '2026-02-01'),
  ];

  assert.deepEqual(planInventoryLotAllocation(lots, 3, date('2026-12-05')).map((entry) => entry.lotId), ['valid']);
  assert.throws(() => planInventoryLotAllocation(lots, 5, date('2026-12-05')), /منتهية الصلاحية/);
  assert.deepEqual(
    planInventoryLotAllocation(lots, 4, date('2026-12-05'), true).map(({ lotId, quantity }) => ({ lotId, quantity })),
    [{ lotId: 'expired', quantity: 4 }],
  );
});

test('expiry dates accept exact calendar days and reject impossible dates', () => {
  assert.equal(parseLotExpiryDate('2026-12-31').expiresAt?.toISOString(), '2026-12-31T00:00:00.000Z');
  assert.deepEqual(parseLotExpiryDate('2026-02-30'), { valid: false, expiresAt: null });
  assert.deepEqual(parseLotExpiryDate('12/31/2026'), { valid: false, expiresAt: null });
  assert.deepEqual(parseLotExpiryDate(undefined), { valid: true, expiresAt: null });
});

test('returns restore original expiry lots while respecting prior partial returns', () => {
  const allocations = planInventoryLotRestoration([
    { lotId: 'lot-a', quantity: 2, unitCost: 10, expiresAt: date('2027-01-01') },
    { lotId: 'lot-a', quantity: 3, unitCost: 10, expiresAt: date('2027-01-01') },
    { lotId: 'lot-b', quantity: 4, unitCost: 12, expiresAt: null },
  ], new Map([['lot-a', 4]]), 2);

  assert.deepEqual(allocations.map(({ lotId, quantity }) => ({ lotId, quantity })), [
    { lotId: 'lot-a', quantity: 1 },
    { lotId: 'lot-b', quantity: 1 },
  ]);
  assert.throws(() => planInventoryLotRestoration([
    { lotId: 'lot-a', quantity: 2, unitCost: 10, expiresAt: null },
  ], new Map(), 3), /تتجاوز الكمية المصروفة/);
});
