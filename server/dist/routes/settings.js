"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = require("../lib/prisma");
const permissions_1 = require("../lib/permissions");
const notifications_1 = require("../services/notifications");
const whatsappQr_1 = require("../services/whatsappQr");
const telegramQr_1 = require("../services/telegramQr");
const offsiteBackups_1 = require("../services/offsiteBackups");
const whatsappDocuments_1 = require("../services/whatsappDocuments");
const router = (0, express_1.Router)();
const requireAdmin = async (req, res) => {
    if (!req.user) {
        res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً' });
        return false;
    }
    try {
        const user = await prisma_1.prisma.user.findUnique({
            where: { id: req.user.id },
            select: { active: true, role: { select: { name: true } } },
        });
        if (user?.active && user.role.name === 'admin')
            return true;
        res.status(403).json({ error: 'إدارة ربط التنبيهات متاحة لمدير النظام فقط' });
        return false;
    }
    catch (error) {
        console.error('Failed to authorize notification settings access:', error);
        res.status(500).json({ error: 'تعذر التحقق من صلاحية إدارة التنبيهات' });
        return false;
    }
};
router.get('/operations/health', async (req, res) => {
    if (!await requireAdmin(req, res))
        return;
    try {
        await prisma_1.prisma.$queryRaw `SELECT 1`;
        const [pendingNotifications, dueNotifications, oldestDue, offsite, integrations] = await Promise.all([
            prisma_1.prisma.notificationDelivery.count({ where: { status: 'PENDING' } }),
            prisma_1.prisma.notificationDelivery.count({ where: { status: 'PENDING', nextAttemptAt: { lte: new Date() } } }),
            prisma_1.prisma.notificationDelivery.findFirst({
                where: { status: 'PENDING', nextAttemptAt: { lte: new Date() } },
                orderBy: { nextAttemptAt: 'asc' },
                select: { nextAttemptAt: true },
            }),
            Promise.resolve((0, offsiteBackups_1.getOffsiteBackupStatus)()),
            (0, notifications_1.getIntegrationStatus)(),
        ]);
        res.json({
            checkedAt: new Date().toISOString(),
            uptimeSeconds: Math.floor(process.uptime()),
            services: {
                api: { status: 'HEALTHY' },
                database: { status: 'HEALTHY' },
                offsiteBackups: {
                    status: offsite.configured ? 'CONFIGURED' : 'NOT_CONFIGURED',
                    ...offsite,
                },
                notifications: {
                    status: dueNotifications > 0 ? 'NEEDS_ATTENTION' : 'HEALTHY',
                    pending: pendingNotifications,
                    due: dueNotifications,
                    oldestDueAt: oldestDue?.nextAttemptAt || null,
                },
                messaging: {
                    whatsapp: integrations.whatsapp.connected ? 'CONNECTED' : 'DISCONNECTED',
                    telegram: integrations.telegram.connected ? 'CONNECTED' : 'DISCONNECTED',
                },
            },
        });
    }
    catch (error) {
        console.error('Failed to load operations health:', error);
        res.status(500).json({ error: 'تعذر تحميل حالة تشغيل النظام' });
    }
});
router.get('/integrations', async (req, res) => {
    if (!await requireAdmin(req, res))
        return;
    try {
        res.json(await (0, notifications_1.getIntegrationStatus)());
    }
    catch (error) {
        console.error('Failed to load notification integrations:', error);
        res.status(500).json({ error: 'تعذر تحميل إعدادات التنبيهات' });
    }
});
router.put('/integrations', async (req, res) => {
    if (!await requireAdmin(req, res))
        return;
    try {
        res.json(await (0, notifications_1.saveIntegrationSettings)(req.body || {}));
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر حفظ إعدادات التنبيهات';
        res.status(400).json({ error: message });
    }
});
router.post('/integrations/documents/:type/:id/send', async (req, res) => {
    const authenticatedRequest = req;
    if (!authenticatedRequest.user) {
        res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً' });
        return;
    }
    const documentTypes = [
        'salesInvoice', 'quotation', 'repairOrder', 'purchaseRequest', 'purchaseInvoice', 'purchaseReturn',
    ];
    const requiredPermission = {
        salesInvoice: ['manage_sales'],
        quotation: ['manage_sales'],
        repairOrder: ['manage_workshop', 'manage_jobcards'],
        purchaseRequest: ['manage_purchases'],
        purchaseInvoice: ['manage_purchases'],
        purchaseReturn: ['manage_purchases'],
    };
    const formats = ['PDF', 'PNG', 'JPEG'];
    if (!documentTypes.includes(req.params.type)) {
        res.status(400).json({ error: 'نوع المستند غير معروف' });
        return;
    }
    const type = req.params.type;
    if (authenticatedRequest.authenticatedRole !== 'admin'
        && !requiredPermission[type].some((permission) => authenticatedRequest.rolePermissions?.includes(permission))) {
        res.status(403).json({ error: 'لا تملك صلاحية إرسال هذا النوع من المستندات' });
        return;
    }
    const format = req.body?.format;
    if (format !== undefined && !formats.includes(format)) {
        res.status(400).json({ error: 'صيغة المستند غير مدعومة' });
        return;
    }
    try {
        await (0, whatsappDocuments_1.sendWhatsappDocumentManually)(type, req.params.id, authenticatedRequest.user.id, format);
        res.status(202).json({ queued: true });
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر إرسال المستند عبر WhatsApp';
        res.status(400).json({ error: message });
    }
});
router.get('/integrations/documents/queue', async (req, res) => {
    if (!await requireAdmin(req, res))
        return;
    try {
        const deliveries = await prisma_1.prisma.whatsappDocumentDelivery.findMany({
            orderBy: { createdAt: 'desc' },
            take: 50,
            select: {
                id: true,
                documentType: true,
                documentId: true,
                recipient: true,
                format: true,
                status: true,
                attemptCount: true,
                lastError: true,
                sentAt: true,
                createdAt: true,
            },
        });
        res.json(deliveries);
    }
    catch (error) {
        console.error('Failed to load WhatsApp document delivery queue:', error);
        res.status(500).json({ error: 'تعذر تحميل سجل إرسال المستندات' });
    }
});
router.get('/integrations/whatsapp/qr', async (req, res) => {
    if (!await requireAdmin(req, res))
        return;
    try {
        res.json(await (0, whatsappQr_1.getWhatsappQrStatus)());
    }
    catch (error) {
        console.error('Failed to load WhatsApp QR status:', error);
        res.status(500).json({ error: 'تعذر تحميل حالة ربط WhatsApp' });
    }
});
router.post('/integrations/whatsapp/connect', async (req, res) => {
    if (!await requireAdmin(req, res))
        return;
    try {
        res.json(await (0, whatsappQr_1.startWhatsappQrPairing)());
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر بدء ربط WhatsApp';
        res.status(400).json({ error: message });
    }
});
router.delete('/integrations/whatsapp/connect', async (req, res) => {
    if (!await requireAdmin(req, res))
        return;
    try {
        res.json(await (0, whatsappQr_1.disconnectWhatsappQr)());
    }
    catch (error) {
        console.error('Failed to disconnect WhatsApp QR session:', error);
        res.status(500).json({ error: 'تعذر فصل حساب WhatsApp' });
    }
});
router.get('/integrations/telegram/qr', async (req, res) => {
    if (!await requireAdmin(req, res))
        return;
    try {
        res.json(await (0, telegramQr_1.getTelegramQrStatus)());
    }
    catch (error) {
        console.error('Failed to load Telegram QR status:', error);
        res.status(500).json({ error: 'تعذر تحميل حالة ربط Telegram' });
    }
});
router.post('/integrations/telegram/connect', async (req, res) => {
    if (!await requireAdmin(req, res))
        return;
    try {
        res.json(await (0, telegramQr_1.startTelegramQrPairing)());
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر بدء ربط Telegram';
        res.status(400).json({ error: message });
    }
});
router.post('/integrations/telegram/password', async (req, res) => {
    if (!await requireAdmin(req, res))
        return;
    try {
        res.json(await (0, telegramQr_1.submitTelegramQrPassword)(String(req.body?.password || '')));
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر التحقق من كلمة مرور Telegram';
        res.status(400).json({ error: message });
    }
});
router.delete('/integrations/telegram/connect', async (req, res) => {
    if (!await requireAdmin(req, res))
        return;
    try {
        res.json(await (0, telegramQr_1.disconnectTelegramQr)());
    }
    catch (error) {
        console.error('Failed to disconnect Telegram QR session:', error);
        res.status(500).json({ error: 'تعذر فصل حساب Telegram' });
    }
});
router.post('/integrations/test/:channel', async (req, res) => {
    if (!await requireAdmin(req, res))
        return;
    const channel = req.params.channel;
    if (channel !== 'whatsapp' && channel !== 'telegram') {
        res.status(400).json({ error: 'قناة التنبيه غير معروفة' });
        return;
    }
    try {
        res.json(await (0, notifications_1.testIntegration)(channel, req.body || {}));
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'فشل اختبار الاتصال';
        res.status(502).json({ error: message });
    }
});
router.get('/audit-logs', async (req, res) => {
    try {
        const { action, entity, limit = 50 } = req.query;
        const whereClause = {};
        if (action)
            whereClause.action = String(action);
        if (entity)
            whereClause.entity = String(entity);
        const logs = await prisma_1.prisma.auditLog.findMany({
            where: whereClause,
            include: { user: { select: { username: true, fullName: true } } },
            orderBy: { createdAt: 'desc' },
            take: parseInt(String(limit)),
        });
        res.json(logs);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.get('/permissions', (req, res) => {
    res.json(permissions_1.PERMISSIONS);
});
exports.default = router;
