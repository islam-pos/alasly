"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.idempotencyMiddleware = exports.createIdempotencyMiddleware = void 0;
const crypto_1 = require("crypto");
const prisma_1 = require("../lib/prisma");
const isUniqueConstraintError = (error) => Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'P2002');
const sendExistingReceipt = (req, res, receipt, requestHash) => {
    if (receipt.requestHash !== requestHash) {
        return res.status(409).json({ error: 'مفتاح العملية مستخدم مسبقاً لبيانات مختلفة.' });
    }
    if (receipt.status !== 'COMPLETED' || receipt.responseStatus === null) {
        return res.status(409).json({
            error: 'تعذر التحقق من نتيجة محاولة سابقة؛ راجع السجل قبل إعادة العملية لتجنب التكرار.',
            code: 'OFFLINE_OPERATION_REQUIRES_REVIEW',
        });
    }
    res.setHeader('Idempotency-Replayed', 'true');
    if (receipt.responseStatus === 204)
        return res.status(204).end();
    return res
        .status(receipt.responseStatus)
        .type('application/json')
        .send(receipt.responseBody ?? 'null');
};
const createIdempotencyMiddleware = (receipts) => async (req, res, next) => {
    const key = req.header('Idempotency-Key');
    if (!key)
        return next();
    if (!req.user?.id || !/^[A-Za-z0-9._:-]{1,128}$/.test(key)) {
        return res.status(400).json({ error: 'مفتاح العملية غير صالح.' });
    }
    const requestHash = (0, crypto_1.createHash)('sha256')
        .update(JSON.stringify({ method: req.method, url: req.originalUrl, body: req.body }))
        .digest('hex');
    try {
        const existing = await receipts.findByKey(req.user.id, key);
        if (existing)
            return sendExistingReceipt(req, res, existing, requestHash);
        if (req.header('X-AutoCare-Offline') === '1'
            && ['PUT', 'PATCH', 'DELETE'].includes(req.method)
            && req.header('X-AutoCare-Manual-Review') !== '1') {
            return res.status(409).json({
                error: 'تتطلب هذه العملية مراجعة يدوية قبل إرسالها من طابور العمل دون اتصال.',
                code: 'OFFLINE_OPERATION_REQUIRES_REVIEW',
            });
        }
        try {
            await receipts.create({ userId: req.user.id, key, requestHash, status: 'PROCESSING' });
        }
        catch (error) {
            if (!isUniqueConstraintError(error))
                throw error;
            const racedReceipt = await receipts.findByKey(req.user.id, key);
            if (racedReceipt)
                return sendExistingReceipt(req, res, racedReceipt, requestHash);
            throw error;
        }
        let responseBody = null;
        const originalJson = res.json.bind(res);
        res.json = ((body) => {
            responseBody = body === undefined ? null : JSON.stringify(body);
            return originalJson(body);
        });
        res.once('finish', () => {
            if (res.statusCode >= 500)
                return;
            void receipts.update(req.user.id, key, {
                status: 'COMPLETED',
                responseStatus: res.statusCode,
                responseBody,
            }).catch((error) => {
                console.error('Could not persist an idempotency response; the operation remains locked for review:', error);
            });
        });
        return next();
    }
    catch (error) {
        return next(error);
    }
};
exports.createIdempotencyMiddleware = createIdempotencyMiddleware;
const prismaReceiptStore = {
    findByKey: (userId, key) => prisma_1.prisma.offlineMutationReceipt.findUnique({
        where: { userId_key: { userId, key } },
    }),
    create: (data) => prisma_1.prisma.offlineMutationReceipt.create({ data }),
    update: (userId, key, data) => prisma_1.prisma.offlineMutationReceipt.update({
        where: { userId_key: { userId, key } },
        data,
    }),
};
exports.idempotencyMiddleware = (0, exports.createIdempotencyMiddleware)(prismaReceiptStore);
