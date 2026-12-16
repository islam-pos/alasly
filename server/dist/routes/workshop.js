"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const crypto_1 = require("crypto");
const promises_1 = require("fs/promises");
const path_1 = __importDefault(require("path"));
const prisma_1 = require("../lib/prisma");
const whatsappDocuments_1 = require("../services/whatsappDocuments");
const audit_1 = require("../middleware/audit");
const documentNumbers_1 = require("../services/documentNumbers");
const accounting_1 = require("../services/accounting");
const branchScope_1 = require("../services/branchScope");
const vehicleValidation_1 = require("../services/vehicleValidation");
const repairEstimates_1 = require("../services/repairEstimates");
const workshopStages_1 = require("../services/workshopStages");
const inventoryLots_1 = require("../services/inventoryLots");
const customerCreditLimit_1 = require("../services/customerCreditLimit");
const workshopPartRequests_1 = require("../services/workshopPartRequests");
const router = (0, express_1.Router)();
const attachmentDirectory = path_1.default.join(process.env.DATA_DIR || (process.env.NODE_ENV === 'production' ? '/data' : path_1.default.resolve(process.cwd(), 'data')), 'repair-attachments');
const workshopError = (statusCode, message) => Object.assign(new Error(message), { statusCode });
router.get('/service-bays', async (req, res) => {
    try {
        const bays = await prisma_1.prisma.workshopServiceBay.findMany({
            where: (0, branchScope_1.branchWhere)(req),
            include: {
                currentRepairOrder: {
                    select: {
                        id: true,
                        orderNumber: true,
                        status: true,
                        customer: { select: { name: true } },
                        vehicle: { select: { plateNumber: true, make: true, model: true } },
                    },
                },
            },
            orderBy: { name: 'asc' },
        });
        res.json(bays);
    }
    catch (error) {
        console.error('Workshop service bays load failed:', error);
        res.status(500).json({ error: 'تعذر تحميل باكيات الورشة' });
    }
});
router.patch('/job-cards/:id/parts/:partId/catalog-item', async (req, res) => {
    const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId.trim() : '';
    if (!itemId)
        return res.status(400).json({ error: 'اختر صنفًا مخزنيًا لربطه بالبند الحر' });
    try {
        const [order, item, part] = await Promise.all([
            prisma_1.prisma.repairOrder.findFirst({
                where: { id: req.params.id, ...(0, branchScope_1.branchWhere)(req) },
                select: { id: true, status: true, orderNumber: true },
            }),
            prisma_1.prisma.item.findFirst({
                where: { id: itemId, active: true },
                select: { id: true, nameAr: true, sellPrice: true, avgCost: true },
            }),
            prisma_1.prisma.repairPart.findFirst({
                where: { id: req.params.partId, repairOrderId: req.params.id },
                select: { id: true, itemId: true, requestedQty: true, issuedQty: true, usedQty: true, returnedQty: true },
            }),
        ]);
        if (!order)
            return res.status(404).json({ error: 'أمر الإصلاح غير موجود أو خارج فرعك' });
        if (['CLOSED', 'CANCELLED'].includes(order.status)) {
            return res.status(409).json({ error: 'لا يمكن ربط بند بأمر إصلاح مغلق أو ملغى' });
        }
        if (!part)
            return res.status(404).json({ error: 'بند قطع الغيار غير موجود في أمر الإصلاح' });
        if (part.itemId || part.issuedQty > 0 || part.usedQty > 0 || part.returnedQty > 0) {
            return res.status(409).json({ error: 'يمكن ربط بند حر غير مصروف فقط بصنف مخزني' });
        }
        if (!item)
            return res.status(404).json({ error: 'الصنف المخزني غير موجود أو مؤرشف' });
        const updated = await prisma_1.prisma.repairPart.updateMany({
            where: {
                id: part.id,
                itemId: null,
                issuedQty: 0,
                usedQty: 0,
                returnedQty: 0,
            },
            data: {
                itemId: item.id,
                unitPrice: item.sellPrice,
                costPrice: item.avgCost,
                total: item.sellPrice * part.requestedQty,
            },
        });
        if (updated.count !== 1)
            return res.status(409).json({ error: 'تم تعديل بند قطع الغيار؛ حدّث الصفحة ثم حاول مجددًا' });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'LINK_WORKSHOP_PART_ITEM',
            entity: 'RepairOrder',
            entityId: order.id,
            details: `ربط بند قطع غيار في أمر الإصلاح ${order.orderNumber} بالصنف ${item.nameAr}`,
            ipAddress: req.ip,
        });
        const result = await prisma_1.prisma.repairPart.findUnique({
            where: { id: part.id },
            include: { item: true, warehouse: true },
        });
        res.json(result);
    }
    catch (error) {
        console.error('Linking workshop free part to inventory item failed:', error);
        res.status(500).json({ error: 'تعذر ربط البند الحر بالصنف المخزني' });
    }
});
router.patch('/job-cards/:id/parts/:partId/price', async (req, res) => {
    const unitPrice = Number(req.body?.unitPrice);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        return res.status(400).json({ error: 'سعر القطعة يجب أن يكون رقمًا غير سالب' });
    }
    const roundedUnitPrice = Math.round((unitPrice + Number.EPSILON) * 100) / 100;
    try {
        const updatedPart = await prisma_1.prisma.$transaction(async (tx) => {
            const order = await tx.repairOrder.findFirst({
                where: { id: req.params.id, ...(0, branchScope_1.branchWhere)(req) },
                select: {
                    id: true,
                    orderNumber: true,
                    status: true,
                    totalLabor: true,
                    discount: true,
                    taxAmount: true,
                    salesInvoice: { select: { id: true } },
                },
            });
            if (!order)
                throw workshopError(404, 'أمر الإصلاح غير موجود أو خارج فرعك');
            if (['CLOSED', 'CANCELLED'].includes(order.status) || order.salesInvoice) {
                throw workshopError(409, 'لا يمكن تعديل سعر قطعة في أمر إصلاح مغلق أو تمت فوترته');
            }
            const part = await tx.repairPart.findFirst({
                where: { id: req.params.partId, repairOrderId: order.id },
                select: { id: true, estimateItemId: true, requestedQty: true, unitPrice: true, item: { select: { nameAr: true } }, description: true },
            });
            if (!part)
                throw workshopError(404, 'القطعة غير موجودة في أمر الإصلاح');
            if (part.estimateItemId) {
                throw workshopError(409, 'عدّل سعر هذه القطعة من عرض السعر لإرسال التعديل إلى العميل للموافقة');
            }
            const result = await tx.repairPart.updateMany({
                where: { id: part.id, unitPrice: part.unitPrice, requestedQty: part.requestedQty },
                data: {
                    unitPrice: roundedUnitPrice,
                    total: Math.round((roundedUnitPrice * part.requestedQty + Number.EPSILON) * 100) / 100,
                },
            });
            if (result.count !== 1)
                throw workshopError(409, 'تغيرت بيانات القطعة؛ حدّث الصفحة ثم حاول مجددًا');
            const parts = await tx.repairPart.aggregate({
                where: { repairOrderId: order.id },
                _sum: { total: true },
            });
            const totalParts = parts._sum.total || 0;
            await tx.repairOrder.update({
                where: { id: order.id },
                data: {
                    totalParts,
                    grandTotal: Math.max(0, totalParts + order.totalLabor - order.discount + order.taxAmount),
                },
            });
            return {
                orderId: order.id,
                orderNumber: order.orderNumber,
                partName: part.item?.nameAr || part.description || 'قطعة غيار',
            };
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'UPDATE_WORKSHOP_PART_PRICE',
            entity: 'RepairOrder',
            entityId: updatedPart.orderId,
            details: `تعديل سعر القطعة ${updatedPart.partName} في أمر الإصلاح ${updatedPart.orderNumber} إلى ${roundedUnitPrice} ج.م`,
            ipAddress: req.ip,
        });
        res.json({ success: true, unitPrice: roundedUnitPrice });
    }
    catch (error) {
        if (typeof error?.statusCode === 'number') {
            return res.status(error.statusCode).json({ error: error.message });
        }
        console.error('Updating workshop part price failed:', error);
        res.status(500).json({ error: 'تعذر تعديل سعر القطعة في أمر الإصلاح' });
    }
});
router.delete('/job-cards/:id/parts/:partId', async (req, res) => {
    try {
        const deletedPart = await prisma_1.prisma.$transaction(async (tx) => {
            const order = await tx.repairOrder.findFirst({
                where: { id: req.params.id, ...(0, branchScope_1.branchWhere)(req) },
                select: { id: true, orderNumber: true, status: true },
            });
            if (!order)
                throw workshopError(404, 'أمر الإصلاح غير موجود أو خارج فرعك');
            if (['CLOSED', 'CANCELLED'].includes(order.status)) {
                throw workshopError(409, 'لا يمكن حذف صنف من أمر إصلاح مغلق أو ملغى');
            }
            const part = await tx.repairPart.findFirst({
                where: { id: req.params.partId, repairOrderId: order.id },
                select: {
                    id: true,
                    description: true,
                    issuedQty: true,
                    usedQty: true,
                    returnedQty: true,
                    item: { select: { nameAr: true } },
                },
            });
            if (!part)
                throw workshopError(404, 'الصنف غير موجود في أمر الإصلاح');
            if (part.issuedQty > 0 || part.usedQty > 0 || part.returnedQty > 0) {
                throw workshopError(409, 'لا يمكن حذف صنف بدأت عليه حركة مخزنية');
            }
            const result = await tx.repairPart.deleteMany({
                where: {
                    id: part.id,
                    repairOrderId: order.id,
                    issuedQty: 0,
                    usedQty: 0,
                    returnedQty: 0,
                },
            });
            if (result.count !== 1)
                throw workshopError(409, 'تغيرت حركة الصنف؛ حدّث الصفحة ثم حاول مجددًا');
            return {
                orderId: order.id,
                orderNumber: order.orderNumber,
                partName: part.item?.nameAr || part.description || 'قطعة غيار',
            };
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'DELETE_WORKSHOP_PART',
            entity: 'RepairOrder',
            entityId: deletedPart.orderId,
            details: `حذف القطعة ${deletedPart.partName} من أمر الإصلاح ${deletedPart.orderNumber}`,
            ipAddress: req.ip,
        });
        res.json({ success: true });
    }
    catch (error) {
        if (typeof error?.statusCode === 'number') {
            return res.status(error.statusCode).json({ error: error.message });
        }
        console.error('Deleting workshop part failed:', error);
        res.status(500).json({ error: 'تعذر حذف الصنف من أمر الإصلاح' });
    }
});
router.post('/service-bays', async (req, res) => {
    const name = req.body?.name;
    const isAdmin = (req.authenticatedRole || req.user?.role) === 'admin';
    const branchId = (0, branchScope_1.resolveBranchId)(req, req.body?.branchId);
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) {
        return res.status(400).json({ error: 'اسم الباكية مطلوب وبحد أقصى 120 حرفًا' });
    }
    if (!isAdmin && !branchId)
        return res.status(403).json({ error: 'يجب ربط المستخدم بفرع قبل إنشاء باكيات' });
    try {
        if (branchId) {
            const branch = await prisma_1.prisma.branch.findFirst({ where: { id: branchId, active: true }, select: { id: true } });
            if (!branch)
                return res.status(400).json({ error: 'الفرع المحدد غير موجود أو غير نشط' });
        }
        const bay = await prisma_1.prisma.workshopServiceBay.create({
            data: { name: name.trim(), branchId },
        });
        await (0, audit_1.logAudit)({
            action: 'CREATE',
            entity: 'WorkshopServiceBay',
            entityId: bay.id,
            details: `إضافة باكية ورشة: ${bay.name}`,
        });
        res.status(201).json(bay);
    }
    catch (error) {
        if (error.code === 'P2002')
            return res.status(409).json({ error: 'اسم الباكية مستخدم بالفعل' });
        console.error('Workshop service bay creation failed:', error);
        res.status(500).json({ error: 'تعذر إنشاء باكية الورشة' });
    }
});
router.patch('/service-bays/:id', async (req, res) => {
    const { name, active } = req.body || {};
    if ((name !== undefined && (typeof name !== 'string' || !name.trim() || name.trim().length > 120))
        || (active !== undefined && typeof active !== 'boolean')
        || (name === undefined && active === undefined)) {
        return res.status(400).json({ error: 'بيانات تحديث الباكية غير صحيحة' });
    }
    try {
        const bay = await prisma_1.prisma.workshopServiceBay.findFirst({
            where: { id: req.params.id, ...(0, branchScope_1.branchWhere)(req) },
            select: { id: true, currentRepairOrderId: true },
        });
        if (!bay)
            return res.status(404).json({ error: 'الباكية غير موجودة' });
        if (active === false && bay.currentRepairOrderId) {
            return res.status(409).json({ error: 'أفرغ الباكية من أمر الإصلاح قبل إيقافها' });
        }
        const updated = await prisma_1.prisma.workshopServiceBay.update({
            where: { id: bay.id },
            data: {
                ...(name !== undefined ? { name: name.trim() } : {}),
                ...(active !== undefined ? { active } : {}),
            },
        });
        await (0, audit_1.logAudit)({
            action: 'UPDATE',
            entity: 'WorkshopServiceBay',
            entityId: updated.id,
            details: `تحديث باكية الورشة: ${updated.name}`,
        });
        res.json(updated);
    }
    catch (error) {
        if (error.code === 'P2002')
            return res.status(409).json({ error: 'اسم الباكية مستخدم بالفعل' });
        console.error('Workshop service bay update failed:', error);
        res.status(500).json({ error: 'تعذر تحديث باكية الورشة' });
    }
});
router.patch('/job-cards/:id/service-bay', async (req, res) => {
    const serviceBayId = req.body?.serviceBayId;
    if (serviceBayId !== null && serviceBayId !== '' && typeof serviceBayId !== 'string') {
        return res.status(400).json({ error: 'معرّف الباكية غير صالح' });
    }
    try {
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            const jobCard = await tx.repairOrder.findFirst({
                where: { id: req.params.id, ...(0, branchScope_1.branchWhere)(req) },
                select: { id: true, orderNumber: true, branchId: true, status: true },
            });
            if (!jobCard)
                throw workshopError(404, 'أمر الإصلاح غير موجود');
            const targetId = serviceBayId || null;
            if (targetId && ['CLOSED', 'CANCELLED'].includes(jobCard.status)) {
                throw workshopError(409, 'لا يمكن إسناد أمر إصلاح مغلق أو ملغى إلى باكية');
            }
            let target = null;
            if (targetId) {
                target = await tx.workshopServiceBay.findFirst({
                    where: { id: targetId, branchId: jobCard.branchId, active: true },
                    select: { id: true, name: true, currentRepairOrderId: true },
                });
                if (!target)
                    throw workshopError(404, 'الباكية غير موجودة أو غير نشطة في فرع أمر الإصلاح');
                if (target.currentRepairOrderId && target.currentRepairOrderId !== jobCard.id) {
                    throw workshopError(409, 'الباكية مشغولة بأمر إصلاح آخر');
                }
                if (target.currentRepairOrderId === jobCard.id)
                    return target;
            }
            await tx.workshopServiceBay.updateMany({
                where: { currentRepairOrderId: jobCard.id },
                data: { currentRepairOrderId: null },
            });
            if (!target)
                return null;
            const claimed = await tx.workshopServiceBay.updateMany({
                where: { id: target.id, active: true, currentRepairOrderId: null },
                data: { currentRepairOrderId: jobCard.id },
            });
            if (claimed.count !== 1)
                throw workshopError(409, 'تم شغل الباكية للتو؛ اختر باكية أخرى');
            return target;
        });
        await (0, audit_1.logAudit)({
            action: 'ASSIGN_SERVICE_BAY',
            entity: 'RepairOrder',
            entityId: req.params.id,
            details: result ? `إسناد أمر الإصلاح إلى باكية ${result.name}` : 'إخلاء باكية أمر الإصلاح',
        });
        res.json({ success: true, serviceBay: result });
    }
    catch (error) {
        if (error.statusCode)
            return res.status(error.statusCode).json({ error: error.message });
        console.error('Workshop service bay assignment failed:', error);
        res.status(500).json({ error: 'تعذر تحديث إسناد باكية الورشة' });
    }
});
router.get('/labor-services', async (req, res) => {
    try {
        const services = await prisma_1.prisma.repairLabor.groupBy({
            by: ['serviceName'],
            where: {
                serviceName: { not: '' },
                repairOrder: { is: (0, branchScope_1.branchWhere)(req) },
            },
            _count: { id: true },
            _avg: { rate: true },
            orderBy: { _count: { id: 'desc' } },
            take: 500,
        });
        res.json({
            services: services.map((service) => ({
                name: service.serviceName,
                rate: service._avg.rate || 0,
            })),
        });
    }
    catch (error) {
        console.error('Workshop labor services load failed:', error);
        res.status(500).json({ error: 'تعذر تحميل قائمة خدمات وأجور الورشة' });
    }
});
router.get('/service-packages', async (_req, res) => {
    try {
        const packages = await prisma_1.prisma.workshopServicePackage.findMany({
            where: { active: true },
            orderBy: { name: 'asc' },
        });
        res.json(packages);
    }
    catch (error) {
        console.error('Workshop service packages load failed:', error);
        res.status(500).json({ error: 'تعذر تحميل باقات الخدمات' });
    }
});
router.post('/service-packages', async (req, res) => {
    const { name, description, standardHours, rate } = req.body || {};
    const hours = Number(standardHours);
    const price = Number(rate);
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 120
        || !Number.isFinite(hours) || hours <= 0 || hours > 1000
        || !Number.isFinite(price) || price < 0) {
        return res.status(400).json({ error: 'اسم الباقة والساعات القياسية والسعر بيانات مطلوبة وصحيحة' });
    }
    try {
        const servicePackage = await prisma_1.prisma.workshopServicePackage.create({
            data: {
                name: name.trim(),
                description: typeof description === 'string' ? description.trim().slice(0, 1000) || null : null,
                standardHours: hours,
                rate: price,
            },
        });
        res.status(201).json(servicePackage);
    }
    catch (error) {
        res.status(400).json({ error: error.code === 'P2002' ? 'اسم الباقة مستخدم بالفعل' : 'تعذر حفظ باقة الخدمة' });
    }
});
router.patch('/service-packages/:id', async (req, res) => {
    const { name, description, standardHours, rate, active } = req.body || {};
    const hours = standardHours === undefined ? undefined : Number(standardHours);
    const price = rate === undefined ? undefined : Number(rate);
    if ((name !== undefined && (typeof name !== 'string' || !name.trim() || name.trim().length > 120))
        || (hours !== undefined && (!Number.isFinite(hours) || hours <= 0 || hours > 1000))
        || (price !== undefined && (!Number.isFinite(price) || price < 0))
        || (active !== undefined && typeof active !== 'boolean')) {
        return res.status(400).json({ error: 'بيانات الباقة غير صحيحة' });
    }
    try {
        const servicePackage = await prisma_1.prisma.workshopServicePackage.update({
            where: { id: req.params.id },
            data: {
                ...(name !== undefined ? { name: name.trim() } : {}),
                ...(description !== undefined ? { description: typeof description === 'string' ? description.trim().slice(0, 1000) || null : null } : {}),
                ...(hours !== undefined ? { standardHours: hours } : {}),
                ...(price !== undefined ? { rate: price } : {}),
                ...(active !== undefined ? { active } : {}),
            },
        });
        res.json(servicePackage);
    }
    catch (error) {
        res.status(error.code === 'P2025' ? 404 : 400).json({ error: error.code === 'P2025' ? 'الباقة غير موجودة' : 'تعذر تحديث باقة الخدمة' });
    }
});
router.get('/parts/requests', async (req, res) => {
    try {
        const parts = await prisma_1.prisma.repairPart.findMany({
            where: { repairOrder: (0, branchScope_1.branchWhere)(req) },
            select: {
                id: true,
                repairOrderId: true,
                itemId: true,
                description: true,
                warehouseId: true,
                requestedQty: true,
                issuedQty: true,
                usedQty: true,
                returnedQty: true,
                status: true,
                requestedById: true,
                createdAt: true,
                item: { select: { id: true, nameAr: true, sku: true, barcode: true } },
                warehouse: { select: { id: true, name: true } },
                repairOrder: {
                    select: {
                        id: true,
                        orderNumber: true,
                        status: true,
                        customer: { select: { name: true } },
                        vehicle: { select: { plateNumber: true } },
                    },
                },
            },
            orderBy: { createdAt: 'desc' },
            take: 500,
        });
        const requesterIds = [...new Set(parts.map((part) => part.requestedById).filter((id) => Boolean(id)))];
        const requesters = requesterIds.length
            ? await prisma_1.prisma.user.findMany({
                where: { id: { in: requesterIds } },
                select: { id: true, fullName: true },
            })
            : [];
        const requesterNames = new Map(requesters.map((user) => [user.id, user.fullName]));
        res.json({
            requests: parts.map((part) => ({
                ...part,
                requestedByName: part.requestedById ? requesterNames.get(part.requestedById) || 'مستخدم سابق' : 'طلب من عرض سعر معتمد',
                remainingQty: Math.max(0, part.requestedQty - part.issuedQty),
            })),
        });
    }
    catch (error) {
        console.error('Workshop part requests load failed:', error);
        res.status(500).json({ error: 'تعذر تحميل طلبات قطع الورشة' });
    }
});
router.post('/parts/requests', async (req, res) => {
    const repairOrderId = req.body?.repairOrderId;
    if (typeof repairOrderId !== 'string' || !repairOrderId.trim()) {
        return res.status(400).json({ error: 'حدد أمر الإصلاح وقطعة واحدة على الأقل للطلب' });
    }
    let normalizedItems;
    try {
        normalizedItems = (0, workshopPartRequests_1.normalizeWorkshopPartRequestItems)(req.body?.items);
    }
    catch (validationError) {
        return res.status(400).json({ error: validationError instanceof Error ? validationError.message : 'بيانات أصناف طلب الورشة غير صالحة' });
    }
    const requestedItemIds = normalizedItems.map((entry) => entry.itemId).filter((itemId) => Boolean(itemId));
    if (new Set(requestedItemIds).size !== requestedItemIds.length) {
        return res.status(400).json({ error: 'لا تكرر الصنف نفسه في الطلب؛ اجمع الكمية في سطر واحد' });
    }
    try {
        const repairOrder = await prisma_1.prisma.repairOrder.findFirst({
            where: { id: repairOrderId, ...(0, branchScope_1.branchWhere)(req) },
            select: { id: true, orderNumber: true, status: true },
        });
        if (!repairOrder)
            return res.status(404).json({ error: 'أمر الإصلاح غير موجود أو خارج فرعك' });
        if (repairOrder.status === 'CLOSED' || repairOrder.status === 'CANCELLED') {
            return res.status(400).json({ error: 'لا يمكن طلب قطع لأمر إصلاح مغلق أو ملغى' });
        }
        const items = await prisma_1.prisma.item.findMany({
            where: { id: { in: requestedItemIds }, active: true },
            select: { id: true, sellPrice: true, avgCost: true },
        });
        if (items.length !== requestedItemIds.length) {
            return res.status(400).json({ error: 'يوجد صنف غير موجود أو مؤرشف ضمن الطلب' });
        }
        const itemsById = new Map(items.map((item) => [item.id, item]));
        const createdParts = await prisma_1.prisma.$transaction(async (tx) => {
            const created = [];
            for (const entry of normalizedItems) {
                const item = entry.itemId ? itemsById.get(entry.itemId) : null;
                created.push(await tx.repairPart.create({
                    data: {
                        repairOrderId,
                        itemId: item?.id || null,
                        description: item?.id ? null : entry.description,
                        requestedQty: entry.quantity,
                        unitPrice: item?.sellPrice || 0,
                        costPrice: item?.avgCost || 0,
                        total: (item?.sellPrice || 0) * entry.quantity,
                        status: 'REQUESTED',
                        requestedById: req.user?.id,
                    },
                    select: {
                        id: true,
                        repairOrderId: true,
                        itemId: true,
                        description: true,
                        requestedQty: true,
                        issuedQty: true,
                        status: true,
                        requestedById: true,
                        createdAt: true,
                        item: { select: { id: true, nameAr: true, sku: true } },
                    },
                }));
            }
            return created;
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'REQUEST_WORKSHOP_PARTS',
            entity: 'RepairOrder',
            entityId: repairOrder.id,
            details: `طلب ${createdParts.length} صنف للورشة لأمر الإصلاح ${repairOrder.orderNumber}`,
        });
        res.status(201).json({ requests: createdParts });
    }
    catch (error) {
        console.error('Workshop parts request creation failed:', error);
        res.status(500).json({ error: 'تعذر إنشاء طلب قطع الورشة' });
    }
});
// --- List Job Cards with filters ---
router.get('/job-cards', async (req, res) => {
    try {
        const { status, customerId, vehicleId, technicianId, q } = req.query;
        const whereClause = (0, branchScope_1.branchWhere)(req);
        if (status) {
            whereClause.status = String(status);
        }
        if (customerId)
            whereClause.customerId = String(customerId);
        if (vehicleId)
            whereClause.vehicleId = String(vehicleId);
        if (technicianId)
            whereClause.technicianId = String(technicianId);
        if (q) {
            const searchStr = String(q).trim();
            whereClause.OR = [
                { orderNumber: { contains: searchStr } },
                { customerComplaint: { contains: searchStr } },
                { customer: { name: { contains: searchStr } } },
                { customer: { phone: { contains: searchStr } } },
                { vehicle: { plateNumber: { contains: searchStr } } },
                { vehicle: { vin: { contains: searchStr } } },
            ];
        }
        const jobCards = await prisma_1.prisma.repairOrder.findMany({
            where: whereClause,
            include: {
                customer: true,
                vehicle: true,
                technician: true,
                serviceAdvisor: true,
                assignedTechnicians: { include: { employee: true }, orderBy: { assignedAt: 'asc' } },
                serviceBayAssignment: true,
                branch: true,
                _count: { select: { parts: true, labors: true, estimates: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json(jobCards);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// --- Get Single Job Card with ALL Relations (Section 23: Complete 10-tab screen) ---
router.get('/job-cards/:id', async (req, res) => {
    try {
        const jobCard = await prisma_1.prisma.repairOrder.findUnique({
            where: { id: req.params.id },
            include: {
                customer: true,
                vehicle: true,
                technician: true,
                serviceAdvisor: true,
                assignedTechnicians: { include: { employee: true }, orderBy: { assignedAt: 'asc' } },
                serviceBayAssignment: true,
                branch: true,
                inspections: { orderBy: { createdAt: 'desc' } },
                estimates: {
                    include: {
                        items: { include: { item: true, repairPart: true, repairLabor: true } },
                    },
                    orderBy: { createdAt: 'desc' },
                },
                parts: {
                    include: {
                        item: true,
                        warehouse: true,
                    },
                    orderBy: { createdAt: 'asc' },
                },
                labors: {
                    include: { technician: true },
                    orderBy: { createdAt: 'asc' },
                },
                commissions: {
                    include: { employee: true },
                },
                tasks: { include: { technician: true }, orderBy: { createdAt: 'asc' } },
                subletWorks: {
                    include: { supplier: true, technician: true },
                    orderBy: { createdAt: 'desc' },
                },
                warrantyClaims: { orderBy: { claimedAt: 'desc' } },
                salesInvoice: {
                    include: {
                        items: true,
                        payments: { orderBy: { createdAt: 'asc' }, include: { cashbox: true } },
                    },
                },
                attachments: { orderBy: { createdAt: 'asc' } },
            },
        });
        if (!jobCard)
            return res.status(404).json({ error: 'أمر الإصلاح غير موجود' });
        // Fetch related audit logs for this job card
        const auditLogs = await prisma_1.prisma.auditLog.findMany({
            where: { entity: 'RepairOrder', entityId: jobCard.id },
            orderBy: { createdAt: 'desc' },
            take: 20,
        });
        res.json({
            jobCard,
            auditLogs,
        });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.post('/job-cards/:id/attachments', async (req, res) => {
    const { fileName, dataUrl } = req.body || {};
    if (typeof fileName !== 'string' || typeof dataUrl !== 'string' || fileName.length > 180) {
        return res.status(400).json({ error: 'بيانات الصورة غير صحيحة' });
    }
    const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!match)
        return res.status(400).json({ error: 'ارفع صورة بصيغة JPG أو PNG أو WebP' });
    const mimeType = match[1];
    const content = Buffer.from(match[2], 'base64');
    if (!content.length || content.length > 3 * 1024 * 1024) {
        return res.status(413).json({ error: 'يجب ألا يتجاوز حجم الصورة 3 ميجابايت' });
    }
    try {
        const repairOrder = await prisma_1.prisma.repairOrder.findUnique({
            where: { id: req.params.id },
            select: { id: true },
        });
        if (!repairOrder)
            return res.status(404).json({ error: 'أمر الإصلاح غير موجود' });
        await (0, promises_1.mkdir)(attachmentDirectory, { recursive: true });
        const extension = mimeType === 'image/jpeg' ? '.jpg' : mimeType === 'image/png' ? '.png' : '.webp';
        const storageName = `${(0, crypto_1.randomUUID)()}${extension}`;
        const storagePath = path_1.default.join(attachmentDirectory, storageName);
        await (0, promises_1.writeFile)(storagePath, content, { flag: 'wx' });
        try {
            const attachment = await prisma_1.prisma.repairAttachment.create({
                data: {
                    repairOrderId: repairOrder.id,
                    storageName,
                    fileName: path_1.default.basename(fileName).slice(0, 180),
                    mimeType,
                    byteSize: content.length,
                },
            });
            await (0, audit_1.logAudit)({
                action: 'UPLOAD_ATTACHMENT',
                entity: 'RepairOrder',
                entityId: repairOrder.id,
                details: `إرفاق صورة بأمر الإصلاح ${repairOrder.id}`,
            });
            res.status(201).json(attachment);
        }
        catch (error) {
            await (0, promises_1.unlink)(storagePath).catch(() => undefined);
            throw error;
        }
    }
    catch (error) {
        console.error('Repair attachment upload failed:', error);
        res.status(500).json({ error: 'تعذر حفظ الصورة المرفقة' });
    }
});
router.get('/job-cards/:id/attachments/:attachmentId/file', async (req, res) => {
    try {
        const attachment = await prisma_1.prisma.repairAttachment.findFirst({
            where: { id: req.params.attachmentId, repairOrderId: req.params.id },
        });
        if (!attachment)
            return res.status(404).json({ error: 'الصورة غير موجودة' });
        const content = await (0, promises_1.readFile)(path_1.default.join(attachmentDirectory, attachment.storageName));
        res.setHeader('Cache-Control', 'private, no-store');
        res.type(attachment.mimeType).send(content);
    }
    catch (error) {
        if (error.code === 'ENOENT')
            return res.status(404).json({ error: 'ملف الصورة غير موجود على وحدة التخزين' });
        console.error('Repair attachment retrieval failed:', error);
        res.status(500).json({ error: 'تعذر تحميل الصورة المرفقة' });
    }
});
router.post('/job-cards/:id/estimate/:estimateId/approval-link', async (req, res) => {
    try {
        const estimate = await prisma_1.prisma.repairEstimate.findFirst({
            where: { id: req.params.estimateId, repairOrderId: req.params.id },
            select: { id: true, status: true },
        });
        if (!estimate)
            return res.status(404).json({ error: 'عرض السعر غير موجود في أمر الإصلاح المحدد' });
        if (estimate.status !== 'PENDING')
            return res.status(409).json({ error: 'لا يمكن إصدار رابط لعرض سعر تم الرد عليه' });
        const token = (0, crypto_1.randomBytes)(32).toString('base64url');
        await prisma_1.prisma.repairEstimate.update({
            where: { id: estimate.id },
            data: {
                approvalTokenHash: (0, crypto_1.createHash)('sha256').update(token).digest('hex'),
                approvalTokenExpiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
            },
        });
        await (0, audit_1.logAudit)({
            action: 'CREATE_ESTIMATE_APPROVAL_LINK',
            entity: 'RepairOrder',
            entityId: req.params.id,
            details: `إنشاء رابط موافقة صالح لمدة 48 ساعة لعرض السعر ${estimate.id}`,
        });
        res.json({ path: `/api/public/repair-approvals/${token}`, expiresInHours: 48 });
    }
    catch (error) {
        console.error('Repair estimate approval link creation failed:', error);
        res.status(500).json({ error: 'تعذر إنشاء رابط موافقة العميل' });
    }
});
// --- Open New Job Card ---
router.post('/job-cards', async (req, res) => {
    try {
        const { customerId, vehicleId, currentOdometer, fuelLevel = '50%', technicianId, technicianName, serviceAdvisorId, serviceAdvisorName, branchId, customerComplaint, intakeNotes, customerBelongings, estimatedCompletion, } = req.body;
        if (!customerId || !vehicleId || !customerComplaint) {
            return res.status(400).json({ error: 'العميل والسيارة وشكوى العميل حقول إلزامية' });
        }
        if ((intakeNotes !== undefined && intakeNotes !== null && typeof intakeNotes !== 'string')
            || (customerBelongings !== undefined && customerBelongings !== null && typeof customerBelongings !== 'string')
            || (typeof intakeNotes === 'string' && intakeNotes.length > 2000)
            || (typeof customerBelongings === 'string' && customerBelongings.length > 2000)) {
            return res.status(400).json({ error: 'ملاحظات الاستقبال أو أمانات العميل غير صالحة أو تتجاوز 2000 حرف' });
        }
        if ((technicianName !== undefined && technicianName !== null && typeof technicianName !== 'string')
            || (serviceAdvisorName !== undefined && serviceAdvisorName !== null && typeof serviceAdvisorName !== 'string')) {
            return res.status(400).json({ error: 'اسم الفني أو مهندس الاستقبال غير صحيح' });
        }
        const normalizedTechnicianName = typeof technicianName === 'string' ? technicianName.trim() : '';
        const normalizedAdvisorName = typeof serviceAdvisorName === 'string' ? serviceAdvisorName.trim() : '';
        if (normalizedTechnicianName.length > 120 || normalizedAdvisorName.length > 120
            || (technicianId && normalizedTechnicianName)
            || (serviceAdvisorId && normalizedAdvisorName)) {
            return res.status(400).json({ error: 'اختر موظفًا من القائمة أو اكتب اسمًا مخصصًا بطول لا يتجاوز 120 حرفًا' });
        }
        const vehicle = await prisma_1.prisma.vehicle.findUnique({
            where: { id: vehicleId },
            select: { id: true, customerId: true, currentOdometer: true },
        });
        if (!vehicle)
            return res.status(404).json({ error: 'السيارة غير موجودة' });
        if (vehicle.customerId !== customerId) {
            return res.status(400).json({ error: 'السيارة غير مسجلة على العميل المحدد' });
        }
        for (const assignment of [
            { id: technicianId, label: 'الفني المكلف' },
            { id: serviceAdvisorId, label: 'مهندس الاستقبال' },
        ]) {
            if (!assignment.id)
                continue;
            const employee = await prisma_1.prisma.employee.findUnique({
                where: { id: assignment.id },
                select: { id: true, active: true },
            });
            if (!employee || !employee.active) {
                return res.status(400).json({ error: `${assignment.label} غير موجود أو غير نشط؛ اختر موظفًا نشطًا أو اترك الحقل فارغًا.` });
            }
        }
        const odometer = (0, vehicleValidation_1.parseOdometerReading)(currentOdometer) ?? vehicle.currentOdometer;
        if (odometer < vehicle.currentOdometer) {
            return res.status(400).json({ error: 'قراءة العداد لا يمكن أن تقل عن آخر قراءة مسجلة' });
        }
        const assignedBranchId = (0, branchScope_1.resolveBranchId)(req, branchId);
        if ((req.authenticatedRole || req.user?.role) !== 'admin' && !assignedBranchId) {
            return res.status(403).json({ error: 'يجب ربط المستخدم بفرع قبل فتح أمر إصلاح' });
        }
        const count = await prisma_1.prisma.repairOrder.count();
        const orderNumber = `JC-${new Date().getFullYear()}-${String(count + 1).padStart(3, '0')}`;
        const jobCard = await prisma_1.prisma.repairOrder.create({
            data: {
                orderNumber,
                customerId,
                vehicleId,
                currentOdometer: odometer,
                fuelLevel,
                technicianId: technicianId || null,
                technicianName: normalizedTechnicianName || null,
                serviceAdvisorId: serviceAdvisorId || null,
                serviceAdvisorName: normalizedAdvisorName || null,
                branchId: assignedBranchId,
                customerComplaint,
                intakeNotes: typeof intakeNotes === 'string' ? intakeNotes.trim() || null : null,
                customerBelongings: typeof customerBelongings === 'string' ? customerBelongings.trim() || null : null,
                estimatedCompletion: estimatedCompletion ? new Date(estimatedCompletion) : null,
                status: 'NEW',
            },
            include: { customer: true, vehicle: true, technician: true, serviceAdvisor: true },
        });
        // Update vehicle's current odometer and last service date
        if (odometer !== vehicle.currentOdometer) {
            await prisma_1.prisma.vehicle.update({
                where: { id: vehicleId },
                data: {
                    currentOdometer: odometer,
                    lastServiceDate: new Date(),
                },
            });
        }
        await (0, audit_1.logAudit)({
            action: 'CREATE',
            entity: 'RepairOrder',
            entityId: jobCard.id,
            details: `فتح أمر إصلاح جديد رقم ${orderNumber} للسيارة ${jobCard.vehicle.plateNumber}`,
        });
        void (0, whatsappDocuments_1.enqueueWhatsappDocument)('repairOrder', jobCard.id, req.user?.id)
            .catch((error) => console.error(`Repair order WhatsApp enqueue failed for ${jobCard.orderNumber}:`, error));
        res.status(201).json(jobCard);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
router.post('/job-cards/:id/service-packages/:packageId/apply', async (req, res) => {
    try {
        const [jobCard, servicePackage] = await Promise.all([
            prisma_1.prisma.repairOrder.findUnique({ where: { id: req.params.id }, select: { id: true, technicianId: true, status: true } }),
            prisma_1.prisma.workshopServicePackage.findUnique({ where: { id: req.params.packageId } }),
        ]);
        if (!jobCard)
            return res.status(404).json({ error: 'أمر الإصلاح غير موجود' });
        if (jobCard.status === 'CLOSED' || jobCard.status === 'CANCELLED')
            return res.status(409).json({ error: 'لا يمكن إضافة خدمات إلى أمر مغلق' });
        if (!servicePackage || !servicePackage.active)
            return res.status(404).json({ error: 'باقة الخدمة غير موجودة أو غير نشطة' });
        const labor = await prisma_1.prisma.repairLabor.create({
            data: {
                repairOrderId: jobCard.id,
                servicePackageId: servicePackage.id,
                serviceName: servicePackage.name,
                technicianId: jobCard.technicianId,
                hours: servicePackage.standardHours,
                rate: servicePackage.rate,
                total: servicePackage.rate,
            },
            include: { technician: true },
        });
        res.status(201).json(labor);
    }
    catch (error) {
        console.error('Applying workshop service package failed:', error);
        res.status(400).json({ error: 'تعذر إضافة باقة الخدمة إلى أمر الإصلاح' });
    }
});
router.post('/job-cards/:id/tasks', async (req, res) => {
    const { title, description, stage = 'DIAGNOSIS', technicianId, estimatedHours = 0 } = req.body || {};
    const hours = Number(estimatedHours);
    if (typeof title !== 'string' || !title.trim() || title.trim().length > 160
        || !(0, workshopStages_1.isRepairTaskStage)(stage) || !Number.isFinite(hours) || hours < 0 || hours > 1000) {
        return res.status(400).json({ error: 'بيانات مهمة العمل أو المرحلة غير صحيحة' });
    }
    try {
        const order = await prisma_1.prisma.repairOrder.findUnique({ where: { id: req.params.id }, select: { id: true, status: true, technicianId: true } });
        if (!order)
            return res.status(404).json({ error: 'أمر الإصلاح غير موجود' });
        if (order.status === 'CLOSED' || order.status === 'CANCELLED')
            return res.status(409).json({ error: 'لا يمكن إضافة مهام إلى أمر مغلق' });
        const assignedTechnician = technicianId || order.technicianId;
        if (assignedTechnician) {
            const employee = await prisma_1.prisma.employee.findUnique({ where: { id: assignedTechnician }, select: { id: true, active: true } });
            if (!employee?.active)
                return res.status(400).json({ error: 'الفني غير موجود أو غير نشط' });
        }
        const task = await prisma_1.prisma.repairTask.create({
            data: {
                repairOrderId: order.id,
                title: title.trim(),
                description: typeof description === 'string' ? description.trim().slice(0, 1000) || null : null,
                stage,
                technicianId: assignedTechnician || null,
                estimatedHours: hours,
            },
            include: { technician: true },
        });
        res.status(201).json(task);
    }
    catch (error) {
        console.error('Creating repair task failed:', error);
        res.status(400).json({ error: 'تعذر إضافة مهمة العمل' });
    }
});
router.patch('/job-cards/:id/tasks/:taskId', async (req, res) => {
    const { stage, status, technicianId, actualHours } = req.body || {};
    const allowedStatuses = ['PENDING', 'IN_PROGRESS', 'BLOCKED', 'COMPLETED'];
    const hours = actualHours === undefined ? undefined : Number(actualHours);
    if ((stage !== undefined && !(0, workshopStages_1.isRepairTaskStage)(stage))
        || (status !== undefined && !allowedStatuses.includes(status))
        || (technicianId !== undefined && technicianId !== null && typeof technicianId !== 'string')
        || (hours !== undefined && (!Number.isFinite(hours) || hours < 0 || hours > 1000))) {
        return res.status(400).json({ error: 'تحديث المهمة غير صحيح' });
    }
    try {
        const task = await prisma_1.prisma.repairTask.findFirst({ where: { id: req.params.taskId, repairOrderId: req.params.id } });
        if (!task)
            return res.status(404).json({ error: 'مهمة العمل غير موجودة' });
        if (technicianId) {
            const employee = await prisma_1.prisma.employee.findUnique({ where: { id: technicianId }, select: { id: true, active: true } });
            if (!employee?.active)
                return res.status(400).json({ error: 'الفني غير موجود أو غير نشط' });
        }
        const updatedTask = await prisma_1.prisma.repairTask.update({
            where: { id: task.id },
            data: {
                ...(stage !== undefined ? { stage } : {}),
                ...(status !== undefined ? {
                    status,
                    ...(status === 'IN_PROGRESS' && !task.startedAt ? { startedAt: new Date() } : {}),
                    ...(status === 'COMPLETED' ? { completedAt: new Date() } : {}),
                    ...(status !== 'COMPLETED' ? { completedAt: null } : {}),
                } : {}),
                ...(technicianId !== undefined ? { technicianId: technicianId || null } : {}),
                ...(hours !== undefined ? { actualHours: hours } : {}),
            },
            include: { technician: true },
        });
        res.json(updatedTask);
    }
    catch (error) {
        console.error('Updating repair task failed:', error);
        res.status(400).json({ error: 'تعذر تحديث مهمة العمل' });
    }
});
router.post('/job-cards/:id/sublets', async (req, res) => {
    const { supplierId = null, supplierName, technicianId = null, technicianCommissionRate, description, cost = 0, charge = 0, expectedReturnAt, notes, workType = 'OTHER', } = req.body || {};
    const subletCost = Number(cost);
    const customerCharge = Number(charge);
    if (typeof supplierName !== 'string' || !supplierName.trim() || supplierName.trim().length > 160
        || typeof description !== 'string' || !description.trim() || description.trim().length > 500
        || !Number.isFinite(subletCost) || subletCost < 0 || !Number.isFinite(customerCharge) || customerCharge < 0
        || !['LATHE', 'OTHER'].includes(workType)
        || (expectedReturnAt && !Number.isFinite(new Date(expectedReturnAt).getTime()))) {
        return res.status(400).json({ error: 'بيانات العمل الخارجي غير صحيحة' });
    }
    try {
        const order = await prisma_1.prisma.repairOrder.findUnique({ where: { id: req.params.id }, select: { id: true, status: true, discount: true } });
        if (!order)
            return res.status(404).json({ error: 'أمر الإصلاح غير موجود' });
        if (order.status === 'CLOSED' || order.status === 'CANCELLED')
            return res.status(409).json({ error: 'لا يمكن إضافة عمل خارجي إلى أمر مغلق' });
        let resolvedSupplierId = null;
        if (supplierId !== null && typeof supplierId === 'string' && supplierId.trim()) {
            const supplier = await prisma_1.prisma.supplier.findUnique({ where: { id: supplierId.trim() }, select: { id: true } }).catch(() => null);
            if (!supplier)
                return res.status(400).json({ error: 'المورد المحدد غير موجود' });
            resolvedSupplierId = supplier.id;
        }
        let resolvedTechnicianId = null;
        let commissionRate = 0;
        if (technicianId !== null && typeof technicianId === 'string' && technicianId.trim()) {
            const technician = await prisma_1.prisma.employee.findUnique({ where: { id: technicianId.trim() }, select: { id: true, commissionRate: true } });
            if (!technician)
                return res.status(400).json({ error: 'الفني المحدد غير موجود' });
            resolvedTechnicianId = technician.id;
            commissionRate = technicianCommissionRate === undefined
                ? technician.commissionRate
                : Number(technicianCommissionRate);
            if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 100) {
                return res.status(400).json({ error: 'نسبة فني العمل الخارجي غير صحيحة' });
            }
        }
        const commissionAmount = resolvedTechnicianId ? customerCharge * commissionRate / 100 : 0;
        const sublet = await prisma_1.prisma.repairSublet.create({
            data: {
                repairOrderId: order.id,
                supplierId: resolvedSupplierId,
                technicianId: resolvedTechnicianId,
                workType,
                supplierName: supplierName.trim(),
                description: description.trim(),
                cost: subletCost,
                charge: customerCharge,
                technicianCommissionRate: commissionRate,
                technicianCommissionAmount: commissionAmount,
                expectedReturnAt: expectedReturnAt ? new Date(expectedReturnAt) : null,
                notes: typeof notes === 'string' ? notes.trim().slice(0, 1000) || null : null,
            },
        });
        if (resolvedTechnicianId && commissionAmount >= 0) {
            await prisma_1.prisma.commission.create({
                data: {
                    employeeId: resolvedTechnicianId,
                    repairOrderId: order.id,
                    amount: commissionAmount,
                    rate: commissionRate,
                    calculatedOn: customerCharge,
                    status: 'PENDING',
                    notes: `عمولة عمل خارجي: ${sublet.id}`,
                },
            });
        }
        const [labors, sublets] = await Promise.all([
            prisma_1.prisma.repairLabor.findMany({ where: { repairOrderId: order.id }, select: { total: true } }),
            prisma_1.prisma.repairSublet.findMany({ where: { repairOrderId: order.id, status: { not: 'CANCELLED' } }, select: { charge: true } }),
        ]);
        const laborTotal = labors.reduce((sum, labor) => sum + labor.total, 0)
            + sublets.reduce((sum, work) => sum + work.charge, 0);
        await prisma_1.prisma.repairOrder.update({
            where: { id: order.id },
            data: { totalLabor: laborTotal },
        });
        res.status(201).json(sublet);
    }
    catch (error) {
        console.error('Creating sublet work failed:', error);
        res.status(400).json({ error: 'تعذر تسجيل العمل الخارجي' });
    }
});
router.patch('/job-cards/:id/sublets/:subletId', async (req, res) => {
    const { status, notes, supplierName, description, cost, charge, supplierId, technicianId, technicianCommissionRate, workType, expectedReturnAt } = req.body || {};
    const allowedStatuses = ['SENT', 'IN_PROGRESS', 'RETURNED', 'CANCELLED'];
    if ((status !== undefined && !allowedStatuses.includes(status))
        || (notes !== undefined && typeof notes !== 'string')
        || (supplierName !== undefined && (typeof supplierName !== 'string' || !supplierName.trim() || supplierName.trim().length > 160))
        || (description !== undefined && (typeof description !== 'string' || !description.trim() || description.trim().length > 500))
        || (cost !== undefined && (!Number.isFinite(Number(cost)) || Number(cost) < 0))
        || (charge !== undefined && (!Number.isFinite(Number(charge)) || Number(charge) < 0))
        || (workType !== undefined && !['LATHE', 'OTHER'].includes(workType))) {
        return res.status(400).json({ error: 'تحديث العمل الخارجي غير صحيح' });
    }
    try {
        const sublet = await prisma_1.prisma.repairSublet.findFirst({ where: { id: req.params.subletId, repairOrderId: req.params.id } });
        if (!sublet)
            return res.status(404).json({ error: 'العمل الخارجي غير موجود' });
        let resolvedSupplierId = sublet.supplierId;
        if (supplierId !== undefined) {
            resolvedSupplierId = typeof supplierId === 'string' && supplierId.trim()
                ? supplierId.trim()
                : null;
            if (resolvedSupplierId) {
                const supplier = await prisma_1.prisma.supplier.findUnique({ where: { id: resolvedSupplierId }, select: { id: true } });
                if (!supplier)
                    return res.status(400).json({ error: 'المورد المحدد غير موجود' });
            }
        }
        let resolvedTechnicianId = sublet.technicianId;
        let commissionRate = sublet.technicianCommissionRate;
        if (technicianId !== undefined) {
            resolvedTechnicianId = typeof technicianId === 'string' && technicianId.trim() ? technicianId.trim() : null;
            if (resolvedTechnicianId) {
                const technician = await prisma_1.prisma.employee.findUnique({ where: { id: resolvedTechnicianId }, select: { id: true, commissionRate: true } });
                if (!technician)
                    return res.status(400).json({ error: 'الفني المحدد غير موجود' });
                commissionRate = technicianCommissionRate !== undefined ? Number(technicianCommissionRate) : technician.commissionRate;
            }
            else {
                commissionRate = 0;
            }
        }
        else if (technicianCommissionRate !== undefined) {
            commissionRate = Number(technicianCommissionRate);
        }
        if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 100) {
            return res.status(400).json({ error: 'نسبة فني العمل الخارجي غير صحيحة' });
        }
        const nextCharge = charge !== undefined ? Number(charge) : sublet.charge;
        const commissionAmount = resolvedTechnicianId ? nextCharge * commissionRate / 100 : 0;
        const updated = await prisma_1.prisma.repairSublet.update({
            where: { id: sublet.id },
            data: {
                ...(status !== undefined ? { status, ...(status === 'RETURNED' ? { returnedAt: new Date() } : {}) } : {}),
                ...(notes !== undefined ? { notes: notes.trim().slice(0, 1000) || null } : {}),
                ...(supplierName !== undefined ? { supplierName: supplierName.trim() } : {}),
                ...(description !== undefined ? { description: description.trim() } : {}),
                ...(cost !== undefined ? { cost: Number(cost) } : {}),
                ...(charge !== undefined ? { charge: nextCharge } : {}),
                ...(workType !== undefined ? { workType } : {}),
                ...(expectedReturnAt !== undefined ? { expectedReturnAt: expectedReturnAt ? new Date(expectedReturnAt) : null } : {}),
                supplierId: resolvedSupplierId,
                technicianId: resolvedTechnicianId,
                technicianCommissionRate: resolvedTechnicianId ? commissionRate : 0,
                technicianCommissionAmount: commissionAmount,
            },
        });
        await prisma_1.prisma.commission.deleteMany({
            where: { repairOrderId: sublet.repairOrderId, notes: `عمولة عمل خارجي: ${sublet.id}` },
        });
        if (resolvedTechnicianId && commissionAmount > 0 && status !== 'CANCELLED') {
            await prisma_1.prisma.commission.create({
                data: {
                    employeeId: resolvedTechnicianId,
                    repairOrderId: sublet.repairOrderId,
                    amount: commissionAmount,
                    rate: commissionRate,
                    calculatedOn: nextCharge,
                    status: 'PENDING',
                    notes: `عمولة عمل خارجي: ${sublet.id}`,
                },
            });
        }
        const [labors, sublets] = await Promise.all([
            prisma_1.prisma.repairLabor.findMany({ where: { repairOrderId: sublet.repairOrderId }, select: { total: true } }),
            prisma_1.prisma.repairSublet.findMany({ where: { repairOrderId: sublet.repairOrderId, status: { not: 'CANCELLED' } }, select: { charge: true } }),
        ]);
        const laborTotal = labors.reduce((sum, labor) => sum + labor.total, 0)
            + sublets.reduce((sum, work) => sum + work.charge, 0);
        await prisma_1.prisma.repairOrder.update({ where: { id: sublet.repairOrderId }, data: { totalLabor: laborTotal } });
        res.json(updated);
    }
    catch (error) {
        console.error('Updating sublet work failed:', error);
        res.status(400).json({ error: 'تعذر تحديث العمل الخارجي' });
    }
});
router.post('/job-cards/:id/warranty-claims', async (req, res) => {
    const { issue } = req.body || {};
    if (typeof issue !== 'string' || !issue.trim() || issue.trim().length > 1500) {
        return res.status(400).json({ error: 'وصف مطالبة الضمان مطلوب' });
    }
    try {
        const order = await prisma_1.prisma.repairOrder.findUnique({ where: { id: req.params.id }, select: { id: true, orderNumber: true, deliveredAt: true } });
        if (!order)
            return res.status(404).json({ error: 'أمر الإصلاح غير موجود' });
        const count = await prisma_1.prisma.repairWarrantyClaim.count();
        const claim = await prisma_1.prisma.repairWarrantyClaim.create({
            data: {
                repairOrderId: order.id,
                claimNumber: `WC-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`,
                issue: issue.trim(),
            },
        });
        res.status(201).json(claim);
    }
    catch (error) {
        console.error('Creating warranty claim failed:', error);
        res.status(400).json({ error: 'تعذر تسجيل مطالبة الضمان' });
    }
});
router.patch('/job-cards/:id/warranty-claims/:claimId', async (req, res) => {
    const { status, resolution } = req.body || {};
    const allowedStatuses = ['OPEN', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'COMPLETED'];
    if ((status !== undefined && !allowedStatuses.includes(status))
        || (resolution !== undefined && typeof resolution !== 'string')) {
        return res.status(400).json({ error: 'تحديث مطالبة الضمان غير صحيح' });
    }
    try {
        const claim = await prisma_1.prisma.repairWarrantyClaim.findFirst({ where: { id: req.params.claimId, repairOrderId: req.params.id } });
        if (!claim)
            return res.status(404).json({ error: 'مطالبة الضمان غير موجودة' });
        const updated = await prisma_1.prisma.repairWarrantyClaim.update({
            where: { id: claim.id },
            data: {
                ...(status !== undefined ? { status, ...(['COMPLETED', 'REJECTED'].includes(status) ? { resolvedAt: new Date() } : { resolvedAt: null }) } : {}),
                ...(resolution !== undefined ? { resolution: resolution.trim().slice(0, 1500) || null } : {}),
            },
        });
        res.json(updated);
    }
    catch (error) {
        console.error('Updating warranty claim failed:', error);
        res.status(400).json({ error: 'تعذر تحديث مطالبة الضمان' });
    }
});
router.put('/job-cards/:id/assignees', async (req, res) => {
    const technicianId = typeof req.body?.technicianId === 'string' ? req.body.technicianId.trim() || null : null;
    const technicianName = typeof req.body?.technicianName === 'string' ? req.body.technicianName.trim().slice(0, 160) || null : null;
    const serviceAdvisorId = typeof req.body?.serviceAdvisorId === 'string' ? req.body.serviceAdvisorId.trim() || null : null;
    const serviceAdvisorName = typeof req.body?.serviceAdvisorName === 'string' ? req.body.serviceAdvisorName.trim().slice(0, 160) || null : null;
    const additionalTechnicianIds = req.body?.technicianIds;
    if ((req.body?.technicianId !== undefined && req.body.technicianId !== null && typeof req.body.technicianId !== 'string')
        || (req.body?.technicianName !== undefined && req.body.technicianName !== null && typeof req.body.technicianName !== 'string')
        || (req.body?.serviceAdvisorId !== undefined && req.body.serviceAdvisorId !== null && typeof req.body.serviceAdvisorId !== 'string')
        || (req.body?.serviceAdvisorName !== undefined && req.body.serviceAdvisorName !== null && typeof req.body.serviceAdvisorName !== 'string')
        || !Array.isArray(additionalTechnicianIds)
        || additionalTechnicianIds.length > 20
        || additionalTechnicianIds.some((employeeId) => typeof employeeId !== 'string' || !employeeId.trim())) {
        return res.status(400).json({ error: 'بيانات إسناد الفنيين ومهندس الاستقبال غير صالحة' });
    }
    if (technicianName && technicianId) {
        return res.status(400).json({ error: 'اختر فنيًا من القائمة أو أدخل اسمًا يدويًا، وليس الاثنين معًا' });
    }
    if (serviceAdvisorName && serviceAdvisorId) {
        return res.status(400).json({ error: 'اختر مهندس استقبال من القائمة أو أدخل اسمًا يدويًا، وليس الاثنين معًا' });
    }
    const technicianIds = [...new Set([
            ...additionalTechnicianIds.map((employeeId) => employeeId.trim()),
            ...(technicianId ? [technicianId] : []),
        ])];
    const assigneeIds = [...new Set([
            ...technicianIds,
            ...(serviceAdvisorId ? [serviceAdvisorId] : []),
        ])];
    try {
        const order = await prisma_1.prisma.repairOrder.findFirst({
            where: { id: req.params.id, ...(0, branchScope_1.branchWhere)(req) },
            select: { id: true, orderNumber: true, branchId: true, status: true },
        });
        if (!order)
            return res.status(404).json({ error: 'أمر الإصلاح غير موجود أو خارج فرعك' });
        if (['CLOSED', 'CANCELLED'].includes(order.status)) {
            return res.status(409).json({ error: 'لا يمكن تغيير الإسناد في أمر إصلاح مغلق أو ملغى' });
        }
        if (assigneeIds.length) {
            const activeEmployees = await prisma_1.prisma.employee.findMany({
                where: {
                    id: { in: assigneeIds },
                    active: true,
                    ...(order.branchId ? { OR: [{ branchId: order.branchId }, { branchId: null }] } : {}),
                },
                select: { id: true },
            });
            if (activeEmployees.length !== assigneeIds.length) {
                return res.status(400).json({ error: 'يوجد فني أو مهندس استقبال غير نشط أو خارج فرع أمر الإصلاح' });
            }
        }
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            await tx.repairOrder.update({
                where: { id: order.id },
                data: {
                    technicianId,
                    technicianName: technicianId ? null : technicianName,
                    serviceAdvisorId,
                    serviceAdvisorName: serviceAdvisorId ? null : serviceAdvisorName,
                },
            });
            await tx.repairOrderTechnician.deleteMany({ where: { repairOrderId: order.id } });
            for (const employeeId of technicianIds) {
                await tx.repairOrderTechnician.create({ data: { repairOrderId: order.id, employeeId } });
            }
            return tx.repairOrder.findUnique({
                where: { id: order.id },
                include: {
                    technician: true,
                    serviceAdvisor: true,
                    assignedTechnicians: { include: { employee: true }, orderBy: { assignedAt: 'asc' } },
                },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'UPDATE_ASSIGNEES',
            entity: 'RepairOrder',
            entityId: order.id,
            details: `تحديث الفنيين ومهندس الاستقبال لأمر الإصلاح ${order.orderNumber}`,
            ipAddress: req.ip,
        });
        res.json(updated);
    }
    catch (error) {
        console.error('Updating repair order assignees failed:', error);
        res.status(500).json({ error: 'تعذر تحديث الفنيين ومهندس الاستقبال' });
    }
});
// --- Update Job Card Status ---
router.patch('/job-cards/:id/status', async (req, res) => {
    try {
        const { status, notes } = req.body;
        const validStatuses = new Set([
            'NEW', 'PENDING_INSPECTION', 'PENDING_APPROVAL', 'APPROVED', 'IN_PROGRESS',
            'WAITING_PARTS', 'COMPLETED', 'READY_FOR_DELIVERY', 'CLOSED', 'CANCELLED',
        ]);
        if (!validStatuses.has(status)) {
            return res.status(400).json({ error: 'حالة أمر الإصلاح غير صالحة' });
        }
        const currentOrder = await prisma_1.prisma.repairOrder.findFirst({
            where: { id: req.params.id, ...(0, branchScope_1.branchWhere)(req) },
            include: { estimates: true },
        });
        if (!currentOrder)
            return res.status(404).json({ error: 'أمر الإصلاح غير موجود' });
        if (status === 'IN_PROGRESS' && !currentOrder.technicianId && !currentOrder.technicianName) {
            const assignedTechnicians = await prisma_1.prisma.repairOrderTechnician.count({
                where: { repairOrderId: currentOrder.id },
            });
            if (!assignedTechnicians) {
                return res.status(400).json({ error: 'يجب تعيين فني واحد على الأقل قبل بدء الإصلاح' });
            }
        }
        // Business Rule Section 19: Cannot approve job card without customer approval on estimate!
        if (status === 'APPROVED') {
            const hasApprovedEstimate = currentOrder.estimates.some((e) => e.isApprovedByCustomer);
            if (!hasApprovedEstimate) {
                return res.status(400).json({
                    error: 'لا يمكن اعتماد أمر الإصلاح ونقله للعمل إلا بعد تسجيل موافقة العميل على عرض السعر (Estimate)!',
                });
            }
        }
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            const order = await tx.repairOrder.update({
                where: { id: req.params.id },
                data: {
                    status,
                    notes: notes || currentOrder.notes,
                    actualCompletion: status === 'COMPLETED' ? new Date() : currentOrder.actualCompletion,
                },
            });
            if (['CLOSED', 'CANCELLED'].includes(status)) {
                await tx.workshopServiceBay.updateMany({
                    where: { currentRepairOrderId: order.id },
                    data: { currentRepairOrderId: null },
                });
            }
            return order;
        });
        await (0, audit_1.logAudit)({
            action: 'UPDATE_STATUS',
            entity: 'RepairOrder',
            entityId: updated.id,
            details: `تحديث حالة أمر الإصلاح ${updated.orderNumber} من ${currentOrder.status} إلى ${status}`,
        });
        void (0, whatsappDocuments_1.enqueueWhatsappDocument)('repairOrder', updated.id, req.user?.id, false, undefined, `status-${updated.status}`)
            .catch((error) => console.error(`Repair order status WhatsApp enqueue failed for ${updated.orderNumber}:`, error));
        res.json(updated);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// --- Save / Update 10-Point Technical Inspection Checklist (Section 6) ---
router.post('/job-cards/:id/inspection', async (req, res) => {
    try {
        const repairOrderId = req.params.id;
        const { engineCheck, oilsCheck, brakesCheck, tiresCheck, batteryCheck, electricalCheck, acCheck, suspensionCheck, coolingCheck, computerScanCheck, inspectorNotes, inspectionResults, imagesJson, } = req.body;
        const inspection = await prisma_1.prisma.repairInspection.create({
            data: {
                repairOrderId,
                engineCheck: engineCheck || 'GOOD',
                oilsCheck: oilsCheck || 'GOOD',
                brakesCheck: brakesCheck || 'GOOD',
                tiresCheck: tiresCheck || 'GOOD',
                batteryCheck: batteryCheck || 'GOOD',
                electricalCheck: electricalCheck || 'GOOD',
                acCheck: acCheck || 'GOOD',
                suspensionCheck: suspensionCheck || 'GOOD',
                coolingCheck: coolingCheck || 'GOOD',
                computerScanCheck: computerScanCheck || 'GOOD',
                inspectorNotes: inspectorNotes || null,
                inspectionResults: typeof inspectionResults === 'object' ? JSON.stringify(inspectionResults) : inspectionResults,
                imagesJson: typeof imagesJson === 'object' ? JSON.stringify(imagesJson) : imagesJson,
            },
        });
        // Update job card status to PENDING_APPROVAL or PENDING_INSPECTION
        await prisma_1.prisma.repairOrder.update({
            where: { id: repairOrderId },
            data: { status: 'PENDING_APPROVAL' },
        });
        await (0, audit_1.logAudit)({
            action: 'INSPECTION',
            entity: 'RepairOrder',
            entityId: repairOrderId,
            details: 'تسجيل نتائج الفحص الفني الشامل للسيارة',
        });
        res.status(201).json(inspection);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// --- Create Estimate / Quotation (Section 6) ---
router.post('/job-cards/:id/estimate', async (req, res) => {
    try {
        const repairOrderId = req.params.id;
        const { items, discount = 0, customerNotes } = req.body;
        const count = await prisma_1.prisma.repairEstimate.count();
        const estimateNumber = `EST-${new Date().getFullYear()}-${String(count + 1).padStart(3, '0')}`;
        let subtotalParts = 0;
        let subtotalLabor = 0;
        items.forEach((it) => {
            const lineTotal = parseFloat(it.unitPrice) * parseInt(it.quantity || 1);
            if (it.type === 'PART')
                subtotalParts += lineTotal;
            else
                subtotalLabor += lineTotal;
        });
        const disc = parseFloat(discount) || 0;
        const subtotal = subtotalParts + subtotalLabor;
        const taxable = Math.max(0, subtotal - disc);
        const taxAmount = 0;
        const grandTotal = taxable;
        const estimate = await prisma_1.prisma.repairEstimate.create({
            data: {
                estimateNumber,
                repairOrderId,
                subtotalParts,
                subtotalLabor,
                discount: disc,
                taxAmount,
                grandTotal,
                customerNotes: customerNotes || null,
                status: 'PENDING',
                items: {
                    create: items.map((it) => ({
                        type: it.type || 'PART',
                        itemId: it.itemId || null,
                        description: it.description,
                        quantity: parseInt(it.quantity || 1),
                        unitPrice: parseFloat(it.unitPrice || 0),
                        total: parseFloat(it.unitPrice || 0) * parseInt(it.quantity || 1),
                    })),
                },
            },
            include: { items: true },
        });
        await prisma_1.prisma.repairOrder.update({
            where: { id: repairOrderId },
            data: {
                status: 'PENDING_APPROVAL',
                totalParts: subtotalParts,
                totalLabor: subtotalLabor,
                discount: disc,
                taxAmount,
                grandTotal,
            },
        });
        await (0, audit_1.logAudit)({
            action: 'CREATE_ESTIMATE',
            entity: 'RepairOrder',
            entityId: repairOrderId,
            details: `إنشاء عرض سعر مبدئي رقم ${estimateNumber} بإجمالي ${grandTotal} ج.م`,
        });
        res.status(201).json(estimate);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// Update a pending estimate, or send an approved estimate back for customer approval.
router.put('/job-cards/:id/estimate/:estimateId', async (req, res) => {
    try {
        const repairOrderId = req.params.id;
        const estimateId = req.params.estimateId;
        const { items, discount = 0, customerNotes } = req.body;
        if (!Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ error: 'يجب إضافة بند واحد على الأقل إلى عرض السعر' });
        }
        if (items.length > 200) {
            return res.status(400).json({ error: 'عدد بنود عرض السعر يتجاوز الحد المسموح' });
        }
        const normalizedItems = items.map((item) => {
            const quantity = Number(item.quantity);
            const unitPrice = Number(item.unitPrice);
            const description = typeof item.description === 'string' ? item.description.trim().slice(0, 500) : '';
            const type = item.type === 'LABOR' ? 'LABOR' : 'PART';
            if (!description)
                throw new Error('يرجى كتابة البيان لكل بند في عرض السعر');
            if (!Number.isInteger(quantity) || quantity <= 0)
                throw new Error('الكمية يجب أن تكون عدداً صحيحاً موجباً');
            if (!Number.isFinite(unitPrice) || unitPrice < 0)
                throw new Error('سعر الوحدة غير صالح');
            return {
                type,
                itemId: type === 'PART' && typeof item.itemId === 'string' && item.itemId ? item.itemId : null,
                description,
                quantity,
                unitPrice,
                total: quantity * unitPrice,
            };
        });
        const disc = Number(discount);
        if (!Number.isFinite(disc) || disc < 0) {
            return res.status(400).json({ error: 'الخصم غير صالح' });
        }
        const order = await prisma_1.prisma.repairOrder.findFirst({
            where: { id: repairOrderId, ...(0, branchScope_1.branchWhere)(req) },
            select: { id: true, status: true, salesInvoice: { select: { id: true } } },
        });
        if (!order)
            return res.status(404).json({ error: 'أمر الإصلاح غير موجود أو خارج فرعك' });
        const estimate = await prisma_1.prisma.repairEstimate.findFirst({
            where: { id: estimateId, repairOrderId },
            include: { items: { include: { repairPart: true, repairLabor: true } } },
        });
        if (!estimate)
            return res.status(404).json({ error: 'عرض السعر غير موجود في أمر الإصلاح المحدد' });
        const isApprovedRevision = estimate.status === 'APPROVED' && estimate.isApprovedByCustomer;
        const preserveLinkedItems = isApprovedRevision
            || estimate.items.some((item) => item.repairPart || item.repairLabor);
        if (estimate.status !== 'PENDING' && estimate.status !== 'DRAFT' && !isApprovedRevision) {
            return res.status(409).json({ error: 'لا يمكن تعديل عرض سعر تمت الموافقة عليه أو رفضه' });
        }
        if (isApprovedRevision) {
            if (order.status !== 'APPROVED' || order.salesInvoice) {
                return res.status(409).json({ error: 'يمكن تعديل عرض السعر المعتمد قبل بدء العمل وإصدار الفاتورة فقط' });
            }
            const [movedParts, startedLabor] = await Promise.all([
                prisma_1.prisma.repairPart.count({
                    where: { repairOrderId, OR: [{ issuedQty: { gt: 0 } }, { usedQty: { gt: 0 } }, { returnedQty: { gt: 0 } }] },
                }),
                prisma_1.prisma.repairLabor.count({
                    where: { repairOrderId, OR: [{ status: { not: 'PENDING' } }, { trackedMinutes: { gt: 0 } }, { timerStartedAt: { not: null } }] },
                }),
            ]);
            if (movedParts || startedLabor) {
                return res.status(409).json({ error: 'لا يمكن تعديل العرض بعد بدء صرف القطع أو تنفيذ العمل' });
            }
            const sameItems = normalizedItems.length === estimate.items.length
                && normalizedItems.every((item, index) => {
                    const current = estimate.items[index];
                    return current
                        && current.type === item.type
                        && current.itemId === item.itemId
                        && current.description === item.description
                        && current.quantity === item.quantity;
                });
            if (!sameItems) {
                return res.status(400).json({ error: 'بعد ارتباط بنود العرض بأمر الإصلاح يمكن تعديل الأسعار والخصم فقط؛ لتغيير البنود أنشئ عرضًا جديدًا' });
            }
        }
        else if (preserveLinkedItems) {
            const sameItems = normalizedItems.length === estimate.items.length
                && normalizedItems.every((item, index) => {
                    const current = estimate.items[index];
                    return current
                        && current.type === item.type
                        && current.itemId === item.itemId
                        && current.description === item.description
                        && current.quantity === item.quantity;
                });
            if (!sameItems) {
                return res.status(400).json({ error: 'هذا العرض مرتبط ببنود أمر الإصلاح؛ يمكن تعديل الأسعار والخصم فقط' });
            }
        }
        let subtotalParts = 0;
        let subtotalLabor = 0;
        for (const item of normalizedItems) {
            if (item.type === 'PART')
                subtotalParts += item.total;
            else
                subtotalLabor += item.total;
        }
        const subtotal = subtotalParts + subtotalLabor;
        if (disc > subtotal) {
            return res.status(400).json({ error: 'الخصم أكبر من إجمالي عرض السعر' });
        }
        const grandTotal = subtotal - disc;
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            if (preserveLinkedItems) {
                for (const [index, item] of estimate.items.entries()) {
                    if (item.type === 'PART' && item.itemId && !item.repairPart) {
                        const candidates = await tx.repairPart.findMany({
                            where: {
                                repairOrderId,
                                estimateItemId: null,
                                itemId: item.itemId,
                                requestedQty: item.quantity,
                                unitPrice: item.unitPrice,
                            },
                            select: { id: true },
                        });
                        if (candidates.length > 1) {
                            throw new Error('تعذر تحديد قطعة مرتبطة بعرض السعر بشكل فريد؛ راجع بيانات أمر الإصلاح');
                        }
                        if (candidates.length === 1) {
                            await tx.repairPart.update({
                                where: { id: candidates[0].id },
                                data: { estimateItemId: item.id },
                            });
                        }
                    }
                    else if (item.type === 'LABOR' && !item.repairLabor) {
                        const candidates = await tx.repairLabor.findMany({
                            where: {
                                repairOrderId,
                                estimateItemId: null,
                                serviceName: item.description,
                                rate: item.unitPrice,
                                total: item.total,
                            },
                            select: { id: true },
                        });
                        if (candidates.length > 1) {
                            throw new Error('تعذر تحديد خدمة مرتبطة بعرض السعر بشكل فريد؛ راجع بيانات أمر الإصلاح');
                        }
                        if (candidates.length === 1) {
                            await tx.repairLabor.update({
                                where: { id: candidates[0].id },
                                data: { estimateItemId: item.id },
                            });
                        }
                    }
                    await tx.repairEstimateItem.update({
                        where: { id: item.id },
                        data: { unitPrice: normalizedItems[index].unitPrice, total: normalizedItems[index].total },
                    });
                }
                const revisedEstimate = await tx.repairEstimate.update({
                    where: { id: estimateId },
                    data: {
                        subtotalParts,
                        subtotalLabor,
                        discount: disc,
                        taxAmount: 0,
                        grandTotal,
                        customerNotes: typeof customerNotes === 'string' ? customerNotes.slice(0, 1000) : estimate.customerNotes,
                        isApprovedByCustomer: false,
                        approvedAt: null,
                        approvalMethod: null,
                        approvalRequestedAt: null,
                        approvalTokenHash: null,
                        approvalTokenExpiresAt: null,
                        decisionByUserId: null,
                        status: 'PENDING',
                    },
                    include: { items: true },
                });
                await tx.repairOrder.update({
                    where: { id: repairOrderId },
                    data: {
                        ...(isApprovedRevision ? { status: 'PENDING_APPROVAL' } : {}),
                        totalParts: subtotalParts,
                        totalLabor: subtotalLabor,
                        discount: disc,
                        taxAmount: 0,
                        grandTotal,
                    },
                });
                return revisedEstimate;
            }
            await tx.repairEstimateItem.deleteMany({ where: { estimateId } });
            const updatedEstimate = await tx.repairEstimate.update({
                where: { id: estimateId },
                data: {
                    subtotalParts,
                    subtotalLabor,
                    discount: disc,
                    taxAmount: 0,
                    grandTotal,
                    customerNotes: typeof customerNotes === 'string' ? customerNotes.slice(0, 1000) : estimate.customerNotes,
                    approvalTokenHash: null,
                    approvalTokenExpiresAt: null,
                    items: { create: normalizedItems },
                },
                include: { items: true },
            });
            await tx.repairOrder.update({
                where: { id: repairOrderId },
                data: {
                    totalParts: subtotalParts,
                    totalLabor: subtotalLabor,
                    discount: disc,
                    taxAmount: 0,
                    grandTotal,
                },
            });
            return updatedEstimate;
        });
        await (0, audit_1.logAudit)({
            action: 'UPDATE_ESTIMATE',
            entity: 'RepairOrder',
            entityId: repairOrderId,
            details: `${isApprovedRevision ? 'إعادة إرسال' : 'تعديل'} عرض السعر ${estimate.estimateNumber} بإجمالي ${grandTotal} ج.م`,
        });
        res.json(updated);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// --- Record Customer Approval on Estimate (Rule: Unlocks Status to APPROVED / IN_PROGRESS) ---
router.post('/job-cards/:id/estimate/:estimateId/approve', async (req, res) => {
    try {
        if (typeof req.body?.approved !== 'boolean') {
            return res.status(400).json({ error: 'يرجى تحديد الموافقة أو الرفض' });
        }
        const estimate = await prisma_1.prisma.$transaction((tx) => (0, repairEstimates_1.approveRepairEstimate)(tx, req.params.id, req.params.estimateId, req.body.approved, typeof req.body.customerNotes === 'string' ? req.body.customerNotes.slice(0, 1000) : undefined));
        await (0, audit_1.logAudit)({
            action: req.body.approved ? 'APPROVE_ESTIMATE' : 'REJECT_ESTIMATE',
            entity: 'RepairOrder',
            entityId: req.params.id,
            details: req.body.approved ? 'تسجيل موافقة العميل الرسمية على عرض السعر' : 'تسجيل رفض العميل لعرض السعر',
        });
        res.json(estimate);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// --- Request / Issue Parts to Workshop for Job Card (Section 9: إذن صرف داخلي) ---
router.post('/job-cards/:id/parts/issue', async (req, res) => {
    try {
        const repairOrderId = req.params.id;
        const { partId, warehouseId, quantity } = req.body;
        const qty = Number(quantity);
        if (typeof partId !== 'string' || !Number.isInteger(qty) || qty <= 0) {
            return res.status(400).json({ error: 'حدد القطعة وكمية صحيحة أكبر من صفر' });
        }
        const part = await prisma_1.prisma.repairPart.findFirst({
            where: {
                id: partId,
                repairOrderId,
                repairOrder: (0, branchScope_1.branchWhere)(req),
            },
            include: { item: true, repairOrder: { select: { status: true } } },
        });
        if (!part)
            return res.status(404).json({ error: 'طلب القطعة غير موجود في أمر الإصلاح أو خارج فرعك' });
        if (['CLOSED', 'CANCELLED'].includes(part.repairOrder.status)) {
            return res.status(409).json({ error: 'لا يمكن صرف قطع لأمر إصلاح مغلق أو ملغى' });
        }
        if (!part.itemId || !part.item) {
            return res.status(409).json({ error: 'هذا بند حر؛ أضفه إلى الأصناف المخزنية قبل صرفه من المستودع' });
        }
        const itemId = part.itemId;
        const item = part.item;
        if (part.issuedQty + qty > part.requestedQty) {
            return res.status(400).json({ error: 'الكمية تتجاوز الكمية المطلوبة غير المصروفة' });
        }
        const requestingUser = await prisma_1.prisma.user.findUnique({
            where: { id: req.user.id },
            select: { allowedWarehouseId: true },
        });
        if (warehouseId !== undefined && warehouseId !== null && typeof warehouseId !== 'string') {
            return res.status(400).json({ error: 'مستودع الصرف غير صالح' });
        }
        if (requestingUser?.allowedWarehouseId && warehouseId && warehouseId !== requestingUser.allowedWarehouseId) {
            return res.status(403).json({ error: 'لا يمكنك الصرف من مستودع غير المستودع المحدد لحسابك' });
        }
        const whId = requestingUser?.allowedWarehouseId || (typeof warehouseId === 'string' ? warehouseId.trim() : '');
        if (!whId)
            return res.status(400).json({ error: 'لم يتم تحديد مستودع للصرف' });
        const selectedWarehouse = await prisma_1.prisma.warehouse.findFirst({
            where: {
                id: whId,
                active: true,
                ...(req.authenticatedRole === 'admin' ? {} : (0, branchScope_1.branchWhere)(req)),
            },
        });
        if (!selectedWarehouse) {
            return res.status(400).json({ error: 'المستودع المحدد غير موجود أو خارج فرعك' });
        }
        // Check stock
        const balance = await prisma_1.prisma.stockBalance.findUnique({
            where: {
                itemId_warehouseId: { itemId, warehouseId: whId },
            },
        });
        if (!balance || balance.quantity - balance.reservedQty < qty) {
            return res.status(400).json({
                error: `رصيد القطعة (${item.nameAr}) في المخزن غير كافٍ للصرف! المتاح: ${balance ? balance.quantity - balance.reservedQty : 0}`,
            });
        }
        await prisma_1.prisma.$transaction(async (tx) => {
            // 1. Deduct stock from workshop warehouse
            const stockUpdate = await tx.stockBalance.updateMany({
                where: {
                    id: balance.id,
                    quantity: { gte: qty },
                    reservedQty: { lte: balance.quantity - qty },
                },
                data: { quantity: { decrement: qty } },
            });
            if (stockUpdate.count !== 1)
                throw new Error('تغير رصيد المخزون؛ أعد محاولة الصرف');
            // 2. Record StockTransaction
            const issueTransaction = await tx.stockTransaction.create({
                data: {
                    itemId,
                    warehouseId: whId,
                    type: 'WORKSHOP_ISSUE',
                    quantity: -qty,
                    unitCost: item.avgCost,
                    totalCost: -(qty * item.avgCost),
                    referenceType: 'RepairOrder',
                    referenceId: repairOrderId,
                    notes: `صرف داخلي للورشة لأمر إصلاح رقم ${repairOrderId}`,
                },
            });
            await (0, inventoryLots_1.consumeInventoryLots)(tx, {
                itemId,
                warehouseId: whId,
                stockTransactionId: issueTransaction.id,
                quantity: qty,
            });
            // 3. Update RepairPart record
            const partUpdate = await tx.repairPart.updateMany({
                where: {
                    id: partId,
                    issuedQty: { lte: part.requestedQty - qty },
                    usedQty: part.usedQty,
                    returnedQty: part.returnedQty,
                },
                data: {
                    warehouseId: whId,
                    issuedQty: { increment: qty },
                    status: 'ISSUED',
                    issuedAt: new Date(),
                },
            });
            if (partUpdate.count !== 1)
                throw new Error('تغيرت كمية القطعة المطلوبة؛ أعد محاولة الصرف');
        });
        await (0, audit_1.logAudit)({
            action: 'ISSUE_PART',
            entity: 'RepairOrder',
            entityId: repairOrderId,
            details: `صرف عدد ${qty} من القطعة ${item.nameAr} للورشة`,
        });
        res.json({ success: true, message: 'تم صرف القطعة للورشة وخصمها من المخزون بنجاح' });
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
router.post('/job-cards/:id/parts/:partId/use', async (req, res) => {
    try {
        const quantity = Number(req.body?.quantity);
        if (!Number.isInteger(quantity) || quantity <= 0)
            return res.status(400).json({ error: 'أدخل كمية استخدام صحيحة' });
        const part = await prisma_1.prisma.repairPart.findFirst({
            where: { id: req.params.partId, repairOrderId: req.params.id },
        });
        if (!part)
            return res.status(404).json({ error: 'طلب القطعة غير موجود في أمر الإصلاح' });
        if (quantity > part.issuedQty - part.usedQty - part.returnedQty) {
            return res.status(400).json({ error: 'الكمية تتجاوز القطع المصروفة والمتاحة للاستخدام' });
        }
        const updated = await prisma_1.prisma.repairPart.updateMany({
            where: {
                id: part.id,
                issuedQty: part.issuedQty,
                returnedQty: part.returnedQty,
                usedQty: { lte: part.issuedQty - part.returnedQty - quantity },
            },
            data: {
                usedQty: { increment: quantity },
                status: part.usedQty + quantity + part.returnedQty >= part.issuedQty ? 'USED' : 'ISSUED',
            },
        });
        if (updated.count !== 1)
            throw new Error('تعذر تحديث استخدام القطعة');
        await (0, audit_1.logAudit)({
            action: 'USE_PART',
            entity: 'RepairOrder',
            entityId: req.params.id,
            details: `تسجيل استخدام ${quantity} من القطعة في أمر الإصلاح ${req.params.id}`,
        });
        res.json(updated);
    }
    catch (error) {
        console.error('Repair part usage update failed:', error);
        res.status(400).json({ error: error.message || 'تعذر تسجيل استخدام القطعة' });
    }
});
router.post('/job-cards/:id/parts/:partId/return', async (req, res) => {
    try {
        const quantity = Number(req.body?.quantity);
        if (!Number.isInteger(quantity) || quantity <= 0)
            return res.status(400).json({ error: 'أدخل كمية إرجاع صحيحة' });
        const part = await prisma_1.prisma.repairPart.findFirst({
            where: { id: req.params.partId, repairOrderId: req.params.id },
            include: { item: true },
        });
        if (!part)
            return res.status(404).json({ error: 'طلب القطعة غير موجود في أمر الإصلاح' });
        if (!part.itemId || !part.item) {
            return res.status(409).json({ error: 'البند الحر غير مرتبط بصنف مخزني ولا يمكن إرجاعه من المخزون' });
        }
        const itemId = part.itemId;
        const item = part.item;
        const availableToReturn = part.issuedQty - part.usedQty - part.returnedQty;
        if (quantity > availableToReturn)
            return res.status(400).json({ error: 'يمكن إرجاع القطع المصروفة وغير المستخدمة فقط' });
        const warehouseId = part.warehouseId;
        if (!warehouseId)
            return res.status(400).json({ error: 'لا يوجد مستودع مسجل لعملية الصرف' });
        await prisma_1.prisma.$transaction(async (tx) => {
            const partUpdate = await tx.repairPart.updateMany({
                where: {
                    id: part.id,
                    issuedQty: part.issuedQty,
                    usedQty: part.usedQty,
                    returnedQty: { lte: part.issuedQty - part.usedQty - quantity },
                },
                data: {
                    returnedQty: { increment: quantity },
                    status: part.usedQty + part.returnedQty + quantity >= part.issuedQty ? 'RETURNED' : 'ISSUED',
                },
            });
            if (partUpdate.count !== 1)
                throw new Error('تغير رصيد القطع المصروفة؛ أعد محاولة الإرجاع');
            await tx.stockBalance.upsert({
                where: { itemId_warehouseId: { itemId, warehouseId } },
                create: { itemId, warehouseId, quantity },
                update: { quantity: { increment: quantity } },
            });
            const returnTransaction = await tx.stockTransaction.create({
                data: {
                    itemId,
                    warehouseId,
                    type: 'WORKSHOP_RETURN',
                    quantity,
                    unitCost: part.costPrice,
                    totalCost: quantity * part.costPrice,
                    referenceType: 'RepairOrder',
                    referenceId: req.params.id,
                    notes: `إرجاع ${quantity} قطعة غير مستخدمة من أمر الإصلاح ${req.params.id}`,
                },
            });
            await (0, inventoryLots_1.restoreInventoryLots)(tx, {
                itemId,
                warehouseId,
                stockTransactionId: returnTransaction.id,
                quantity,
                sourceReferenceType: 'RepairOrder',
                sourceReferenceId: req.params.id,
                sourceTransactionType: 'WORKSHOP_ISSUE',
                returnTransactionType: 'WORKSHOP_RETURN',
                fallbackUnitCost: part.costPrice,
            });
        });
        await (0, audit_1.logAudit)({
            action: 'RETURN_PART',
            entity: 'RepairOrder',
            entityId: req.params.id,
            details: `إرجاع ${quantity} من القطعة ${item.nameAr} إلى المخزون`,
        });
        res.json({ success: true, returnedQty: part.returnedQty + quantity });
    }
    catch (error) {
        console.error('Repair part return failed:', error);
        res.status(400).json({ error: error.message || 'تعذر إرجاع القطعة إلى المخزون' });
    }
});
router.patch('/job-cards/:id/labor/:laborId/values', async (req, res) => {
    const total = Number(req.body?.total);
    const commissionRate = Number(req.body?.commissionRate);
    const commissionAmount = Number(req.body?.commissionAmount);
    if (![total, commissionRate, commissionAmount].every(Number.isFinite)
        || total < 0 || commissionRate < 0 || commissionRate > 100 || commissionAmount < 0) {
        return res.status(400).json({ error: 'قيمة المصنعية أو بيانات العمولة غير صحيحة' });
    }
    try {
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            const order = await tx.repairOrder.findFirst({
                where: { id: req.params.id, ...(0, branchScope_1.branchWhere)(req) },
                select: { id: true, orderNumber: true, status: true, salesInvoice: { select: { id: true } }, totalParts: true, discount: true, taxAmount: true },
            });
            if (!order)
                throw workshopError(404, 'أمر الإصلاح غير موجود أو خارج فرعك');
            if (['CLOSED', 'CANCELLED'].includes(order.status) || order.salesInvoice) {
                throw workshopError(409, 'لا يمكن تعديل المصنعية أو العمولة في أمر إصلاح مغلق أو تمت فوترته');
            }
            const labor = await tx.repairLabor.findFirst({
                where: { id: req.params.laborId, repairOrderId: order.id },
            });
            if (!labor)
                throw workshopError(404, 'خدمة العمل غير موجودة في أمر الإصلاح');
            if (total !== labor.total) {
                if (labor.estimateItemId) {
                    throw workshopError(409, 'عدّل قيمة المصنعية من عرض السعر لإرسال التعديل إلى العميل للموافقة');
                }
                if (labor.status !== 'PENDING' || labor.trackedMinutes > 0 || labor.timerStartedAt) {
                    throw workshopError(409, 'لا يمكن تعديل قيمة المصنعية بعد بدء تنفيذ الخدمة');
                }
            }
            const updatedLabor = await tx.repairLabor.update({
                where: { id: labor.id },
                data: {
                    total,
                    ...(total !== labor.total ? { rate: total } : {}),
                    commissionRate,
                    commissionAmount,
                },
            });
            const [laborTotal, subletTotal] = await Promise.all([
                tx.repairLabor.aggregate({ where: { repairOrderId: order.id }, _sum: { total: true } }),
                tx.repairSublet.aggregate({ where: { repairOrderId: order.id, status: { not: 'CANCELLED' } }, _sum: { charge: true } }),
            ]);
            const totalLabor = (laborTotal._sum.total || 0) + (subletTotal._sum.charge || 0);
            await tx.repairOrder.update({
                where: { id: order.id },
                data: {
                    totalLabor,
                    grandTotal: Math.max(0, order.totalParts + totalLabor - order.discount + order.taxAmount),
                },
            });
            return { labor: updatedLabor, orderNumber: order.orderNumber };
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'UPDATE_REPAIR_LABOR_VALUES',
            entity: 'RepairOrder',
            entityId: req.params.id,
            details: `تعديل المصنعية والعمولة للخدمة ${result.labor.serviceName} في أمر الإصلاح ${result.orderNumber}`,
            ipAddress: req.ip,
        });
        res.json(result.labor);
    }
    catch (error) {
        if (typeof error?.statusCode === 'number') {
            return res.status(error.statusCode).json({ error: error.message });
        }
        console.error('Updating repair labor values failed:', error);
        res.status(500).json({ error: 'تعذر تعديل المصنعية والعمولة' });
    }
});
router.post('/job-cards/:id/labor/:laborId/timer', async (req, res) => {
    try {
        const action = req.body?.action;
        if (!['START', 'PAUSE', 'COMPLETE'].includes(action)) {
            return res.status(400).json({ error: 'إجراء مؤقت العمل غير صالح' });
        }
        const labor = await prisma_1.prisma.repairLabor.findFirst({
            where: { id: req.params.laborId, repairOrderId: req.params.id },
        });
        if (!labor)
            return res.status(404).json({ error: 'خدمة العمل غير موجودة في أمر الإصلاح' });
        if (action === 'START' && labor.status === 'COMPLETED') {
            return res.status(409).json({ error: 'تم إنهاء تسجيل وقت هذه الخدمة' });
        }
        if (action === 'START' && labor.timerStartedAt) {
            return res.status(409).json({ error: 'مؤقت هذه الخدمة يعمل بالفعل' });
        }
        if (action !== 'START' && !labor.timerStartedAt) {
            return res.status(409).json({ error: 'لا يوجد مؤقت يعمل لهذه الخدمة' });
        }
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            if (action === 'START') {
                const started = await tx.repairLabor.updateMany({
                    where: { id: labor.id, timerStartedAt: null, status: { not: 'COMPLETED' } },
                    data: { timerStartedAt: new Date(), status: 'IN_PROGRESS' },
                });
                if (started.count !== 1)
                    throw new Error('تغيرت حالة مؤقت العمل؛ أعد المحاولة');
            }
            else {
                const elapsed = Math.max(0, Math.ceil((Date.now() - labor.timerStartedAt.getTime()) / 60000));
                const stopped = await tx.repairLabor.updateMany({
                    where: { id: labor.id, timerStartedAt: labor.timerStartedAt },
                    data: {
                        timerStartedAt: null,
                        trackedMinutes: { increment: elapsed },
                        status: action === 'COMPLETE' ? 'COMPLETED' : 'PENDING',
                        completedAt: action === 'COMPLETE' ? new Date() : null,
                    },
                });
                if (stopped.count !== 1)
                    throw new Error('تغيرت حالة مؤقت العمل؛ أعد المحاولة');
            }
            return tx.repairLabor.findUniqueOrThrow({ where: { id: labor.id } });
        });
        await (0, audit_1.logAudit)({
            action: `LABOR_TIMER_${action}`,
            entity: 'RepairOrder',
            entityId: req.params.id,
            details: `${action === 'START' ? 'بدء' : action === 'PAUSE' ? 'إيقاف مؤقت' : 'إنهاء'} تسجيل وقت خدمة ${labor.serviceName}`,
        });
        res.json(updated);
    }
    catch (error) {
        console.error('Repair labor timer update failed:', error);
        res.status(error.message?.includes('تغيرت') ? 409 : 400).json({ error: error.message || 'تعذر تحديث مؤقت العمل' });
    }
});
router.post('/job-cards/:id/payments', async (req, res) => {
    try {
        const amount = Number(req.body?.amount);
        const paymentMethod = req.body?.paymentMethod;
        if (!Number.isFinite(amount) || amount <= 0 || !['CASH', 'CARD'].includes(paymentMethod)) {
            return res.status(400).json({ error: 'أدخل مبلغًا صحيحًا وطريقة دفع نقدية أو بطاقة' });
        }
        const jobCard = await prisma_1.prisma.repairOrder.findUnique({
            where: { id: req.params.id },
            include: { customer: true, salesInvoice: true },
        });
        const invoice = jobCard?.salesInvoice;
        if (!jobCard || !invoice)
            return res.status(404).json({ error: 'لا توجد فاتورة مسجلة لأمر الإصلاح' });
        if (amount > invoice.remainingAmount)
            return res.status(400).json({ error: 'مبلغ التحصيل يتجاوز الرصيد المتبقي على الفاتورة' });
        const payment = await prisma_1.prisma.$transaction(async (tx) => {
            const cashbox = paymentMethod === 'CASH' ? await tx.cashbox.findFirst() : null;
            if (paymentMethod === 'CASH' && !cashbox)
                throw new Error('لا يوجد صندوق نقدية متاح لتسجيل التحصيل');
            const nextRemaining = invoice.remainingAmount - amount;
            const invoiceUpdate = await tx.salesInvoice.updateMany({
                where: { id: invoice.id, remainingAmount: { gte: amount }, status: { notIn: ['CANCELLED', 'RETURNED'] } },
                data: {
                    paidAmount: { increment: amount },
                    remainingAmount: { decrement: amount },
                    status: nextRemaining === 0 ? 'PAID' : 'PARTIALLY_PAID',
                    cashPaid: paymentMethod === 'CASH' ? { increment: amount } : undefined,
                    cardPaid: paymentMethod === 'CARD' ? { increment: amount } : undefined,
                },
            });
            if (invoiceUpdate.count !== 1)
                throw new Error('تغير الرصيد المتبقي؛ حدّث الصفحة وحاول مجددًا');
            await tx.customer.update({
                where: { id: invoice.customerId },
                data: { currentBalance: { decrement: amount } },
            });
            if (cashbox) {
                await tx.cashbox.update({
                    where: { id: cashbox.id },
                    data: { balance: { increment: amount } },
                });
                await tx.cashTransaction.create({
                    data: {
                        cashboxId: cashbox.id,
                        type: 'RECEIPT',
                        amount,
                        referenceType: 'SALES',
                        referenceId: invoice.id,
                        partyType: 'CUSTOMER',
                        partyName: jobCard.customer.name,
                        customerId: invoice.customerId,
                        description: `تحصيل دفعة فاتورة صيانة ${invoice.invoiceNumber}`,
                    },
                });
            }
            const createdPayment = await tx.invoicePayment.create({
                data: {
                    invoiceId: invoice.id,
                    amount,
                    paymentMethod,
                    cashboxId: cashbox?.id,
                },
            });
            await tx.repairOrder.update({
                where: { id: jobCard.id },
                data: {
                    paidAmount: { increment: amount },
                    remainingAmount: { decrement: amount },
                },
            });
            return createdPayment;
        });
        await (0, audit_1.logAudit)({
            action: 'REPAIR_INVOICE_PAYMENT',
            entity: 'RepairOrder',
            entityId: jobCard.id,
            details: `تحصيل دفعة بقيمة ${amount} ج.م للفاتورة ${invoice.invoiceNumber}`,
        });
        res.status(201).json(payment);
    }
    catch (error) {
        console.error('Repair invoice payment failed:', error);
        res.status(error.message?.includes('تغير') ? 409 : 400).json({ error: error.message || 'تعذر تسجيل الدفعة' });
    }
});
router.post('/job-cards/:id/handover', async (req, res) => {
    try {
        const { customerName, deliveryOdometer, checklist, signatureData, warrantyMonths, warrantyTerms } = req.body || {};
        const odometer = Number(deliveryOdometer);
        const months = Number(warrantyMonths);
        if (typeof customerName !== 'string' || !customerName.trim() || customerName.trim().length > 120) {
            return res.status(400).json({ error: 'اسم مستلم السيارة مطلوب' });
        }
        if (!Number.isInteger(odometer) || !Number.isInteger(months) || months < 0 || months > 36) {
            return res.status(400).json({ error: 'قراءة العداد أو مدة الضمان غير صحيحة' });
        }
        if (!checklist || typeof checklist !== 'object' ||
            ['keysReturned', 'vehicleInspected', 'documentsReturned', 'customerReceived'].some((key) => checklist[key] !== true)) {
            return res.status(400).json({ error: 'أكمل قائمة التحقق من التسليم قبل الإغلاق' });
        }
        if (typeof signatureData !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(signatureData) ||
            signatureData.length > 700_000) {
            return res.status(400).json({ error: 'توقيع العميل مطلوب وصيغته غير صالحة' });
        }
        if (typeof warrantyTerms === 'string' && warrantyTerms.length > 1200) {
            return res.status(400).json({ error: 'شروط الضمان تتجاوز الحد المسموح' });
        }
        const jobCard = await prisma_1.prisma.repairOrder.findUnique({
            where: { id: req.params.id },
            select: {
                id: true,
                status: true,
                currentOdometer: true,
                salesInvoice: { select: { id: true, remainingAmount: true } },
            },
        });
        if (!jobCard)
            return res.status(404).json({ error: 'أمر الإصلاح غير موجود' });
        if (!jobCard.salesInvoice)
            return res.status(409).json({ error: 'أصدر فاتورة الصيانة قبل تسجيل التسليم' });
        if (!(0, workshopStages_1.isRepairInvoiceSettled)(jobCard.salesInvoice.remainingAmount)) {
            return res.status(409).json({ error: 'سدد الرصيد المتبقي على فاتورة الصيانة قبل تسليم السيارة' });
        }
        if (jobCard.status !== 'READY_FOR_DELIVERY')
            return res.status(409).json({ error: 'أمر الإصلاح ليس بانتظار التسليم' });
        if (odometer < jobCard.currentOdometer)
            return res.status(400).json({ error: 'قراءة عداد التسليم لا يمكن أن تقل عن قراءة الاستقبال' });
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            const result = await tx.repairOrder.updateMany({
                where: { id: jobCard.id, status: 'READY_FOR_DELIVERY', deliveredAt: null },
                data: {
                    status: 'CLOSED',
                    deliveryOdometer: odometer,
                    deliveredAt: new Date(),
                    handoverCustomerName: customerName.trim(),
                    handoverSignatureData: signatureData,
                    handoverChecklist: JSON.stringify(checklist),
                    warrantyMonths: months,
                    warrantyTerms: typeof warrantyTerms === 'string' ? warrantyTerms.trim() || null : null,
                },
            });
            if (result.count === 1) {
                await tx.workshopServiceBay.updateMany({
                    where: { currentRepairOrderId: jobCard.id },
                    data: { currentRepairOrderId: null },
                });
            }
            return result;
        });
        if (updated.count !== 1)
            return res.status(409).json({ error: 'تم تسجيل التسليم بالفعل أو تغيرت حالة الأمر' });
        await (0, audit_1.logAudit)({
            action: 'REPAIR_HANDOVER',
            entity: 'RepairOrder',
            entityId: jobCard.id,
            details: `تسليم السيارة إلى ${customerName.trim()} وإغلاق أمر الإصلاح`,
        });
        res.json({ success: true, deliveredAt: new Date(), status: 'CLOSED' });
    }
    catch (error) {
        console.error('Repair handover failed:', error);
        res.status(error.statusCode || 500).json({ error: error.statusCode ? error.message : 'تعذر حفظ محضر التسليم' });
    }
});
// --- Final Maintenance Invoice Creation (Section 7: فاتورة الصيانة النهائية) ---
router.post('/job-cards/:id/invoice', async (req, res) => {
    try {
        const repairOrderId = req.params.id;
        const { paymentMethod = 'CASH' } = req.body;
        const jobCard = await prisma_1.prisma.repairOrder.findUnique({
            where: { id: repairOrderId },
            include: {
                customer: true,
                vehicle: true,
                parts: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: { item: true } },
                labors: { include: { technician: true } },
                subletWorks: { where: { status: { not: 'CANCELLED' } }, include: { technician: true, supplier: true } },
            },
        });
        if (!jobCard)
            return res.status(404).json({ error: 'أمر الإصلاح غير موجود' });
        if (jobCard.status !== 'READY_FOR_DELIVERY')
            return res.status(409).json({ error: 'يجب إكمال الإصلاح أولاً قبل إصدار الفاتورة النهائية' });
        if (await prisma_1.prisma.salesInvoice.findUnique({ where: { repairOrderId }, select: { id: true } })) {
            return res.status(409).json({ error: 'صدرت فاتورة لهذا الأمر بالفعل' });
        }
        const partsTotal = jobCard.parts.reduce((sum, part) => sum + part.unitPrice * part.usedQty, 0);
        const usedStockParts = jobCard.parts.filter((part) => part.itemId && part.usedQty > 0);
        const usedWarehouseIds = new Set(usedStockParts.map((part) => part.warehouseId).filter((warehouseId) => Boolean(warehouseId)));
        const invoiceWarehouseId = usedStockParts.length > 0
            && usedStockParts.every((part) => part.warehouseId)
            && usedWarehouseIds.size === 1
            ? [...usedWarehouseIds][0]
            : null;
        const subletLaborTotal = jobCard.subletWorks.reduce((sum, work) => sum + work.charge, 0);
        const laborTotal = jobCard.labors.reduce((sum, l) => sum + l.total, 0) + subletLaborTotal;
        const disc = req.body.discount === undefined ? jobCard.discount : Number(req.body.discount);
        if (!Number.isFinite(disc) || disc < 0 || disc > partsTotal + laborTotal) {
            return res.status(400).json({ error: 'قيمة الخصم غير صحيحة' });
        }
        const subtotal = partsTotal + laborTotal;
        const taxable = subtotal - disc;
        const company = await prisma_1.prisma.companySetting.findFirst({ select: { taxRate: true } });
        const taxRate = company?.taxRate ?? 0;
        const taxAmount = (taxable * taxRate) / 100;
        const grandTotal = taxable + taxAmount;
        if (!['CASH', 'CARD', 'SPLIT', 'CREDIT'].includes(paymentMethod)) {
            return res.status(400).json({ error: 'طريقة الدفع غير صالحة' });
        }
        const submittedCash = Number(req.body.cashPaid ?? 0);
        const submittedCard = Number(req.body.cardPaid ?? 0);
        if (![submittedCash, submittedCard].every((value) => Number.isFinite(value) && value >= 0)) {
            return res.status(400).json({ error: 'مبالغ الدفع غير صحيحة' });
        }
        const cash = paymentMethod === 'CASH' ? grandTotal : paymentMethod === 'SPLIT' ? submittedCash : 0;
        const card = paymentMethod === 'CARD' ? grandTotal : paymentMethod === 'SPLIT' ? submittedCard : 0;
        const paid = cash + card;
        if (paid > grandTotal)
            return res.status(400).json({ error: 'إجمالي الدفعة يتجاوز قيمة الفاتورة' });
        const remainingAmount = grandTotal - paid;
        const invoice = await (0, documentNumbers_1.withInvoiceTransaction)(prisma_1.prisma, async (tx) => {
            const activeOrder = await tx.repairOrder.findFirst({
                where: { id: repairOrderId, status: 'READY_FOR_DELIVERY', salesInvoice: { is: null } },
                select: { id: true },
            });
            if (!activeOrder)
                throw new Error('تغيرت حالة أمر الإصلاح أو صدرت فاتورته بالفعل');
            if (remainingAmount > 0) {
                const customer = await tx.customer.findFirst({
                    where: { id: jobCard.customerId, active: true },
                    select: { currentBalance: true, creditLimit: true },
                });
                if (!customer)
                    throw new Error('العميل غير موجود أو غير نشط');
                (0, customerCreditLimit_1.assertCustomerCreditAvailable)(customer.currentBalance, customer.creditLimit, remainingAmount);
            }
            const cashbox = cash > 0 ? await tx.cashbox.findFirst() : null;
            if (cash > 0 && !cashbox)
                throw new Error('لا يوجد صندوق نقدية متاح لتسجيل التحصيل');
            const invoiceNumber = await (0, documentNumbers_1.nextInvoiceNumber)(tx, 'MINV');
            // 1. Create Final Sales Invoice
            const inv = await tx.salesInvoice.create({
                data: {
                    invoiceNumber,
                    customerId: jobCard.customerId,
                    vehicleId: jobCard.vehicleId,
                    repairOrderId: jobCard.id,
                    warehouseId: invoiceWarehouseId,
                    branchId: jobCard.branchId,
                    invoiceType: 'MAINTENANCE',
                    subtotal,
                    discount: disc,
                    taxAmount,
                    grandTotal,
                    paidAmount: paid,
                    remainingAmount,
                    paymentMethod,
                    cashPaid: cash,
                    cardPaid: card,
                    status: remainingAmount === 0 ? 'PAID' : paid > 0 ? 'PARTIALLY_PAID' : 'POSTED',
                    notes: `فاتورة صيانة شاملة لأمر الإصلاح رقم ${jobCard.orderNumber}`,
                    items: {
                        create: [
                            ...jobCard.parts.filter((part) => part.usedQty > 0).map((p) => ({
                                itemId: p.itemId || null,
                                warehouseId: p.itemId ? p.warehouseId : null,
                                description: p.item?.nameAr || p.description || 'قطعة غيار',
                                quantity: p.usedQty,
                                unitPrice: p.unitPrice,
                                costPrice: p.costPrice,
                                discount: 0,
                                taxRate,
                                taxAmount: (p.unitPrice * p.usedQty * taxRate) / 100,
                                total: p.unitPrice * p.usedQty * (1 + taxRate / 100),
                                itemType: 'PART',
                            })),
                            ...jobCard.labors.map((l) => ({
                                description: l.serviceName,
                                quantity: 1,
                                unitPrice: l.total,
                                costPrice: 0,
                                discount: 0,
                                taxRate,
                                taxAmount: (l.total * taxRate) / 100,
                                total: l.total * (1 + taxRate / 100),
                                itemType: 'LABOR',
                                technicianId: l.technicianId,
                            })),
                            ...jobCard.subletWorks.map((work) => ({
                                description: `عمل خارجي - ${work.description}${work.supplierName ? ` (${work.supplierName})` : ''}`,
                                quantity: 1,
                                unitPrice: work.charge,
                                costPrice: work.cost,
                                discount: 0,
                                taxRate,
                                taxAmount: (work.charge * taxRate) / 100,
                                total: work.charge * (1 + taxRate / 100),
                                itemType: 'LABOR',
                                technicianId: work.technicianId,
                            })),
                        ],
                    },
                },
                include: { items: true, customer: true, vehicle: true },
            });
            if (cash > 0 && cashbox) {
                await tx.cashbox.update({
                    where: { id: cashbox.id },
                    data: { balance: { increment: cash } },
                });
                await tx.cashTransaction.create({
                    data: {
                        cashboxId: cashbox.id,
                        type: 'RECEIPT',
                        amount: cash,
                        referenceType: 'SALES',
                        referenceId: inv.id,
                        partyType: 'CUSTOMER',
                        partyName: jobCard.customer.name,
                        customerId: jobCard.customerId,
                        description: `تحصيل فاتورة صيانة أمر إصلاح ${jobCard.orderNumber}`,
                    },
                });
            }
            if (cash > 0) {
                await tx.invoicePayment.create({
                    data: { invoiceId: inv.id, amount: cash, paymentMethod: 'CASH', cashboxId: cashbox.id },
                });
            }
            if (card > 0) {
                await tx.invoicePayment.create({
                    data: { invoiceId: inv.id, amount: card, paymentMethod: 'CARD' },
                });
            }
            // Invoice creation leaves the order open until a signed handover is recorded.
            const updatedOrder = await tx.repairOrder.updateMany({
                where: { id: jobCard.id, status: 'READY_FOR_DELIVERY' },
                data: {
                    status: 'READY_FOR_DELIVERY',
                    totalParts: partsTotal,
                    totalLabor: laborTotal,
                    discount: disc,
                    taxAmount,
                    grandTotal,
                    paidAmount: paid,
                    remainingAmount,
                    actualCompletion: jobCard.actualCompletion || new Date(),
                },
            });
            if (updatedOrder.count !== 1)
                throw new Error('تغيرت حالة أمر الإصلاح؛ أعد المحاولة');
            // 3. Record technician commissions
            for (const l of jobCard.labors) {
                if (l.technicianId && l.commissionAmount > 0) {
                    await tx.commission.create({
                        data: {
                            employeeId: l.technicianId,
                            repairOrderId: jobCard.id,
                            amount: l.commissionAmount,
                            rate: l.commissionRate,
                            calculatedOn: l.total,
                            status: 'PENDING',
                            notes: `عمولة خدمة ${l.serviceName} لأمر إصلاح ${jobCard.orderNumber}`,
                        },
                    });
                }
            }
            // 4. Update customer balance if remaining amount exists
            if (remainingAmount > 0) {
                await tx.customer.update({
                    where: { id: jobCard.customerId },
                    data: { currentBalance: { increment: remainingAmount } },
                });
            }
            const discountRatio = subtotal > 0 ? taxable / subtotal : 0;
            const partsCost = jobCard.parts.reduce((sum, part) => sum + part.costPrice * part.usedQty, 0);
            const accountingLines = [
                ...(cash > 0 ? [{ accountCode: '1000', debit: cash, label: 'تحصيل نقدي' }] : []),
                ...(card > 0 ? [{ accountCode: '1010', debit: card, label: 'تحصيل بالبطاقة' }] : []),
                ...(remainingAmount > 0 ? [{
                        accountCode: '1100',
                        debit: remainingAmount,
                        label: 'ذمم العميل',
                        partnerType: 'CUSTOMER',
                        partnerId: jobCard.customerId,
                    }] : []),
                ...(partsTotal * discountRatio > 0 ? [{ accountCode: '4000', credit: partsTotal * discountRatio, label: 'إيرادات قطع الغيار' }] : []),
                ...(laborTotal * discountRatio > 0 ? [{ accountCode: '4100', credit: laborTotal * discountRatio, label: 'إيرادات خدمات الصيانة' }] : []),
                ...(taxAmount > 0 ? [{ accountCode: '2100', credit: taxAmount, label: 'ضريبة قيمة مضافة - مخرجات' }] : []),
                ...(partsCost > 0 ? [
                    { accountCode: '5000', debit: partsCost, label: 'تكلفة قطع الغيار المستخدمة' },
                    { accountCode: '1200', credit: partsCost, label: 'تخفيض مخزون قطع الغيار' },
                ] : []),
            ];
            await (0, accounting_1.postJournalEntry)(tx, {
                journalCode: 'SAL',
                memo: `فاتورة صيانة ${inv.invoiceNumber}`,
                referenceType: 'SalesInvoice',
                referenceId: inv.id,
                branchId: jobCard.branchId || null,
                lines: accountingLines,
            });
            return inv;
        });
        await (0, audit_1.logAudit)({
            action: 'INVOICE_JOB_CARD',
            entity: 'RepairOrder',
            entityId: jobCard.id,
            details: `إصدار فاتورة الصيانة النهائية ${invoice.invoiceNumber} لأمر الإصلاح ${jobCard.orderNumber} بانتظار محضر التسليم`,
        });
        res.status(201).json(invoice);
    }
    catch (err) {
        console.error('Job Card Invoicing error:', err);
        res.status(400).json({ error: err.message });
    }
});
exports.default = router;
