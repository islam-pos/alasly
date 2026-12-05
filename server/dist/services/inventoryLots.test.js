"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const inventoryLots_1 = require("./inventoryLots");
const date = (value) => new Date(`${value}T00:00:00.000Z`);
const lot = (id, remainingQuantity, expiresAt, createdAt) => ({
    id,
    remainingQuantity,
    unitCost: 10,
    expiresAt: expiresAt ? date(expiresAt) : null,
    createdAt: date(createdAt),
});
(0, node_test_1.default)('FEFO consumes the earliest unexpired lots first and keeps unknown expiry last', () => {
    const allocations = (0, inventoryLots_1.planInventoryLotAllocation)([
        lot('unknown', 8, null, '2026-01-01'),
        lot('later', 5, '2027-01-01', '2026-02-01'),
        lot('earlier', 3, '2026-12-10', '2026-03-01'),
    ], 6, date('2026-12-05'));
    strict_1.default.deepEqual(allocations.map(({ lotId, quantity }) => ({ lotId, quantity })), [
        { lotId: 'earlier', quantity: 3 },
        { lotId: 'later', quantity: 3 },
    ]);
});
(0, node_test_1.default)('expired stock is excluded from normal issues but can be written off', () => {
    const lots = [
        lot('expired', 4, '2026-12-04', '2026-01-01'),
        lot('valid', 4, '2026-12-20', '2026-02-01'),
    ];
    strict_1.default.deepEqual((0, inventoryLots_1.planInventoryLotAllocation)(lots, 3, date('2026-12-05')).map((entry) => entry.lotId), ['valid']);
    strict_1.default.throws(() => (0, inventoryLots_1.planInventoryLotAllocation)(lots, 5, date('2026-12-05')), /منتهية الصلاحية/);
    strict_1.default.deepEqual((0, inventoryLots_1.planInventoryLotAllocation)(lots, 4, date('2026-12-05'), true).map(({ lotId, quantity }) => ({ lotId, quantity })), [{ lotId: 'expired', quantity: 4 }]);
});
(0, node_test_1.default)('expiry dates accept exact calendar days and reject impossible dates', () => {
    strict_1.default.equal((0, inventoryLots_1.parseLotExpiryDate)('2026-12-31').expiresAt?.toISOString(), '2026-12-31T00:00:00.000Z');
    strict_1.default.deepEqual((0, inventoryLots_1.parseLotExpiryDate)('2026-02-30'), { valid: false, expiresAt: null });
    strict_1.default.deepEqual((0, inventoryLots_1.parseLotExpiryDate)('12/31/2026'), { valid: false, expiresAt: null });
    strict_1.default.deepEqual((0, inventoryLots_1.parseLotExpiryDate)(undefined), { valid: true, expiresAt: null });
});
(0, node_test_1.default)('returns restore original expiry lots while respecting prior partial returns', () => {
    const allocations = (0, inventoryLots_1.planInventoryLotRestoration)([
        { lotId: 'lot-a', quantity: 2, unitCost: 10, expiresAt: date('2027-01-01') },
        { lotId: 'lot-a', quantity: 3, unitCost: 10, expiresAt: date('2027-01-01') },
        { lotId: 'lot-b', quantity: 4, unitCost: 12, expiresAt: null },
    ], new Map([['lot-a', 4]]), 2);
    strict_1.default.deepEqual(allocations.map(({ lotId, quantity }) => ({ lotId, quantity })), [
        { lotId: 'lot-a', quantity: 1 },
        { lotId: 'lot-b', quantity: 1 },
    ]);
    strict_1.default.throws(() => (0, inventoryLots_1.planInventoryLotRestoration)([
        { lotId: 'lot-a', quantity: 2, unitCost: 10, expiresAt: null },
    ], new Map(), 3), /تتجاوز الكمية المصروفة/);
});
