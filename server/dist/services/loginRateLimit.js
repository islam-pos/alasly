"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loginAttemptLimiter = exports.LoginAttemptLimiter = void 0;
class LoginAttemptLimiter {
    maxFailures;
    windowMs;
    attempts = new Map();
    constructor(maxFailures = 5, windowMs = 15 * 60 * 1000) {
        this.maxFailures = maxFailures;
        this.windowMs = windowMs;
    }
    check(key, now = Date.now()) {
        const window = this.attempts.get(key);
        if (!window || window.resetAt <= now) {
            this.attempts.delete(key);
            return { blocked: false, retryAfterSeconds: 0 };
        }
        if (window.failures < this.maxFailures)
            return { blocked: false, retryAfterSeconds: 0 };
        return { blocked: true, retryAfterSeconds: Math.max(1, Math.ceil((window.resetAt - now) / 1000)) };
    }
    recordFailure(key, now = Date.now()) {
        const current = this.attempts.get(key);
        if (!current || current.resetAt <= now) {
            this.attempts.set(key, { failures: 1, resetAt: now + this.windowMs });
        }
        else {
            current.failures += 1;
        }
    }
    clear(key) {
        this.attempts.delete(key);
    }
}
exports.LoginAttemptLimiter = LoginAttemptLimiter;
exports.loginAttemptLimiter = new LoginAttemptLimiter();
