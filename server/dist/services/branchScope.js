"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveBranchId = exports.branchWhere = void 0;
const branchWhere = (req) => (req.authenticatedRole || req.user?.role) === 'admin'
    ? {}
    : { branchId: req.user?.branchId || '__NO_ASSIGNED_BRANCH__' };
exports.branchWhere = branchWhere;
const resolveBranchId = (req, requestedBranchId) => {
    if ((req.authenticatedRole || req.user?.role) === 'admin') {
        return typeof requestedBranchId === 'string' && requestedBranchId
            ? requestedBranchId
            : null;
    }
    return req.user?.branchId || null;
};
exports.resolveBranchId = resolveBranchId;
