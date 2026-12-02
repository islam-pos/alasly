"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hashEstimateApprovalToken = exports.createEstimateApprovalToken = void 0;
const crypto_1 = require("crypto");
const createEstimateApprovalToken = () => (0, crypto_1.randomBytes)(32).toString('hex');
exports.createEstimateApprovalToken = createEstimateApprovalToken;
const hashEstimateApprovalToken = (token) => (0, crypto_1.createHash)('sha256').update(token).digest('hex');
exports.hashEstimateApprovalToken = hashEstimateApprovalToken;
