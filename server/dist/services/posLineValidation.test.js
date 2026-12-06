"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const posLineValidation_1 = require("./posLineValidation");
(0, node_test_1.default)('accepts a stock item line with a positive integer quantity and non-negative price', () => {
    strict_1.default.equal((0, posLineValidation_1.isValidPosLine)({ itemId: 'item-1', quantity: 2, unitPrice: 12.5 }), true);
});
(0, node_test_1.default)('requires complete kit metadata and an integer kit quantity', () => {
    strict_1.default.equal((0, posLineValidation_1.isValidPosLine)({
        itemId: 'item-1',
        quantity: 2,
        unitPrice: 10,
        kitId: 'kit-1',
        kitGroupId: 'group-1',
        kitQuantity: 1,
    }), true);
    strict_1.default.equal((0, posLineValidation_1.isValidPosLine)({
        itemId: 'item-1',
        quantity: 2,
        unitPrice: 10,
        kitId: 'kit-1',
        kitGroupId: 'group-1',
    }), false);
});
(0, node_test_1.default)('accepts a described non-stock free line', () => {
    strict_1.default.equal((0, posLineValidation_1.isValidPosLine)({
        itemId: null,
        itemType: 'LABOR',
        description: 'خدمة تركيب',
        quantity: 1,
        unitPrice: 50,
    }), true);
});
(0, node_test_1.default)('rejects malformed free lines and accepts harmless extra metadata', () => {
    strict_1.default.equal((0, posLineValidation_1.isValidPosLine)({ itemId: null, itemType: 'PART', description: 'صنف', quantity: 1, unitPrice: 10 }), false);
    strict_1.default.equal((0, posLineValidation_1.isValidPosLine)({ itemId: null, itemType: 'LABOR', description: '  ', quantity: 1, unitPrice: 10 }), false);
    strict_1.default.equal((0, posLineValidation_1.isValidPosLine)({ itemId: null, itemType: 'LABOR', description: 'خدمة', quantity: 1, unitPrice: 10, extra: true }), true);
});
(0, node_test_1.default)('rejects invalid quantities, prices, missing inventory ids, and oversized carts', () => {
    strict_1.default.equal((0, posLineValidation_1.isValidPosLine)({ itemId: 'item-1', quantity: 0, unitPrice: 10 }), false);
    strict_1.default.equal((0, posLineValidation_1.isValidPosLine)({ itemId: 'item-1', quantity: 1.5, unitPrice: 10 }), false);
    strict_1.default.equal((0, posLineValidation_1.isValidPosLine)({ itemId: 'item-1', quantity: 1, unitPrice: -1 }), false);
    strict_1.default.equal((0, posLineValidation_1.isValidPosLine)({ itemId: '', quantity: 1, unitPrice: 10 }), false);
    strict_1.default.equal((0, posLineValidation_1.isValidPosLines)([]), false);
    strict_1.default.equal((0, posLineValidation_1.isValidPosLines)(Array.from({ length: 501 }, () => ({ itemId: 'item', quantity: 1, unitPrice: 1 }))), false);
});
