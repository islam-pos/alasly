"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const posPaymentAllocation_1 = require("./posPaymentAllocation");
(0, node_test_1.default)('allocates cash, card, and InstaPay while leaving the unpaid remainder as credit', () => {
    strict_1.default.deepEqual((0, posPaymentAllocation_1.calculatePosPaymentAllocation)({
        grandTotal: 1000,
        paymentMethod: 'SPLIT',
        cashPaid: 200,
        cardPaid: 300,
        bankPaid: 150,
    }), {
        cash: 200,
        card: 300,
        bank: 150,
        paid: 650,
        remainingAmount: 350,
    });
});
(0, node_test_1.default)('rounds split tenders to piastres', () => {
    strict_1.default.deepEqual((0, posPaymentAllocation_1.calculatePosPaymentAllocation)({
        grandTotal: 10,
        paymentMethod: 'SPLIT',
        cashPaid: 1.006,
        cardPaid: 8.994,
    }), {
        cash: 1.01,
        card: 8.99,
        bank: 0,
        paid: 10,
        remainingAmount: 0,
    });
});
(0, node_test_1.default)('rejects invalid tender values and overpayment', () => {
    strict_1.default.equal((0, posPaymentAllocation_1.calculatePosPaymentAllocation)({
        grandTotal: 100,
        paymentMethod: 'SPLIT',
        cashPaid: -1,
    }), null);
    strict_1.default.equal((0, posPaymentAllocation_1.calculatePosPaymentAllocation)({
        grandTotal: 100,
        paymentMethod: 'SPLIT',
        cashPaid: 60,
        cardPaid: 30,
        bankPaid: 10.01,
    }), null);
});
(0, node_test_1.default)('allocates single-method and credit checkouts consistently', () => {
    strict_1.default.deepEqual((0, posPaymentAllocation_1.calculatePosPaymentAllocation)({ grandTotal: 75.5, paymentMethod: 'CASH' }), {
        cash: 75.5,
        card: 0,
        bank: 0,
        paid: 75.5,
        remainingAmount: 0,
    });
    strict_1.default.deepEqual((0, posPaymentAllocation_1.calculatePosPaymentAllocation)({ grandTotal: 75.5, paymentMethod: 'CREDIT' }), {
        cash: 0,
        card: 0,
        bank: 0,
        paid: 0,
        remainingAmount: 75.5,
    });
});
