"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.currentRequestUserId = exports.withRequestContext = void 0;
const async_hooks_1 = require("async_hooks");
const requestContext = new async_hooks_1.AsyncLocalStorage();
const withRequestContext = (req, _res, next) => {
    const userId = req.user?.id;
    if (!userId)
        return next();
    requestContext.run({ userId }, next);
};
exports.withRequestContext = withRequestContext;
const currentRequestUserId = () => requestContext.getStore()?.userId;
exports.currentRequestUserId = currentRequestUserId;
