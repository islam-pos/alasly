"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customerFeedback_1 = require("./customerFeedback");
(0, node_test_1.default)('repair feedback accepts whole-star ratings and normalizes optional comments', () => {
    strict_1.default.deepEqual((0, customerFeedback_1.normalizeRepairFeedback)(5, ' ممتاز '), {
        value: { rating: 5, comment: 'ممتاز' },
    });
    strict_1.default.deepEqual((0, customerFeedback_1.normalizeRepairFeedback)(4, ''), {
        value: { rating: 4, comment: null },
    });
});
(0, node_test_1.default)('repair feedback rejects invalid ratings and oversized or non-text comments', () => {
    strict_1.default.match((0, customerFeedback_1.normalizeRepairFeedback)(0, null).error || '', /من 1 إلى 5/);
    strict_1.default.match((0, customerFeedback_1.normalizeRepairFeedback)(4.5, null).error || '', /من 1 إلى 5/);
    strict_1.default.match((0, customerFeedback_1.normalizeRepairFeedback)(4, 'x'.repeat(501)).error || '', /500 حرف/);
    strict_1.default.match((0, customerFeedback_1.normalizeRepairFeedback)(4, 12).error || '', /غير صالحة/);
});
