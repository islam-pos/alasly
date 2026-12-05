"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const dismantling_1 = require("./dismantling");
(0, node_test_1.default)('allocates acquisition cost according to estimated total resale value', () => {
    const allocations = (0, dismantling_1.allocateDismantlingCost)(1000, [
        { itemId: 'part-a', quantity: 2, estimatedUnitSellPrice: 100 },
        { itemId: 'part-b', quantity: 1, estimatedUnitSellPrice: 300 },
    ]);
    strict_1.default.deepEqual(allocations.map(({ allocatedCost }) => allocatedCost), [400, 600]);
    strict_1.default.deepEqual(allocations.map(({ unitCost }) => unitCost), [200, 600]);
});
(0, node_test_1.default)('keeps cent rounding remainder in the final allocation', () => {
    const allocations = (0, dismantling_1.allocateDismantlingCost)(10, [
        { itemId: 'part-a', quantity: 1, estimatedUnitSellPrice: 1 },
        { itemId: 'part-b', quantity: 1, estimatedUnitSellPrice: 1 },
        { itemId: 'part-c', quantity: 1, estimatedUnitSellPrice: 1 },
    ]);
    strict_1.default.equal(allocations.reduce((sum, allocation) => sum + allocation.allocatedCost, 0), 10);
});
(0, node_test_1.default)('rejects duplicate parts and allocations without a positive resale basis', () => {
    strict_1.default.throws(() => (0, dismantling_1.allocateDismantlingCost)(10, [
        { itemId: 'part-a', quantity: 1, estimatedUnitSellPrice: 1 },
        { itemId: 'part-a', quantity: 2, estimatedUnitSellPrice: 2 },
    ]));
    strict_1.default.throws(() => (0, dismantling_1.allocateDismantlingCost)(10, [
        { itemId: 'part-a', quantity: 1, estimatedUnitSellPrice: 0 },
    ]));
});
