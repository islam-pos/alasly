"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const trialIssues_1 = require("./trialIssues");
(0, node_test_1.default)('validates trial issue lines and rejects duplicate item lines', () => {
    strict_1.default.deepEqual((0, trialIssues_1.parseTrialIssueLines)([{ itemId: 'item-1', quantity: '2', unitPrice: '15.5' }]), [
        { itemId: 'item-1', quantity: 2, unitPrice: 15.5 },
    ]);
    strict_1.default.equal((0, trialIssues_1.parseTrialIssueLines)([
        { itemId: 'item-1', quantity: 1, unitPrice: 10 },
        { itemId: 'item-1', quantity: 1, unitPrice: 10 },
    ]), null);
});
(0, node_test_1.default)('creates invoice quantities only for pieces not returned', () => {
    strict_1.default.deepEqual((0, trialIssues_1.getTrialIssueInstalledItems)([
        { itemId: 'returned', quantity: 2, returnedQty: 2, unitPrice: 10 },
        { itemId: 'installed', quantity: 3, returnedQty: 1, unitPrice: 20 },
    ]), [{ itemId: 'installed', quantity: 2, unitPrice: 20 }]);
});
(0, node_test_1.default)('refuses to scan returns beyond the issued quantity', () => {
    strict_1.default.equal((0, trialIssues_1.nextTrialIssueReturnedQuantity)(2, 1), 2);
    strict_1.default.equal((0, trialIssues_1.nextTrialIssueReturnedQuantity)(2, 2), null);
});
