"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customerCreditLimit_1 = require("./customerCreditLimit");
(0, node_test_1.default)('allows credit up to the configured balance limit and treats zero as unconfigured', () => {
    strict_1.default.doesNotThrow(() => (0, customerCreditLimit_1.assertCustomerCreditAvailable)(900, 1000, 100));
    strict_1.default.doesNotThrow(() => (0, customerCreditLimit_1.assertCustomerCreditAvailable)(5000, 0, 200));
});
(0, node_test_1.default)('rejects a credit sale that would exceed the configured limit', () => {
    strict_1.default.throws(() => (0, customerCreditLimit_1.assertCustomerCreditAvailable)(900, 1000, 100.01), /تجاوز البيع الآجل/);
});
(0, node_test_1.default)('rejects invalid credit inputs', () => {
    strict_1.default.throws(() => (0, customerCreditLimit_1.assertCustomerCreditAvailable)(0, 100, -1), /غير صالحة/);
    strict_1.default.throws(() => (0, customerCreditLimit_1.assertCustomerCreditAvailable)(Number.NaN, 100, 1), /غير صالحة/);
});
