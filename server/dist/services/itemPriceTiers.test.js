"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const itemPriceTiers_1 = require("./itemPriceTiers");
(0, node_test_1.default)('defaults blank optional price tiers to zero and accepts valid fractional prices', () => {
    strict_1.default.equal((0, itemPriceTiers_1.parseItemPriceTier)(undefined), 0);
    strict_1.default.equal((0, itemPriceTiers_1.parseItemPriceTier)(''), 0);
    strict_1.default.equal((0, itemPriceTiers_1.parseItemPriceTier)('125.50'), 125.5);
});
(0, node_test_1.default)('rejects negative, non-finite, non-numeric, and out-of-range price tiers', () => {
    for (const value of [-1, 'NaN', 'not-a-price', Infinity, 1_000_000_001]) {
        strict_1.default.equal((0, itemPriceTiers_1.parseItemPriceTier)(value), null);
    }
});
