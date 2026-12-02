"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const zakatCalculation_1 = require("./zakatCalculation");
(0, node_test_1.default)('calculates 2.5 percent of net eligible assets at or above the gold nisab', () => {
    strict_1.default.deepEqual((0, zakatCalculation_1.calculateZakat)({
        cashAmount: 10_000,
        bankAmount: 20_000,
        inventoryAmount: 30_000,
        receivablesAmount: 5_000,
        liabilitiesAmount: 15_000,
        goldPricePerGram: 1_000,
    }), {
        grossAssets: 65_000,
        netAssets: 50_000,
        nisabAmount: 85_000,
        zakatRate: 0.025,
        zakatAmount: 0,
    });
    const aboveNisab = (0, zakatCalculation_1.calculateZakat)({
        cashAmount: 100_000,
        bankAmount: 20_000,
        inventoryAmount: 30_000,
        receivablesAmount: 5_000,
        liabilitiesAmount: 15_000,
        goldPricePerGram: 1_000,
    });
    strict_1.default.equal(aboveNisab.netAssets, 140_000);
    strict_1.default.equal(aboveNisab.nisabAmount, 85_000);
    strict_1.default.equal(aboveNisab.zakatAmount, 3_500);
    strict_1.default.equal((0, zakatCalculation_1.calculateZakat)({
        cashAmount: 85_000,
        bankAmount: 0,
        inventoryAmount: 0,
        receivablesAmount: 0,
        liabilitiesAmount: 0,
        goldPricePerGram: 1_000,
    }).zakatAmount, 2_125);
});
(0, node_test_1.default)('treats net assets below zero as zero and rejects invalid amounts', () => {
    strict_1.default.equal((0, zakatCalculation_1.calculateZakat)({
        cashAmount: 0,
        bankAmount: 0,
        inventoryAmount: 0,
        receivablesAmount: 0,
        liabilitiesAmount: 1_000,
        goldPricePerGram: 100,
    }).netAssets, 0);
    strict_1.default.throws(() => (0, zakatCalculation_1.calculateZakat)({
        cashAmount: -1,
        bankAmount: 0,
        inventoryAmount: 0,
        receivablesAmount: 0,
        liabilitiesAmount: 0,
        goldPricePerGram: 100,
    }), /غير سالبة/);
    strict_1.default.throws(() => (0, zakatCalculation_1.calculateZakat)({
        cashAmount: 0,
        bankAmount: 0,
        inventoryAmount: 0,
        receivablesAmount: 0,
        liabilitiesAmount: 0,
        goldPricePerGram: 0,
    }), /سعر جرام الذهب/);
});
