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
const node_crypto_1 = require("node:crypto");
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
const encryptAiKey = (apiKey) => {
    const secret = (0, node_crypto_1.createHash)('sha256').update(process.env.JWT_SECRET || 'alasly-ai-settings').digest();
    const iv = (0, node_crypto_1.randomBytes)(12);
    const cipher = (0, node_crypto_1.createCipheriv)('aes-256-gcm', secret, iv);
    const encrypted = Buffer.concat([cipher.update(apiKey, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
};
const decryptAiKey = (encryptedKey) => {
    if (!encryptedKey)
        return null;
    try {
        const [ivValue, tagValue, encryptedValue] = encryptedKey.split('.');
        if (!ivValue || !tagValue || !encryptedValue)
            return null;
        const secret = (0, node_crypto_1.createHash)('sha256').update(process.env.JWT_SECRET || 'alasly-ai-settings').digest();
        const decipher = (0, node_crypto_1.createDecipheriv)('aes-256-gcm', secret, Buffer.from(ivValue, 'base64'));
        decipher.setAuthTag(Buffer.from(tagValue, 'base64'));
        return Buffer.concat([decipher.update(Buffer.from(encryptedValue, 'base64')), decipher.final()]).toString('utf8');
    }
    catch {
        return null;
    }
};
router.get('/ai', async (req, res) => {
    if (!await requireAdmin(req, res))
        return;
    try {
        const setting = await prisma_1.prisma.aiSetting.findUnique({ where: { id: 1 } });
        res.json({
            configured: Boolean(setting?.encryptedKey),
            model: setting?.model || 'gemini-2.5-flash',
            enableSearch: setting?.enableSearch || false,
        });
    }
    catch (error) {
        console.error('Failed to load AI settings:', error);
        res.status(500).json({ error: 'تعذر تحميل إعدادات الذكاء الاصطناعي' });
    }
});
router.put('/ai', async (req, res) => {
    if (!await requireAdmin(req, res))
        return;
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const model = typeof req.body?.model === 'string' ? req.body.model.trim() : 'gemini-2.5-flash';
    const enableSearch = req.body?.enableSearch === true;
    if (model !== 'gemini-2.5-flash' || apiKey.length > 500) {
        return res.status(400).json({ error: 'إعدادات Gemini غير صالحة' });
    }
    try {
        const current = await prisma_1.prisma.aiSetting.findUnique({ where: { id: 1 } });
        await prisma_1.prisma.aiSetting.upsert({
            where: { id: 1 },
            create: {
                id: 1,
                encryptedKey: apiKey ? encryptAiKey(apiKey) : null,
                model,
                enableSearch,
            },
            update: {
                ...(apiKey ? { encryptedKey: encryptAiKey(apiKey) } : {}),
                model,
                enableSearch,
            },
        });
        res.json({
            configured: Boolean(apiKey || current?.encryptedKey),
            model,
            enableSearch,
        });
    }
    catch (error) {
        console.error('Failed to save AI settings:', error);
        res.status(500).json({ error: 'تعذر حفظ إعدادات الذكاء الاصطناعي' });
    }
});
router.post('/ai/test', async (req, res) => {
    if (!await requireAdmin(req, res))
        return;
    try {
        const setting = await prisma_1.prisma.aiSetting.findUnique({ where: { id: 1 } });
        const apiKey = typeof req.body?.apiKey === 'string' && req.body.apiKey.trim()
            ? req.body.apiKey.trim()
            : decryptAiKey(setting?.encryptedKey || null);
        if (!apiKey)
            return res.status(400).json({ error: 'أدخل مفتاح Gemini أولاً' });
        const requestedModel = typeof req.body?.model === 'string' && req.body.model.trim()
            ? req.body.model.trim()
            : setting?.model || 'gemini-2.5-flash';
        let availableModels = [];
        try {
            const listResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`, {
                method: 'GET',
                headers: { 'x-goog-api-key': apiKey, 'Accept': 'application/json' },
                signal: AbortSignal.timeout(20_000),
            });
            if (listResponse.ok) {
                const listPayload = await listResponse.json();
                availableModels = (listPayload.models || [])
                    .filter((model) => model.supportedGenerationMethods?.includes('generateContent'))
                    .map((model) => model.name?.replace(/^models\//, '') || '')
                    .filter((model) => model.length > 0);
            }
            else if ([400, 401, 403].includes(listResponse.status)) {
                const responseText = await listResponse.text();
                let details = responseText.slice(0, 500);
                try {
                    const parsed = JSON.parse(responseText);
                    if (parsed.error?.message)
                        details = parsed.error.message.slice(0, 500);
                }
                catch { }
                return res.status(502).json({
                    error: listResponse.status === 403
                        ? 'رفض Google المفتاح أو API غير مفعل للمفتاح'
                        : 'مفتاح Gemini غير صالح',
                    details,
                    status: listResponse.status,
                });
            }
        }
        catch {
            availableModels = [];
        }
        const models = [
            ...new Set([
                requestedModel,
                ...availableModels.filter((model) => model.includes('gemini')),
                'gemini-2.5-flash',
                'gemini-2.5-flash-lite',
                'gemini-2.0-flash',
            ]),
        ];
        let lastResponseText = '';
        for (const model of models) {
            for (const apiVersion of ['v1beta', 'v1']) {
                try {
                    const response = await fetch(`https://generativelanguage.googleapis.com/${apiVersion}/models/${model}:generateContent`, {
                        method: 'POST',
                        headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            systemInstruction: { parts: [{ text: 'أجب بكلمة واحدة فقط: جاهز.' }] },
                            contents: [{ role: 'user', parts: [{ text: 'اختبار الاتصال' }] }],
                            generationConfig: { temperature: 0, maxOutputTokens: 20 },
                        }),
                        signal: AbortSignal.timeout(20_000),
                    });
                    if (response.ok)
                        return res.json({ connected: true, model, apiVersion });
                    lastResponseText = await response.text();
                    if ([400, 401, 403, 404, 429].includes(response.status)) {
                        let details = lastResponseText.slice(0, 500);
                        try {
                            const parsed = JSON.parse(lastResponseText);
                            if (parsed.error?.message)
                                details = parsed.error.message.slice(0, 500);
                        }
                        catch { }
                        return res.status(502).json({
                            error: response.status === 403
                                ? 'رفض Google المفتاح أو API غير مفعل للمفتاح'
                                : response.status === 429
                                    ? 'تم تجاوز حصة أو حد Gemini للمفتاح'
                                    : response.status === 404
                                        ? 'الموديل أو عنوان Gemini API غير متاح في حسابك'
                                        : 'مفتاح Gemini أو إعداد النموذج غير صالح',
                            details,
                            status: response.status,
                        });
                    }
                }
                catch {
                    lastResponseText = 'تعذر الوصول إلى Google Gemini من الخادم';
                }
            }
        }
        return res.status(502).json({
            error: 'تعذر الاتصال أو لا يتوفر موديل Gemini متاح للمفتاح',
            details: lastResponseText.slice(0, 500),
        });
    }
    catch (error) {
        console.error('Gemini connection test failed:', error);
        res.status(502).json({ error: 'تعذر الاتصال بخدمة Gemini' });
    }
});
exports.default = router;
