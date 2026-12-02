"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_assert_1 = require("node:assert");
const node_test_1 = require("node:test");
const estimateApprovalToken_1 = require("./estimateApprovalToken");
const loginRateLimit_1 = require("./loginRateLimit");
const vehicleValidation_1 = require("./vehicleValidation");
(0, node_test_1.test)('odometer readings accept missing values and valid non-negative integers', () => {
    node_assert_1.strict.equal((0, vehicleValidation_1.parseOdometerReading)(undefined), null);
    node_assert_1.strict.equal((0, vehicleValidation_1.parseOdometerReading)('0'), 0);
    node_assert_1.strict.equal((0, vehicleValidation_1.parseOdometerReading)('123456'), 123456);
});
(0, node_test_1.test)('odometer readings reject negative, fractional, unsafe, and implausibly large values', () => {
    for (const value of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, 1_500_001]) {
        node_assert_1.strict.throws(() => (0, vehicleValidation_1.parseOdometerReading)(value));
    }
});
(0, node_test_1.test)('estimate approval tokens are random and stored only as deterministic hashes', () => {
    const first = (0, estimateApprovalToken_1.createEstimateApprovalToken)();
    const second = (0, estimateApprovalToken_1.createEstimateApprovalToken)();
    node_assert_1.strict.equal(first.length, 64);
    node_assert_1.strict.notEqual(first, second);
    node_assert_1.strict.equal((0, estimateApprovalToken_1.hashEstimateApprovalToken)(first), (0, estimateApprovalToken_1.hashEstimateApprovalToken)(first));
    node_assert_1.strict.notEqual((0, estimateApprovalToken_1.hashEstimateApprovalToken)(first), first);
    node_assert_1.strict.notEqual((0, estimateApprovalToken_1.hashEstimateApprovalToken)(first), (0, estimateApprovalToken_1.hashEstimateApprovalToken)(second));
});
(0, node_test_1.test)('login attempts are throttled per key and reset after the configured window', () => {
    const limiter = new loginRateLimit_1.LoginAttemptLimiter(2, 1000);
    limiter.recordFailure('user', 100);
    node_assert_1.strict.equal(limiter.check('user', 200).blocked, false);
    limiter.recordFailure('user', 300);
    node_assert_1.strict.equal(limiter.check('user', 400).blocked, true);
    node_assert_1.strict.equal(limiter.check('user', 1400).blocked, false);
});
