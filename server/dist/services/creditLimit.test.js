"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const creditLimit_1 = require("./creditLimit");
(0, node_test_1.default)('parses non-negative credit limits to two decimal places, including zero', () => {
    strict_1.default.equal((0, creditLimit_1.parseCreditLimit)(0), 0);
    strict_1.default.equal((0, creditLimit_1.parseCreditLimit)(50000), 50000);
    strict_1.default.equal((0, creditLimit_1.parseCreditLimit)(1250.456), 1250.46);
});
(0, node_test_1.default)('rejects invalid credit limits', () => {
    for (const value of [-1, Number.NaN, Number.POSITIVE_INFINITY, '5000', Number.MAX_SAFE_INTEGER]) {
        strict_1.default.equal((0, creditLimit_1.parseCreditLimit)(value), null);
    }
});
