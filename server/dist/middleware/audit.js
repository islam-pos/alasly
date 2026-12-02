"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.logAudit = logAudit;
const prisma_1 = require("../lib/prisma");
const notifications_1 = require("../services/notifications");
const requestContext_1 = require("./requestContext");
async function logAudit(params) {
    try {
        const changeSummary = params.changes
            ? Object.entries(params.changes)
                .map(([field, change]) => `${field}: ${JSON.stringify(change.before ?? null)} => ${JSON.stringify(change.after ?? null)}`)
                .join(' | ')
            : '';
        const details = [params.details, changeSummary ? `التغييرات: ${changeSummary}` : '']
            .filter(Boolean)
            .join('\n');
        const audit = await prisma_1.prisma.auditLog.create({
            data: {
                userId: params.userId || (0, requestContext_1.currentRequestUserId)() || null,
                action: params.action,
                entity: params.entity,
                entityId: params.entityId || null,
                details: details || null,
                ipAddress: params.ipAddress || null,
            },
        });
        void (0, notifications_1.notifyAuditActivity)(audit.id);
    }
    catch (error) {
        console.error('Audit Log Error:', error);
    }
}
