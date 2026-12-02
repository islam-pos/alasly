"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const partnerProfitAllocation_1 = require("./partnerProfitAllocation");
(0, node_test_1.default)('allocates profit by fixed ownership shares and preserves every piastre', () => {
    const allocations = (0, partnerProfitAllocation_1.allocatePartnerProfit)(1_000.01, [
        { id: 'partner-a', sharePercent: 33.33 },
        { id: 'partner-b', sharePercent: 33.33 },
        { id: 'partner-c', sharePercent: 33.34 },
    ]);
    strict_1.default.deepEqual(allocations.map((allocation) => allocation.amount), [333.3, 333.3, 333.41]);
    strict_1.default.equal(allocations.reduce((sum, allocation) => sum + allocation.amount, 0), 1_000.01);
});
(0, node_test_1.default)('rejects profit distribution when active ownership shares do not total 100 percent', () => {
    strict_1.default.throws(() => (0, partnerProfitAllocation_1.allocatePartnerProfit)(500, [{ id: 'partner-a', sharePercent: 60 }]), /مجموع نسب الشراكة 100%/);
});
