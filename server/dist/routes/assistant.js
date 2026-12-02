"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = require("../lib/prisma");
const assistant_1 = require("../services/assistant");
const router = (0, express_1.Router)();
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 30;
const requestWindows = new Map();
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
        if (window.count >= RATE_LIMIT) {
            return res.status(429).json({ error: 'تم تجاوز عدد الأسئلة المسموح به مؤقتًا. حاول بعد دقيقة.' });
        }
        window.count += 1;
        const result = await (0, assistant_1.createAssistantReply)(messages);
        return res.json(result);
    }
    catch (error) {
        console.error('Assistant request failed:', error);
        return res.status(500).json({ error: 'تعذر إعداد إجابة المساعد.' });
    }
});
exports.default = router;
