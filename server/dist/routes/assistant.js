"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = require("../lib/prisma");
const auth_1 = require("../middleware/auth");
const branchScope_1 = require("../services/branchScope");
const assistant_1 = require("../services/assistant");
const assistantAgent_1 = require("../services/assistantAgent");
const aiConfig_1 = require("../services/aiConfig");
const router = (0, express_1.Router)();
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 30;
const requestWindows = new Map();
const consumeRateLimit = (userId) => {
    const now = Date.now();
    let window = requestWindows.get(userId);
    if (!window || now >= window.resetAt) {
        window = { count: 0, resetAt: now + RATE_WINDOW_MS };
        requestWindows.set(userId, window);
    }
    if (requestWindows.size > 2_000) {
        for (const [id, value] of requestWindows) {
            if (now >= value.resetAt)
                requestWindows.delete(id);
        }
    }
    if (window.count >= RATE_LIMIT)
        return false;
    window.count += 1;
    return true;
};
router.post('/chat', async (req, res) => {
    const userId = req.user?.id;
    if (!userId)
        return res.status(401).json({ error: 'يرجى تسجيل الدخول لاستخدام المساعد.' });
    try {
        const account = await prisma_1.prisma.user.findUnique({ where: { id: userId }, select: { active: true } });
        if (!account?.active)
            return res.status(401).json({ error: 'الحساب غير موجود أو غير نشط.' });
        const messages = (0, assistant_1.parseAssistantMessages)(req.body?.messages);
        if (!messages) {
            return res.status(400).json({ error: 'صيغة المحادثة غير صالحة أو تجاوزت الحد المسموح.' });
        }
        if (!consumeRateLimit(userId)) {
            return res.status(429).json({ error: 'تم تجاوز عدد الأسئلة المسموح به مؤقتًا. حاول بعد دقيقة.' });
        }
        const aiConfig = await (0, aiConfig_1.getGeminiConfig)();
        const result = await (0, assistantAgent_1.createAssistantAgentReply)(messages, {
            userId,
            userRole: req.authenticatedRole || req.user?.role || 'staff',
            permissions: req.rolePermissions || [],
            branchId: req.user?.branchId,
        }, aiConfig);
        return res.json(result);
    }
    catch (error) {
        console.error('Assistant request failed:', error);
        const message = error instanceof Error ? error.message : 'تعذر إعداد إجابة المساعد.';
        return res.status(502).json({ error: message });
    }
});
router.post('/confirm', async (req, res) => {
    const userId = req.user?.id;
    if (!userId)
        return res.status(401).json({ error: 'يرجى تسجيل الدخول لتأكيد العملية.' });
    const action = req.body?.action;
    if (!action || typeof action.toolName !== 'string' || typeof action.idempotencyKey !== 'string'
        || !action.data || typeof action.data !== 'object') {
        return res.status(400).json({ error: 'بيانات العملية المقترحة غير صالحة.' });
    }
    try {
        const result = await (0, assistantAgent_1.executeConfirmedAssistantAction)(action, {
            userId,
            userRole: req.authenticatedRole || req.user?.role || 'staff',
            permissions: req.rolePermissions || [],
            branchId: req.user?.branchId,
        });
        return res.json(result);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر تنفيذ العملية المؤكدة.';
        return res.status(400).json({ error: message });
    }
});
router.get('/repair-customers', auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_workshop'), async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (query.length < 2 || query.length > 100) {
        return res.status(400).json({ error: 'اكتب حرفين على الأقل للبحث عن العميل.' });
    }
    if (!req.user?.id)
        return res.status(401).json({ error: 'يرجى تسجيل الدخول.' });
    if (!consumeRateLimit(req.user.id)) {
        return res.status(429).json({ error: 'تم تجاوز عدد عمليات البحث المسموح بها مؤقتًا. حاول بعد دقيقة.' });
    }
    try {
        const customers = await prisma_1.prisma.customer.findMany({
            where: {
                active: true,
                OR: [
                    { name: { contains: query } },
                    { phone: { contains: query } },
                    { mobile: { contains: query } },
                    { code: { contains: query } },
                ],
            },
            select: { id: true, name: true, phone: true, mobile: true },
            orderBy: { name: 'asc' },
            take: 8,
        });
        return res.json({ customers });
    }
    catch (error) {
        console.error('Assistant repair customer search failed:', error);
        return res.status(500).json({ error: 'تعذر البحث عن العميل.' });
    }
});
router.get('/repair-vehicles', auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_workshop'), async (req, res) => {
    const customerId = typeof req.query.customerId === 'string' ? req.query.customerId.trim() : '';
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!customerId || query.length < 2 || query.length > 100) {
        return res.status(400).json({ error: 'اختر العميل واكتب حرفين على الأقل للبحث عن السيارة.' });
    }
    if (!req.user?.id)
        return res.status(401).json({ error: 'يرجى تسجيل الدخول.' });
    if (!consumeRateLimit(req.user.id)) {
        return res.status(429).json({ error: 'تم تجاوز عدد عمليات البحث المسموح بها مؤقتًا. حاول بعد دقيقة.' });
    }
    try {
        const vehicles = await prisma_1.prisma.vehicle.findMany({
            where: {
                customerId,
                OR: [
                    { plateNumber: { contains: query } },
                    { vin: { contains: query } },
                    { make: { contains: query } },
                    { model: { contains: query } },
                ],
            },
            select: {
                id: true,
                customerId: true,
                plateNumber: true,
                make: true,
                model: true,
                year: true,
                currentOdometer: true,
            },
            orderBy: { plateNumber: 'asc' },
            take: 8,
        });
        return res.json({ vehicles });
    }
    catch (error) {
        console.error('Assistant repair vehicle search failed:', error);
        return res.status(500).json({ error: 'تعذر البحث عن السيارة.' });
    }
});
router.post('/inventory-search', auth_1.loadUserPermissions, (0, auth_1.requirePermission)('manage_inventory'), async (req, res) => {
    const userId = req.user?.id;
    if (!userId)
        return res.status(401).json({ error: 'يرجى تسجيل الدخول لاستخدام المساعد.' });
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (query.length < 2 || query.length > 120) {
        return res.status(400).json({ error: 'اكتب اسم القطعة أو رقمها بطول لا يتجاوز 120 حرفًا.' });
    }
    if (!consumeRateLimit(userId)) {
        return res.status(429).json({ error: 'تم تجاوز عدد الأسئلة المسموح به مؤقتًا. حاول بعد دقيقة.' });
    }
    try {
        const items = await prisma_1.prisma.item.findMany({
            where: {
                active: true,
                OR: [
                    { nameAr: { contains: query } },
                    { nameEn: { contains: query } },
                    { sku: { contains: query } },
                    { barcode: { contains: query } },
                    { partNumber: { contains: query } },
                    { oemPartNumber: { contains: query } },
                ],
            },
            select: {
                sku: true,
                nameAr: true,
                nameEn: true,
                partNumber: true,
                defaultLocation: true,
                unit: { select: { name: true, symbol: true } },
                stockBalances: {
                    where: { warehouse: (0, branchScope_1.branchWhere)(req) },
                    select: {
                        quantity: true,
                        reservedQty: true,
                        warehouse: { select: { name: true } },
                    },
                },
            },
            orderBy: { nameAr: 'asc' },
            take: 8,
        });
        return res.json({
            query,
            items: items.map((item) => {
                const totalQuantity = item.stockBalances.reduce((sum, balance) => sum + balance.quantity, 0);
                const availableQuantity = item.stockBalances.reduce((sum, balance) => sum + balance.quantity - balance.reservedQty, 0);
                return {
                    sku: item.sku,
                    nameAr: item.nameAr,
                    nameEn: item.nameEn,
                    partNumber: item.partNumber,
                    defaultLocation: item.defaultLocation,
                    unit: item.unit,
                    totalQuantity,
                    availableQuantity,
                    warehouses: item.stockBalances.map((balance) => ({
                        name: balance.warehouse.name,
                        quantity: balance.quantity,
                        availableQuantity: balance.quantity - balance.reservedQty,
                    })),
                };
            }),
        });
    }
    catch (error) {
        console.error('Assistant inventory search failed:', error);
        return res.status(500).json({ error: 'تعذر البحث في المخزون.' });
    }
});
exports.default = router;
