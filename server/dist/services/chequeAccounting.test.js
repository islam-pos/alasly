"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const chequeAccounting_1 = require("./chequeAccounting");
const accounting_1 = require("./accounting");
(0, node_test_1.default)('received cheque posting and reversal balance and restore customer debt', () => {
    const posting = (0, chequeAccounting_1.getChequePostingLines)('RECEIVED', 125.5, 'customer-1');
    const reversal = (0, chequeAccounting_1.getChequeReversalLines)('RECEIVED', 125.5, 'customer-1');
    strict_1.default.deepEqual((0, accounting_1.validateJournalLines)(posting), { debitTotal: 12550, creditTotal: 12550 });
    strict_1.default.deepEqual((0, accounting_1.validateJournalLines)(reversal), { debitTotal: 12550, creditTotal: 12550 });
    strict_1.default.equal(posting[0].accountCode, '1020');
    strict_1.default.equal(posting[1].accountCode, '1100');
    strict_1.default.equal(reversal[0].accountCode, '1100');
    strict_1.default.equal(reversal[1].accountCode, '1020');
    strict_1.default.equal(reversal[0].partnerId, 'customer-1');
});
(0, node_test_1.default)('issued cheque posting and reversal balance and restore supplier debt', () => {
    const posting = (0, chequeAccounting_1.getChequePostingLines)('ISSUED', 80, 'supplier-1');
    const reversal = (0, chequeAccounting_1.getChequeReversalLines)('ISSUED', 80, 'supplier-1');
    strict_1.default.deepEqual((0, accounting_1.validateJournalLines)(posting), { debitTotal: 8000, creditTotal: 8000 });
    strict_1.default.deepEqual((0, accounting_1.validateJournalLines)(reversal), { debitTotal: 8000, creditTotal: 8000 });
    strict_1.default.equal(posting[0].accountCode, '2000');
    strict_1.default.equal(posting[1].accountCode, '1020');
    strict_1.default.equal(reversal[0].accountCode, '1020');
    strict_1.default.equal(reversal[1].accountCode, '2000');
    strict_1.default.equal(reversal[1].partnerId, 'supplier-1');
});
(0, node_test_1.default)('cash-sale cheque journal lines do not invent customer subledger links', () => {
    const posting = (0, chequeAccounting_1.getChequePostingLines)('RECEIVED', 30);
    const reversal = (0, chequeAccounting_1.getChequeReversalLines)('RECEIVED', 30);
    strict_1.default.deepEqual((0, accounting_1.validateJournalLines)(posting), { debitTotal: 3000, creditTotal: 3000 });
    strict_1.default.deepEqual((0, accounting_1.validateJournalLines)(reversal), { debitTotal: 3000, creditTotal: 3000 });
    strict_1.default.equal(posting[1].partnerId, undefined);
    strict_1.default.equal(reversal[0].partnerId, undefined);
});
