"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseCreditLimit = void 0;
const MAX_CREDIT_LIMIT = Number.MAX_SAFE_INTEGER / 100;
const parseCreditLimit = (value) => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MAX_CREDIT_LIMIT) {
        return null;
    }
    return Math.round(value * 100) / 100;
};
exports.parseCreditLimit = parseCreditLimit;
