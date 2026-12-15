"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = require("../lib/prisma");
const audit_1 = require("../middleware/audit");
const whatsappQr_1 = require("../services/whatsappQr");
const whatsappDocuments_1 = require("../services/whatsappDocuments");
const documentNumbers_1 = require("../services/documentNumbers");
const accounting_1 = require("../services/accounting");
const branchScope_1 = require("../services/branchScope");
const supplierPriceComparison_1 = require("../services/supplierPriceComparison");
const customerShortageRequests_1 = require("../services/customerShortageRequests");
const purchaseReturns_1 = require("../services/purchaseReturns");
const purchaseInvoiceDefaults_1 = require("../services/purchaseInvoiceDefaults");
const inventoryLots_1 = require("../services/inventoryLots");
const purchaseRequestEdits_1 = require("../services/purchaseRequestEdits");
const router = (0, express_1.Router)();
router.get('/supplier-price-comparisons', async (_req, res) => {
    try {
        const comparisons = await prisma_1.prisma.supplierPriceComparison.findMany({
            orderBy: { createdAt: 'desc' },
            take: 100,
        });
        res.json(comparisons.map((comparison) => ({
            ...comparison,
            sourceFiles: JSON.parse(comparison.sourceFiles),
            offers: JSON.parse(comparison.offers),
            comparison: JSON.parse(comparison.comparison),
        })));
    }
    catch (error) {
        console.error('Failed to load supplier price comparisons:', error);
        res.status(500).json({ error: 'تعذر تحميل سجل مقارنات الموردين' });
    }
});
router.get('/supplier-price-comparisons/:id', async (req, res) => {
    try {
        const comparison = await prisma_1.prisma.supplierPriceComparison.findUnique({ where: { id: req.params.id } });
        if (!comparison)
            return res.status(404).json({ error: 'مقارنة الأسعار غير موجودة' });
        res.json({
            ...comparison,
            sourceFiles: JSON.parse(comparison.sourceFiles),
            offers: JSON.parse(comparison.offers),
            comparison: JSON.parse(comparison.comparison),
        });
    }
    catch (error) {
        console.error('Failed to load supplier price comparison:', error);
        res.status(500).json({ error: 'تعذر تحميل مقارنة الأسعار' });
    }
});
router.post('/supplier-price-comparisons', async (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const sourceFiles = req.body?.sourceFiles;
    if (!title || title.length > 120 || !Array.isArray(sourceFiles)
        || sourceFiles.length < 1 || sourceFiles.length > 20
        || sourceFiles.some((file) => typeof file !== 'string' || file.length > 255)) {
        return res.status(400).json({ error: 'اسم المقارنة وملفات الموردين غير صالحة' });
    }
    try {
        const offers = (0, supplierPriceComparison_1.normalizeSupplierPriceOffers)(req.body?.offers);
        const comparison = (0, supplierPriceComparison_1.compareSupplierPriceOffers)(offers);
        const created = await prisma_1.prisma.supplierPriceComparison.create({
            data: {
                title,
                sourceFiles: JSON.stringify(sourceFiles),
                offerCount: offers.length,
                offers: JSON.stringify(offers),
                comparison: JSON.stringify(comparison),
                createdById: req.user?.id || null,
            },
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'SupplierPriceComparison',
            entityId: created.id,
            details: `حفظ مقارنة أسعار الموردين ${title} (${offers.length} عرضًا)`,
            ipAddress: req.ip,
        });
        res.status(201).json({
            ...created,
            sourceFiles: JSON.parse(created.sourceFiles),
            offers: JSON.parse(created.offers),
            comparison: JSON.parse(created.comparison),
        });
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر حفظ مقارنة أسعار الموردين';
        res.status(400).json({ error: message });
    }
});
router.get('/items/:itemId/price-history', async (req, res) => {
    try {
        const item = await prisma_1.prisma.item.findUnique({
            where: { id: req.params.itemId },
            select: { id: true, nameAr: true, sku: true },
        });
        if (!item)
            return res.status(404).json({ error: 'الصنف غير موجود' });
        const where = {
            itemId: item.id,
            invoice: {
                ...(0, branchScope_1.branchWhere)(req),
                status: { notIn: ['DRAFT', 'CANCELLED'] },
            },
        };
        const [history, aggregate] = await Promise.all([
            prisma_1.prisma.purchaseInvoiceItem.findMany({
                where,
                include: {
                    invoice: {
                        select: {
                            invoiceNumber: true,
                            date: true,
                            supplier: { select: { id: true, name: true, paymentTermsDays: true } },
                        },
                    },
                },
                orderBy: [{ invoice: { date: 'desc' } }, { createdAt: 'desc' }],
                take: 50,
            }),
            prisma_1.prisma.purchaseInvoiceItem.aggregate({
                where,
                _min: { unitPrice: true },
                _max: { unitPrice: true },
                _avg: { unitPrice: true },
                _count: { _all: true },
            }),
        ]);
        const latest = history[0];
        res.json({
            item,
            summary: aggregate._count._all > 0 ? {
                minPrice: aggregate._min.unitPrice,
                maxPrice: aggregate._max.unitPrice,
                averagePrice: aggregate._avg.unitPrice,
                lastPrice: latest?.unitPrice ?? null,
                lastSupplyDate: latest?.invoice.date ?? null,
                lastSupplier: latest?.invoice.supplier ?? null,
                observations: aggregate._count._all,
                spreadPercent: aggregate._min.unitPrice && aggregate._min.unitPrice > 0
                    ? Math.round((((aggregate._max.unitPrice ?? 0) - aggregate._min.unitPrice) / aggregate._min.unitPrice) * 10000) / 100
                    : 0,
            } : null,
            prices: history.map(({ invoice, quantity, unitPrice }) => ({
                supplier: invoice.supplier,
                invoiceNumber: invoice.invoiceNumber,
                date: invoice.date,
                quantity,
                unitPrice,
            })),
        });
    }
    catch (error) {
        console.error('Failed to load supplier price history:', error);
        res.status(500).json({ error: 'تعذر تحميل مقارنة أسعار الموردين' });
    }
});
// --- Purchase Requests ---
router.get('/requests', async (req, res) => {
    try {
        const requests = await prisma_1.prisma.purchaseRequest.findMany({
            include: {
                supplier: true,
                warehouse: true,
                items: { include: { item: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json(requests);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.put('/requests/:id', async (req, res) => {
    const supplierId = typeof req.body?.supplierId === 'string' ? req.body.supplierId.trim() : '';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) || null : null;
    if (!supplierId)
        return res.status(400).json({ error: 'حدد المورد للطلب' });
    let normalizedItems;
    try {
        normalizedItems = (0, purchaseRequestEdits_1.normalizePurchaseRequestEditItems)(req.body?.items);
    }
    catch (validationError) {
        return res.status(400).json({ error: validationError instanceof Error ? validationError.message : 'بيانات أصناف طلب النواقص غير صالحة' });
    }
    try {
        const supplier = await prisma_1.prisma.supplier.findFirst({
            where: { id: supplierId, active: true },
            select: { id: true },
        });
        if (!supplier)
            return res.status(400).json({ error: 'المورد المحدد غير موجود أو غير نشط' });
        const matchingItems = await prisma_1.prisma.item.findMany({
            where: { id: { in: normalizedItems.map((item) => item.itemId) }, active: true },
            select: { id: true },
        });
        if (matchingItems.length !== normalizedItems.length) {
            return res.status(400).json({ error: 'يوجد صنف غير موجود أو مؤرشف ضمن الطلب' });
        }
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            const updateResult = await tx.purchaseRequest.updateMany({
                where: {
                    id: req.params.id,
                    requestType: 'SHORTAGE',
                    status: 'PENDING',
                    supplierResponse: null,
                },
                data: {
                    supplierId: supplier.id,
                    reason,
                    publicTokenHash: null,
                    publicTokenExpiresAt: null,
                },
            });
            if (updateResult.count !== 1)
                throw new Error('REQUEST_NOT_EDITABLE');
            await tx.purchaseRequestItem.deleteMany({ where: { requestId: req.params.id } });
            await tx.purchaseRequestItem.createMany({
                data: normalizedItems.map((item) => ({ ...item, requestId: req.params.id })),
            });
            return tx.purchaseRequest.findUnique({
                where: { id: req.params.id },
                include: {
                    supplier: true,
                    warehouse: true,
                    items: { include: { item: true } },
                },
            });
        });
        if (!updated)
            return res.status(404).json({ error: 'طلب النواقص غير موجود' });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'UPDATE',
            entity: 'PurchaseRequest',
            entityId: updated.id,
            details: `تعديل طلب النواقص ${updated.requestNumber} وتحديث المورد والأصناف`,
            ipAddress: req.ip,
        });
        let whatsappNotification = {
            sent: false, queued: false, reason: 'automatic_delivery_disabled',
        };
        try {
            const delivery = await (0, whatsappDocuments_1.enqueueWhatsappDocument)('purchaseRequest', updated.id, req.user?.id, false, undefined, `updated-${Date.now()}`);
            whatsappNotification = { sent: false, queued: Boolean(delivery), reason: delivery ? undefined : 'automatic_delivery_disabled' };
        }
        catch (error) {
            console.error(`Updated purchase request enqueue failed for ${updated.requestNumber}:`, error);
            whatsappNotification = { sent: false, queued: false, error: error instanceof Error ? error.message : 'تعذر وضع الطلب في قائمة الإرسال' };
        }
        res.json({ ...updated, whatsappNotification });
    }
    catch (error) {
        if (error.message === 'REQUEST_NOT_EDITABLE') {
            const request = await prisma_1.prisma.purchaseRequest.findUnique({
                where: { id: req.params.id },
                select: { id: true },
            });
            return res.status(request ? 409 : 404).json({
                error: request
                    ? 'لا يمكن تعديل الطلب بعد تسجيل رد المورد أو تغيير حالته'
                    : 'طلب النواقص غير موجود',
            });
        }
        console.error('Purchase request update failed:', error);
        res.status(400).json({ error: error.message || 'تعذر تعديل طلب النواقص' });
    }
});
router.patch('/requests/:id/cancel', async (req, res) => {
    try {
        const result = await prisma_1.prisma.purchaseRequest.updateMany({
            where: {
                id: req.params.id,
                requestType: 'SHORTAGE',
                status: 'PENDING',
                supplierResponse: null,
            },
            data: {
                status: 'CANCELLED',
                publicTokenHash: null,
                publicTokenExpiresAt: null,
            },
        });
        if (result.count !== 1) {
            const request = await prisma_1.prisma.purchaseRequest.findUnique({
                where: { id: req.params.id },
                select: { id: true },
            });
            return res.status(request ? 409 : 404).json({
                error: request
                    ? 'لا يمكن إلغاء الطلب بعد تسجيل رد المورد أو تغيير حالته'
                    : 'طلب النواقص غير موجود',
            });
        }
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CANCEL',
            entity: 'PurchaseRequest',
            entityId: req.params.id,
            details: `إلغاء طلب النواقص ${req.params.id}`,
            ipAddress: req.ip,
        });
        res.json({ success: true });
    }
    catch (error) {
        console.error('Purchase request cancellation failed:', error);
        res.status(500).json({ error: 'تعذر إلغاء طلب النواقص' });
    }
});
router.post('/requests', async (req, res) => {
    try {
        const { items, ...data } = req.body;
        const requestType = data.requestType === 'PURCHASE' ? 'PURCHASE' : 'SHORTAGE';
        if (!Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ error: 'أضف صنفًا واحدًا على الأقل إلى الطلب' });
        }
        if (items.some((item) => !item.itemId || !Number.isInteger(Number(item.quantity)) || Number(item.quantity) <= 0)) {
            return res.status(400).json({ error: 'بيانات أصناف طلب النواقص غير صالحة' });
        }
        const count = await prisma_1.prisma.purchaseRequest.count();
        const requestNumber = `PR-${new Date().getFullYear()}-${String(count + 1).padStart(3, '0')}`;
        const request = await prisma_1.prisma.purchaseRequest.create({
            data: {
                ...data,
                requestType,
                requestNumber,
                items: {
                    create: items.map((i) => ({
                        itemId: i.itemId,
                        quantity: parseInt(i.quantity),
                        estimatedPrice: parseFloat(i.estimatedPrice) || 0,
                        notes: i.notes || null,
                    })),
                },
            },
            include: { items: { include: { item: true } }, supplier: true, warehouse: true },
        });
        await (0, audit_1.logAudit)({ action: 'CREATE', entity: 'PurchaseRequest', entityId: request.id, details: `إنشاء طلب شراء ${requestNumber}` });
        try {
            const integration = await prisma_1.prisma.notificationIntegration.findUnique({ where: { id: 1 } });
            const whatsapp = await (0, whatsappQr_1.getWhatsappQrStatus)();
            if (integration?.whatsappPhone && whatsapp.connected) {
                await (0, whatsappQr_1.sendWhatsappQrMessage)(integration.whatsappPhone, `تنبيه من نظام Alasly: تم إنشاء ${requestType === 'PURCHASE' ? 'طلب شراء' : 'طلب نواقص'} ${request.requestNumber} بواسطة المستخدم الحالي. عدد الأصناف: ${request.items.length}. افتح قسم المشتريات للمراجعة.`);
            }
        }
        catch (notificationError) {
            console.error('Manager purchase request WhatsApp notification failed:', notificationError);
        }
        let whatsappNotification = {
            sent: false, queued: false, reason: 'automatic_delivery_disabled',
        };
        try {
            const delivery = await (0, whatsappDocuments_1.enqueueWhatsappDocument)('purchaseRequest', request.id);
            whatsappNotification = { sent: false, queued: Boolean(delivery), reason: delivery ? undefined : 'automatic_delivery_disabled' };
        }
        catch (error) {
            console.error(`Purchase request enqueue failed for ${request.requestNumber}:`, error);
            whatsappNotification = { sent: false, queued: false, error: error instanceof Error ? error.message : 'تعذر وضع الطلب في قائمة الإرسال' };
        }
        res.status(201).json({ ...request, whatsappNotification });
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// --- Purchase Invoices ---
router.get('/invoices', async (req, res) => {
    try {
        const invoices = await prisma_1.prisma.purchaseInvoice.findMany({
            where: (0, branchScope_1.branchWhere)(req),
            include: {
                supplier: true,
                warehouse: true,
                items: { include: { item: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json(invoices);
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.get('/returns', async (req, res) => {
    try {
        const returns = await prisma_1.prisma.purchaseReturn.findMany({
            where: { purchaseInvoice: { is: (0, branchScope_1.branchWhere)(req) } },
            include: {
                supplier: { select: { id: true, name: true } },
                warehouse: { select: { id: true, name: true } },
                purchaseInvoice: { select: { id: true, invoiceNumber: true, date: true } },
                items: { include: { item: { select: { id: true, nameAr: true, sku: true } } } },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json(returns);
    }
    catch (error) {
        console.error('Failed to load purchase returns:', error);
        res.status(500).json({ error: 'تعذر تحميل مرتجعات المشتريات' });
    }
});
router.post('/returns', async (req, res) => {
    const purchaseInvoiceId = req.body?.purchaseInvoiceId;
    const expectedResolutionDate = req.body?.expectedResolutionDate;
    if (expectedResolutionDate !== undefined && expectedResolutionDate !== null && expectedResolutionDate !== ''
        && !(0, inventoryLots_1.parseLotExpiryDate)(expectedResolutionDate).valid) {
        return res.status(400).json({ error: 'تاريخ متابعة المورد غير صالح' });
    }
    const requestedItems = Array.isArray(req.body?.items)
        ? req.body.items.map((item) => ({
            itemId: typeof item?.itemId === 'string' ? item.itemId : '',
            quantity: Number(item?.quantity),
        }))
        : [];
    if (typeof purchaseInvoiceId !== 'string' || !purchaseInvoiceId
        || requestedItems.length === 0
        || requestedItems.some((item) => !item.itemId || !Number.isSafeInteger(item.quantity) || item.quantity <= 0)) {
        return res.status(400).json({ error: 'بيانات مرتجع المشتريات غير صالحة' });
    }
    try {
        const purchaseReturn = await (0, documentNumbers_1.withInvoiceTransaction)(prisma_1.prisma, async (tx) => {
            const invoice = await tx.purchaseInvoice.findFirst({
                where: { id: purchaseInvoiceId, ...(0, branchScope_1.branchWhere)(req) },
                include: {
                    items: true,
                    returns: { where: { status: 'POSTED' }, include: { items: true } },
                },
            });
            if (!invoice || ['DRAFT', 'CANCELLED'].includes(invoice.status)) {
                throw new Error('فاتورة المشتريات غير موجودة أو غير معتمدة');
            }
            const snapshot = (0, purchaseReturns_1.buildPurchaseReturnSnapshot)({
                invoiceSubtotal: invoice.subtotal,
                invoiceDiscount: invoice.discount,
                invoiceTaxAmount: invoice.taxAmount,
                invoiceItems: invoice.items,
                existingReturns: invoice.returns.flatMap((purchaseReturn) => purchaseReturn.items),
                requestedItems,
            });
            const returnNumber = await (0, documentNumbers_1.nextInvoiceNumber)(tx, 'PRET');
            const created = await tx.purchaseReturn.create({
                data: {
                    returnNumber,
                    purchaseInvoiceId: invoice.id,
                    supplierId: invoice.supplierId,
                    warehouseId: invoice.warehouseId,
                    subtotal: snapshot.subtotal,
                    taxAmount: snapshot.taxAmount,
                    totalAmount: snapshot.totalAmount,
                    reason: typeof req.body?.reason === 'string' ? req.body.reason.trim() || null : null,
                    expectedResolutionDate: expectedResolutionDate
                        ? (0, inventoryLots_1.parseLotExpiryDate)(expectedResolutionDate).expiresAt
                        : null,
                    createdById: req.user?.id,
                    items: {
                        create: snapshot.items,
                    },
                },
            });
            const returnedQuantities = new Map();
            for (const item of snapshot.items) {
                returnedQuantities.set(item.itemId, (returnedQuantities.get(item.itemId) || 0) + item.quantity);
            }
            for (const [itemId, quantity] of returnedQuantities) {
                const stockBalance = await tx.stockBalance.findUnique({
                    where: { itemId_warehouseId: { itemId, warehouseId: invoice.warehouseId } },
                });
                if (!stockBalance || stockBalance.quantity - stockBalance.reservedQty < quantity) {
                    throw new Error('الكمية المتاحة في المستودع لا تكفي لإتمام المرتجع');
                }
                await tx.stockBalance.update({
                    where: { id: stockBalance.id },
                    data: { quantity: { decrement: quantity } },
                });
            }
            for (const item of snapshot.items) {
                const returnTransaction = await tx.stockTransaction.create({
                    data: {
                        itemId: item.itemId,
                        warehouseId: invoice.warehouseId,
                        type: 'PURCHASE_RETURN',
                        quantity: -item.quantity,
                        unitCost: item.unitPrice,
                        totalCost: item.total,
                        referenceType: 'PurchaseReturn',
                        referenceId: created.id,
                        notes: `مرتجع مشتريات ${returnNumber} للفاتورة ${invoice.invoiceNumber}`,
                        createdById: req.user?.id,
                    },
                });
                await (0, inventoryLots_1.consumeInventoryLots)(tx, {
                    itemId: item.itemId,
                    warehouseId: invoice.warehouseId,
                    stockTransactionId: returnTransaction.id,
                    quantity: item.quantity,
                    allowExpired: true,
                });
            }
            await tx.supplier.update({
                where: { id: invoice.supplierId },
                data: { currentBalance: { decrement: snapshot.totalAmount } },
            });
            if (snapshot.totalAmount > 0) {
                await (0, accounting_1.postJournalEntry)(tx, {
                    journalCode: 'PUR',
                    memo: `مرتجع مشتريات ${returnNumber}`,
                    referenceType: 'PurchaseReturn',
                    referenceId: created.id,
                    branchId: invoice.branchId,
                    createdById: req.user?.id,
                    lines: [
                        {
                            accountCode: '2000',
                            debit: snapshot.totalAmount,
                            label: 'خصم قيمة مرتجع المشتريات من ذمم المورد',
                            partnerType: 'SUPPLIER',
                            partnerId: invoice.supplierId,
                        },
                        {
                            accountCode: '1200',
                            credit: snapshot.totalAmount,
                            label: 'إخراج قيمة المرتجع من المخزون',
                        },
                    ],
                });
            }
            return tx.purchaseReturn.findUniqueOrThrow({
                where: { id: created.id },
                include: {
                    supplier: { select: { id: true, name: true } },
                    warehouse: { select: { id: true, name: true } },
                    purchaseInvoice: { select: { id: true, invoiceNumber: true, date: true } },
                    items: { include: { item: { select: { id: true, nameAr: true, sku: true } } } },
                },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'POST',
            entity: 'PurchaseReturn',
            entityId: purchaseReturn.id,
            details: `إصدار مرتجع مشتريات ${purchaseReturn.returnNumber} بمبلغ ${purchaseReturn.totalAmount} ج.م`,
            ipAddress: req.ip,
        });
        void (0, whatsappDocuments_1.enqueueWhatsappDocument)('purchaseReturn', purchaseReturn.id, req.user?.id)
            .catch((error) => console.error(`Purchase return WhatsApp enqueue failed for ${purchaseReturn.returnNumber}:`, error));
        res.status(201).json(purchaseReturn);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر إنشاء مرتجع المشتريات';
        res.status(400).json({ error: message });
    }
});
router.patch('/returns/:id/resolution', async (req, res) => {
    const { resolutionStatus, supplierCreditNoteNumber } = req.body ?? {};
    if (!['CONFIRMED', 'REJECTED'].includes(resolutionStatus)
        || (supplierCreditNoteNumber !== undefined && supplierCreditNoteNumber !== null
            && (typeof supplierCreditNoteNumber !== 'string' || supplierCreditNoteNumber.trim().length > 100))) {
        return res.status(400).json({ error: 'بيانات تسوية مرتجع المورد غير صالحة' });
    }
    try {
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            const current = await tx.purchaseReturn.findFirst({
                where: { id: req.params.id, purchaseInvoice: { is: (0, branchScope_1.branchWhere)(req) } },
                include: { items: true, purchaseInvoice: { select: { branchId: true } } },
            });
            if (!current)
                throw new Error('مرتجع المشتريات غير موجود');
            if (current.supplierResolutionStatus !== 'PENDING') {
                throw new Error('تمت تسوية المرتجع مع المورد ولا يمكن تعديل حالته');
            }
            if (resolutionStatus === 'REJECTED') {
                const quantities = new Map();
                for (const item of current.items) {
                    quantities.set(item.itemId, (quantities.get(item.itemId) || 0) + item.quantity);
                }
                for (const [itemId, quantity] of quantities) {
                    const balance = await tx.stockBalance.findUnique({
                        where: { itemId_warehouseId: { itemId, warehouseId: current.warehouseId } },
                    });
                    if (balance) {
                        await tx.stockBalance.update({ where: { id: balance.id }, data: { quantity: { increment: quantity } } });
                    }
                    else {
                        await tx.stockBalance.create({ data: { itemId, warehouseId: current.warehouseId, quantity } });
                    }
                }
                for (const item of current.items) {
                    const transaction = await tx.stockTransaction.create({
                        data: {
                            itemId: item.itemId,
                            warehouseId: current.warehouseId,
                            type: 'PURCHASE_RETURN_REJECTED',
                            quantity: item.quantity,
                            unitCost: item.unitPrice,
                            totalCost: item.total,
                            referenceType: 'PurchaseReturn',
                            referenceId: current.id,
                            notes: `إعادة أصناف رفض المورد استلامها من المرتجع ${current.returnNumber}`,
                            createdById: req.user?.id,
                        },
                    });
                    await (0, inventoryLots_1.restoreInventoryLots)(tx, {
                        itemId: item.itemId,
                        warehouseId: current.warehouseId,
                        stockTransactionId: transaction.id,
                        quantity: item.quantity,
                        sourceReferenceType: 'PurchaseReturn',
                        sourceReferenceId: current.id,
                        sourceTransactionType: 'PURCHASE_RETURN',
                        returnTransactionType: 'PURCHASE_RETURN_REJECTED',
                        fallbackUnitCost: item.unitPrice,
                    });
                }
                await tx.supplier.update({
                    where: { id: current.supplierId },
                    data: { currentBalance: { increment: current.totalAmount } },
                });
                await (0, accounting_1.postJournalEntry)(tx, {
                    journalCode: 'PUR',
                    memo: `عكس مرتجع رفضه المورد ${current.returnNumber}`,
                    referenceType: 'PurchaseReturnRejection',
                    referenceId: current.id,
                    branchId: current.purchaseInvoice.branchId,
                    createdById: req.user?.id,
                    lines: [
                        { accountCode: '1200', debit: current.totalAmount, label: 'إعادة البضاعة للمخزون بعد رفض المورد' },
                        { accountCode: '2000', credit: current.totalAmount, label: 'إعادة المبلغ إلى ذمم المورد', partnerType: 'SUPPLIER', partnerId: current.supplierId },
                    ],
                });
            }
            return tx.purchaseReturn.update({
                where: { id: current.id },
                data: {
                    supplierResolutionStatus: resolutionStatus,
                    supplierCreditNoteNumber: resolutionStatus === 'CONFIRMED'
                        ? (typeof supplierCreditNoteNumber === 'string' ? supplierCreditNoteNumber.trim() || null : null)
                        : null,
                    supplierResolvedAt: new Date(),
                },
                include: { supplier: { select: { id: true, name: true } } },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id, action: 'UPDATE', entity: 'PurchaseReturn', entityId: updated.id,
            details: `تحديث متابعة المورد للمرتجع ${updated.returnNumber}: ${resolutionStatus}`,
            ipAddress: req.ip,
        });
        res.json(updated);
    }
    catch (error) {
        res.status(400).json({ error: error instanceof Error ? error.message : 'تعذر تحديث حالة المورد' });
    }
});
router.post('/invoices', async (req, res) => {
    try {
        const { items: submittedItems, ...data } = req.body;
        const items = [];
        if (Array.isArray(submittedItems)) {
            for (const submittedItem of submittedItems) {
                const itemId = typeof submittedItem?.itemId === 'string' ? submittedItem.itemId : '';
                if (!itemId)
                    continue;
                const quantity = Number(submittedItem.quantity);
                const unitPrice = Number(submittedItem.unitPrice);
                const submittedTotal = submittedItem.total === undefined
                    ? unitPrice * quantity
                    : Number(submittedItem.total);
                const total = submittedItem.total === undefined
                    ? submittedTotal
                    : Math.round((submittedTotal + Number.EPSILON) * 100) / 100;
                const existingItem = items.find((item) => item.itemId === itemId);
                if (existingItem) {
                    existingItem.quantity += quantity;
                    existingItem.total = Math.round((existingItem.total + total + Number.EPSILON) * 100) / 100;
                    existingItem.unitPrice = existingItem.total / existingItem.quantity;
                    existingItem.expiresAt = existingItem.expiresAt || submittedItem.expiresAt || '';
                }
                else {
                    items.push({
                        itemId,
                        quantity,
                        unitPrice: quantity > 0 ? total / quantity : unitPrice,
                        total,
                        expiresAt: submittedItem.expiresAt || '',
                    });
                }
            }
        }
        if (!Array.isArray(submittedItems) || submittedItems.length === 0 || items.length === 0 ||
            typeof data.supplierId !== 'string' ||
            submittedItems.some((item) => typeof item?.itemId !== 'string' ||
                !Number.isInteger(Number(item.quantity)) || Number(item.quantity) <= 0 ||
                !Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) < 0 ||
                (item.total !== undefined && (!Number.isFinite(Number(item.total)) || Number(item.total) < 0)) ||
                !(0, inventoryLots_1.parseLotExpiryDate)(item?.expiresAt).valid))
            return res.status(400).json({ error: 'بيانات فاتورة المشتريات غير صالحة' });
        const subtotal = Math.round((items.reduce((sum, item) => sum + item.total, 0) + Number.EPSILON) * 100) / 100;
        const discount = parseFloat(data.discount) || 0;
        if (!Number.isFinite(discount) || discount < 0 || discount > subtotal) {
            return res.status(400).json({ error: 'قيمة الخصم غير صالحة' });
        }
        const taxableAmount = Math.max(0, subtotal - discount);
        const taxAmount = 0;
        const grandTotal = taxableAmount;
        const paidAmount = parseFloat(data.paidAmount) || 0;
        if (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount > grandTotal) {
            return res.status(400).json({ error: 'المبلغ المدفوع يجب ألا يتجاوز إجمالي الفاتورة' });
        }
        const remainingAmount = Math.max(0, grandTotal - paidAmount);
        const invoice = await (0, documentNumbers_1.withInvoiceTransaction)(prisma_1.prisma, async (tx) => {
            const invoiceNumber = await (0, documentNumbers_1.nextInvoiceNumber)(tx, 'PINV');
            const warehouse = await (0, purchaseInvoiceDefaults_1.ensureDefaultPurchaseWarehouse)(tx, req.user?.branchId);
            const [supplier, branch, existingItems] = await Promise.all([
                tx.supplier.findUnique({
                    where: { id: data.supplierId },
                    select: { id: true },
                }),
                data.branchId
                    ? tx.branch.findUnique({ where: { id: data.branchId }, select: { id: true } })
                    : Promise.resolve(null),
                tx.item.findMany({
                    where: {
                        id: { in: items.map((item) => item.itemId) },
                        active: true,
                    },
                    select: { id: true },
                }),
            ]);
            if (!supplier)
                throw new Error('المورد المحدد لم يعد موجودًا؛ حدّث بيانات الفاتورة وحاول مرة أخرى');
            if (data.branchId && !branch)
                throw new Error('الفرع المحدد لم يعد موجودًا؛ حدّث بيانات الفاتورة وحاول مرة أخرى');
            if (existingItems.length !== items.length) {
                throw new Error('أحد الأصناف المحددة لم يعد موجودًا أو غير نشط؛ حدّث الأصناف وحاول مرة أخرى');
            }
            return tx.purchaseInvoice.create({
                data: {
                    invoiceNumber,
                    supplierInvoiceNumber: data.supplierInvoiceNumber || null,
                    supplierId: data.supplierId,
                    warehouseId: warehouse.id,
                    branchId: data.branchId || null,
                    subtotal,
                    discount,
                    taxAmount,
                    grandTotal,
                    paidAmount,
                    remainingAmount,
                    paymentMethod: data.paymentMethod || 'CREDIT',
                    status: 'DRAFT',
                    notes: data.notes || null,
                    createdById: req.user?.id,
                    items: {
                        create: items.map((it) => {
                            return {
                                itemId: it.itemId,
                                quantity: parseInt(it.quantity),
                                unitPrice: parseFloat(it.unitPrice),
                                expiresAt: (0, inventoryLots_1.parseLotExpiryDate)(it.expiresAt).expiresAt,
                                taxRate: 0,
                                taxAmount: 0,
                                total: it.total,
                            };
                        }),
                    },
                },
                include: { supplier: true, warehouse: true, items: { include: { item: true } } },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'PurchaseInvoice',
            entityId: invoice.id,
            details: `إنشاء مسودة فاتورة مشتريات ${invoice.invoiceNumber}`,
            ipAddress: req.ip,
        });
        res.status(201).json(invoice);
    }
    catch (err) {
        console.error('Purchase invoice error:', err);
        const errorMessage = err?.code === 'P2003'
            ? 'بيانات فاتورة المشتريات تحتوي على مرجع غير موجود؛ حدّث المورد والأصناف وحاول مرة أخرى'
            : err.message;
        res.status(400).json({ error: errorMessage });
    }
});
router.post('/invoices/:id/approve', async (req, res) => {
    if (req.user?.role !== 'admin') {
        return res.status(403).json({ error: 'اعتماد فواتير المشتريات متاح للمدير فقط' });
    }
    try {
        const invoice = await prisma_1.prisma.$transaction(async (tx) => {
            const draft = await tx.purchaseInvoice.findFirst({
                where: { id: req.params.id, ...(0, branchScope_1.branchWhere)(req) },
                include: { items: true },
            });
            if (!draft)
                throw new Error('فاتورة المشتريات غير موجودة');
            if (draft.status !== 'DRAFT')
                throw new Error('الفاتورة ليست مسودة بانتظار الاعتماد');
            if (draft.paidAmount < 0 || draft.paidAmount > draft.grandTotal)
                throw new Error('المبلغ المدفوع المسجل غير صالح');
            const remainingAmount = Math.max(0, draft.grandTotal - draft.paidAmount);
            for (const item of draft.items) {
                const currentBalance = await tx.stockBalance.findUnique({
                    where: { itemId_warehouseId: { itemId: item.itemId, warehouseId: draft.warehouseId } },
                });
                const previousQty = currentBalance?.quantity || 0;
                if (currentBalance) {
                    await tx.stockBalance.update({
                        where: { id: currentBalance.id },
                        data: { quantity: previousQty + item.quantity },
                    });
                }
                else {
                    await tx.stockBalance.create({
                        data: { itemId: item.itemId, warehouseId: draft.warehouseId, quantity: item.quantity },
                    });
                }
                const purchaseTransaction = await tx.stockTransaction.create({
                    data: {
                        itemId: item.itemId,
                        warehouseId: draft.warehouseId,
                        type: 'PURCHASE',
                        quantity: item.quantity,
                        unitCost: item.unitPrice,
                        totalCost: item.quantity * item.unitPrice,
                        referenceType: 'PurchaseInvoice',
                        referenceId: draft.id,
                        notes: `شراء بموجب فاتورة مشتريات ${draft.invoiceNumber}`,
                    },
                });
                await (0, inventoryLots_1.receiveInventoryLot)(tx, {
                    itemId: item.itemId,
                    warehouseId: draft.warehouseId,
                    stockTransactionId: purchaseTransaction.id,
                    quantity: item.quantity,
                    unitCost: item.unitPrice,
                    expiresAt: item.expiresAt,
                });
                const stockItem = await tx.item.findUnique({ where: { id: item.itemId } });
                if (!stockItem)
                    throw new Error(`الصنف ${item.itemId} لم يعد موجوداً`);
                const newAverage = previousQty + item.quantity > 0
                    ? ((previousQty * stockItem.avgCost) + (item.quantity * item.unitPrice)) / (previousQty + item.quantity)
                    : item.unitPrice;
                await tx.item.update({
                    where: { id: item.itemId },
                    data: { purchasePrice: item.unitPrice, avgCost: Math.round(newAverage * 100) / 100 },
                });
                await (0, customerShortageRequests_1.markCustomerShortageRequestsReady)(tx, {
                    itemId: item.itemId,
                    itemName: stockItem.nameAr,
                    partNumber: stockItem.partNumber,
                    warehouseId: draft.warehouseId,
                    branchId: draft.branchId || req.user?.branchId || null,
                    purchaseInvoiceId: draft.id,
                });
            }
            if (remainingAmount > 0) {
                await tx.supplier.update({
                    where: { id: draft.supplierId },
                    data: { currentBalance: { increment: remainingAmount } },
                });
            }
            const paymentMethod = draft.paymentMethod || 'CREDIT';
            await (0, accounting_1.postJournalEntry)(tx, {
                journalCode: 'PUR',
                memo: `فاتورة مشتريات ${draft.invoiceNumber}`,
                referenceType: 'PurchaseInvoice',
                referenceId: draft.id,
                branchId: draft.branchId,
                lines: [
                    ...(draft.grandTotal > 0 ? [{ accountCode: '1200', debit: draft.grandTotal, label: 'إضافة مشتريات إلى المخزون' }] : []),
                    ...(remainingAmount > 0 ? [{
                            accountCode: '2000',
                            credit: remainingAmount,
                            label: 'ذمم المورد',
                            partnerType: 'SUPPLIER',
                            partnerId: draft.supplierId,
                        }] : []),
                    ...(draft.paidAmount > 0 ? [{
                            accountCode: paymentMethod === 'CASH' ? '1000' : paymentMethod === 'CARD' ? '1010' : paymentMethod === 'BANK' ? '1020' : '2990',
                            credit: draft.paidAmount,
                            label: `سداد مشتريات - ${paymentMethod}`,
                        }] : []),
                ],
            });
            return tx.purchaseInvoice.update({
                where: { id: draft.id },
                data: {
                    remainingAmount,
                    status: remainingAmount === 0 ? 'PAID' : draft.paidAmount > 0 ? 'PARTIALLY_PAID' : 'POSTED',
                    approvedById: req.user?.id,
                    approvedAt: new Date(),
                },
                include: { supplier: true, warehouse: true, items: { include: { item: true } } },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'APPROVE',
            entity: 'PurchaseInvoice',
            entityId: invoice.id,
            details: `اعتماد فاتورة مشتريات ${invoice.invoiceNumber} بمبلغ ${invoice.grandTotal} ج.م`,
            ipAddress: req.ip,
        });
        let whatsappNotification = {
            sent: false, queued: false, reason: 'automatic_delivery_disabled',
        };
        try {
            const delivery = await (0, whatsappDocuments_1.enqueueWhatsappDocument)('purchaseInvoice', invoice.id, req.user?.id);
            whatsappNotification = { sent: false, queued: Boolean(delivery), reason: delivery ? undefined : 'automatic_delivery_disabled' };
        }
        catch (error) {
            console.error(`Purchase invoice enqueue failed for ${invoice.invoiceNumber}:`, error);
            whatsappNotification = { sent: false, queued: false, error: error instanceof Error ? error.message : 'تعذر وضع الفاتورة في قائمة الإرسال' };
        }
        res.json({ ...invoice, whatsappNotification });
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر اعتماد فاتورة المشتريات';
        res.status(message === 'فاتورة المشتريات غير موجودة' ? 404 : 400).json({ error: message });
    }
});
router.post('/invoices/:id/reject', async (req, res) => {
    if (req.user?.role !== 'admin') {
        return res.status(403).json({ error: 'اعتماد أو رفض فواتير المشتريات متاح للمدير فقط' });
    }
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (!reason || reason.length > 500) {
        return res.status(400).json({ error: 'سبب رفض الفاتورة مطلوب وبحد أقصى 500 حرف' });
    }
    try {
        const invoice = await prisma_1.prisma.purchaseInvoice.findFirst({
            where: { id: req.params.id, ...(0, branchScope_1.branchWhere)(req) },
        });
        if (!invoice)
            return res.status(404).json({ error: 'فاتورة المشتريات غير موجودة' });
        if (invoice.status !== 'DRAFT')
            return res.status(400).json({ error: 'لا يمكن رفض إلا فاتورة بانتظار الاعتماد' });
        const rejected = await prisma_1.prisma.purchaseInvoice.update({
            where: { id: invoice.id },
            data: {
                status: 'CANCELLED',
                notes: [invoice.notes, `رفض: ${reason}`].filter(Boolean).join('\n').slice(0, 2000),
            },
            include: { supplier: true, warehouse: true, items: { include: { item: true } } },
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'REJECT',
            entity: 'PurchaseInvoice',
            entityId: invoice.id,
            details: `رفض فاتورة مشتريات ${invoice.invoiceNumber}: ${reason}`,
            ipAddress: req.ip,
        });
        res.json(rejected);
    }
    catch (error) {
        console.error('Failed to reject purchase invoice:', error);
        res.status(500).json({ error: 'تعذر رفض فاتورة المشتريات' });
    }
});
// --- Supplier Statement of Account ---
router.get('/suppliers/statement', async (_req, res) => {
    try {
        const suppliers = await prisma_1.prisma.supplier.findMany({
            orderBy: { name: 'asc' },
            include: {
                purchaseInvoices: { orderBy: { date: 'asc' } },
                purchaseReturns: { orderBy: { date: 'asc' } },
                cashTransactions: { where: { type: 'PAYMENT' }, orderBy: { date: 'asc' }, include: { cashbox: true } },
                clearings: { orderBy: { createdAt: 'asc' }, include: { customer: { select: { name: true } } } },
            },
        });
        res.json({
            suppliers: suppliers.map((supplier) => {
                const { purchaseInvoices, purchaseReturns, cashTransactions, clearings, ...supplierDetails } = supplier;
                return {
                    ...supplierDetails,
                    statement: [
                        ...purchaseInvoices.map((invoice) => ({
                            id: invoice.id,
                            date: invoice.date,
                            number: invoice.invoiceNumber,
                            type: 'فاتورة مشتريات',
                            debit: invoice.remainingAmount,
                            credit: 0,
                            notes: invoice.notes,
                        })),
                        ...purchaseReturns.map((purchaseReturn) => ({
                            id: purchaseReturn.id,
                            date: purchaseReturn.date,
                            number: purchaseReturn.returnNumber,
                            type: 'مرتجع مشتريات',
                            debit: 0,
                            credit: purchaseReturn.totalAmount,
                            notes: purchaseReturn.reason,
                        })),
                        ...cashTransactions.map((transaction) => ({
                            id: transaction.id,
                            date: transaction.date,
                            number: transaction.referenceId || transaction.id,
                            type: 'سند صرف',
                            debit: 0,
                            credit: transaction.amount,
                            notes: transaction.description,
                        })),
                        ...clearings.map((clearing) => ({
                            id: clearing.id,
                            date: clearing.createdAt,
                            number: clearing.referenceNumber,
                            type: 'مقاصة عميل/مورد',
                            debit: 0,
                            credit: clearing.amount,
                            notes: `${clearing.customer.name}${clearing.notes ? ` - ${clearing.notes}` : ''}`,
                        })),
                    ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()),
                };
            }),
        });
    }
    catch (err) {
        console.error('Failed to load supplier statements:', err);
        res.status(500).json({ error: 'تعذر تحميل كشوف حساب الموردين' });
    }
});
router.get('/suppliers/:id/statement', async (req, res) => {
    try {
        const supplier = await prisma_1.prisma.supplier.findUnique({
            where: { id: req.params.id },
            include: {
                purchaseInvoices: {
                    orderBy: { date: 'desc' },
                    include: { items: { include: { item: true } } },
                },
                purchaseReturns: { orderBy: { date: 'desc' } },
                cashTransactions: { where: { type: 'PAYMENT' }, orderBy: { date: 'desc' } },
                clearings: { orderBy: { createdAt: 'desc' }, include: { customer: { select: { name: true } } } },
            },
        });
        if (!supplier)
            return res.status(404).json({ error: 'المورد غير موجود' });
        const { purchaseInvoices, purchaseReturns, cashTransactions, clearings, ...supplierDetails } = supplier;
        const transactions = [
            ...purchaseInvoices.map((invoice) => ({
                id: invoice.id,
                date: invoice.date,
                number: invoice.invoiceNumber,
                type: 'فاتورة مشتريات',
                debit: invoice.remainingAmount,
                credit: 0,
                notes: invoice.notes,
            })),
            ...purchaseReturns.map((purchaseReturn) => ({
                id: purchaseReturn.id,
                date: purchaseReturn.date,
                number: purchaseReturn.returnNumber,
                type: 'مرتجع مشتريات',
                debit: 0,
                credit: purchaseReturn.totalAmount,
                notes: purchaseReturn.reason,
            })),
            ...cashTransactions.map((transaction) => ({
                id: transaction.id,
                date: transaction.date,
                number: transaction.referenceId || transaction.id,
                type: 'سند صرف',
                debit: 0,
                credit: transaction.amount,
                notes: transaction.description,
            })),
            ...clearings.map((clearing) => ({
                id: clearing.id,
                date: clearing.createdAt,
                number: clearing.referenceNumber,
                type: 'مقاصة عميل/مورد',
                debit: 0,
                credit: clearing.amount,
                notes: `${clearing.customer.name}${clearing.notes ? ` - ${clearing.notes}` : ''}`,
            })),
        ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        res.json({
            supplier: { ...supplierDetails, statement: transactions },
            purchaseInvoices,
            invoicesCount: purchaseInvoices.length,
            totalPurchases: purchaseInvoices.reduce((sum, i) => sum + i.grandTotal, 0),
            totalPaid: purchaseInvoices.reduce((sum, i) => sum + i.paidAmount, 0)
                + cashTransactions.reduce((sum, transaction) => sum + transaction.amount, 0),
            totalRemaining: supplier.currentBalance,
            transactions,
        });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
exports.default = router;
