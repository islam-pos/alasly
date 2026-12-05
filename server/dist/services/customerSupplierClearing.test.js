"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customerSupplierClearing_1 = require("./customerSupplierClearing");
(0, node_test_1.default)('clearing limit is the smaller positive partner balance', () => {
    strict_1.default.equal((0, customerSupplierClearing_1.availableClearingBalance)(125.5, 80), 80);
    strict_1.default.equal((0, customerSupplierClearing_1.availableClearingBalance)(-10, 80), 0);
});
(0, node_test_1.default)('clearing accepts exact amounts up to the available balance', () => {
    strict_1.default.equal((0, customerSupplierClearing_1.validateClearingAmount)('80.00', 125.5, 80), 80);
});
(0, node_test_1.default)('clearing rejects zero, invalid precision, and amounts over either balance', () => {
    strict_1.default.throws(() => (0, customerSupplierClearing_1.validateClearingAmount)('', 100, 100), /أدخل مبلغ مقاصة/);
    strict_1.default.throws(() => (0, customerSupplierClearing_1.validateClearingAmount)(1.005, 100, 100), /منزلتين عشريتين/);
    strict_1.default.throws(() => (0, customerSupplierClearing_1.validateClearingAmount)(80.01, 125.5, 80), /أقصى مبلغ/);
    strict_1.default.throws(() => (0, customerSupplierClearing_1.validateClearingAmount)(1, 0, 80), /لا يوجد رصيد/);
});
