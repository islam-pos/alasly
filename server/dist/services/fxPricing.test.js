"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const fxPricing_1 = require("./fxPricing");
(0, node_test_1.default)('parses valid exchange-rate settings and normalizes currency codes', () => {
    strict_1.default.deepEqual((0, fxPricing_1.parseExchangeRateInput)({
        currencyCode: ' usd ',
        globalRate: 50,
        addedMargin: 2,
        roundTo: 5,
    }), { currencyCode: 'USD', globalRate: 50, addedMargin: 2, roundTo: 5 });
});
(0, node_test_1.default)('rejects invalid exchange rates and computes rounded foreign-currency prices', () => {
    strict_1.default.equal((0, fxPricing_1.parseExchangeRateInput)({ currencyCode: 'US', globalRate: 50 }), null);
    strict_1.default.equal((0, fxPricing_1.parseExchangeRateInput)({ currencyCode: 'USD', globalRate: 0 }), null);
    strict_1.default.equal((0, fxPricing_1.calculateLocalSellingPrice)(2, {
        globalRate: 50,
        addedMargin: 0,
        roundTo: 5,
    }, 25), 125);
    strict_1.default.equal((0, fxPricing_1.calculateLocalSellingPrice)(2.1, {
        globalRate: 50,
        addedMargin: 0,
        roundTo: 5,
    }, 25), 135);
});
