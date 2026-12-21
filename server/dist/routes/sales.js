"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_crypto_1 = require("node:crypto");
const express_1 = require("express");
const prisma_1 = require("../lib/prisma");
const audit_1 = require("../middleware/audit");
const whatsappDocuments_1 = require("../services/whatsappDocuments");
const documentNumbers_1 = require("../services/documentNumbers");
const accounting_1 = require("../services/accounting");
const branchScope_1 = require("../services/branchScope");
const salesReturns_1 = require("../services/salesReturns");
const salesReturnWarehouses_1 = require("../services/salesReturnWarehouses");
const posLineValidation_1 = require("../services/posLineValidation");
const trialIssues_1 = require("../services/trialIssues");
const posQuickPurchaseAccess_1 = require("../services/posQuickPurchaseAccess");
const customerShortageRequests_1 = require("../services/customerShortageRequests");
const supplierPriceComparison_1 = require("../services/supplierPriceComparison");
const posPaymentAllocation_1 = require("../services/posPaymentAllocation");
const costDataAccess_1 = require("../services/costDataAccess");
const inventoryLots_1 = require("../services/inventoryLots");
const customerCreditLimit_1 = require("../services/customerCreditLimit");
const partKits_1 = require("../services/partKits");
const itemNames_1 = require("../services/itemNames");
const notifications_1 = require("../services/notifications");
const router = (0, express_1.Router)();
const presentSalesInvoice = (invoice, req) => (0, costDataAccess_1.canViewCostData)(req) ? invoice : (0, costDataAccess_1.hideSalesInvoiceCostFields)(invoice);
class PosQuickPurchaseError extends Error {
}
class CustomerShortageRequestError extends Error {
    statusCode;
    constructor(message, statusCode = 400) {
        super(message);
        this.statusCode = statusCode;
    }
}
router.get('/receivables/aging', async (req, res) => {
    try {
        const invoices = await prisma_1.prisma.salesInvoice.findMany({
            where: {
                ...(0, branchScope_1.branchWhere)(req),
                invoiceType: { not: 'QUOTATION' },
                remainingAmount: { gt: 0 },
                status: { in: ['POSTED', 'PARTIALLY_PAID'] },
                customerId: { not: null },
            },
            include: { customer: { select: { id: true, name: true, phone: true } } },
            orderBy: { date: 'asc' },
        });
        const today = Date.now();
        const customerTotals = new Map();
        for (const invoice of invoices) {
            if (!invoice.customer)
                continue;
            const ageDays = Math.max(0, Math.floor((today - invoice.date.getTime()) / 86_400_000));
            const total = customerTotals.get(invoice.customer.id) || {
                customer: invoice.customer,
                current: 0,
                days31To60: 0,
                days61To90: 0,
                over90Days: 0,
                total: 0,
                invoices: [],
            };
            const balance = invoice.remainingAmount;
            if (ageDays <= 30)
                total.current += balance;
            else if (ageDays <= 60)
                total.days31To60 += balance;
            else if (ageDays <= 90)
                total.days61To90 += balance;
            else
                total.over90Days += balance;
            total.total += balance;
            total.invoices.push({
                id: invoice.id,
                invoiceNumber: invoice.invoiceNumber,
                date: invoice.date,
                ageDays,
                remainingAmount: balance,
            });
            customerTotals.set(invoice.customer.id, total);
        }
        res.json([...customerTotals.values()].sort((a, b) => b.total - a.total));
    }
    catch (error) {
        console.error('Failed to build receivables aging report:', error);
        res.status(500).json({ error: 'تعذر تحميل تقرير أعمار مديونية العملاء' });
    }
});
router.get('/technicians', async (req, res) => {
    try {
        const technicians = await prisma_1.prisma.customer.findMany({
            where: { isTechnician: true, active: true },
            select: { id: true, name: true, phone: true, loyaltyPoints: true },
            orderBy: { name: 'asc' },
        });
        res.json({ data: technicians });
    }
    catch (error) {
        console.error('Failed to load technicians:', error);
        res.status(500).json({ error: 'تعذر تحميل الفنيين' });
    }
});
router.post('/technicians/:id/loyalty', async (req, res) => {
    const points = Number(req.body?.points);
    if (!Number.isFinite(points) || points === 0) {
        return res.status(400).json({ error: 'قيمة نقاط الولاء غير صالحة' });
    }
    try {
        const technician = await prisma_1.prisma.customer.findFirst({
            where: { id: req.params.id, isTechnician: true, active: true },
            select: { id: true, loyaltyPoints: true },
        });
        if (!technician)
            return res.status(404).json({ error: 'الفني غير موجود' });
        if (technician.loyaltyPoints + points < 0) {
            return res.status(400).json({ error: 'رصيد نقاط الولاء غير كافٍ' });
        }
        await prisma_1.prisma.$transaction(async (tx) => {
            await tx.customer.update({
                where: { id: technician.id },
                data: { loyaltyPoints: { increment: points } },
            });
            await tx.loyaltyPointsLog.create({
                data: {
                    technicianId: technician.id,
                    points,
                    notes: typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) || null : null,
                },
            });
        });
        res.json({ success: true });
    }
    catch (error) {
        console.error('Failed to adjust technician loyalty points:', error);
        res.status(500).json({ error: 'تعذر تحديث نقاط الولاء' });
    }
});
router.get('/invoices/:id/delivery-notes', async (req, res) => {
    try {
        const invoice = await prisma_1.prisma.salesInvoice.findFirst({
            where: { id: req.params.id, ...(0, branchScope_1.branchWhere)(req) },
            include: { deliveryNotes: { orderBy: { deliveryDate: 'desc' } } },
        });
        if (!invoice)
            return res.status(404).json({ error: 'الفاتورة غير موجودة' });
        res.json({ data: invoice.deliveryNotes });
    }
    catch (error) {
        console.error('Failed to load delivery notes:', error);
        res.status(500).json({ error: 'تعذر تحميل إذونات التسليم' });
    }
});
router.post('/invoices/:id/delivery-notes', async (req, res) => {
    try {
        const invoice = await prisma_1.prisma.salesInvoice.findFirst({
            where: { id: req.params.id, ...(0, branchScope_1.branchWhere)(req) },
            select: { id: true },
        });
        if (!invoice)
            return res.status(404).json({ error: 'الفاتورة غير موجودة' });
        const deliveryDate = typeof req.body?.deliveryDate === 'string' && req.body.deliveryDate
            ? new Date(req.body.deliveryDate)
            : new Date();
        if (Number.isNaN(deliveryDate.getTime())) {
            return res.status(400).json({ error: 'تاريخ التسليم غير صالح' });
        }
        const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 1000) || null : null;
        const deliveryNote = await prisma_1.prisma.deliveryNote.create({
            data: { invoiceId: invoice.id, deliveryDate, notes },
        });
        res.status(201).json({ data: deliveryNote });
    }
    catch (error) {
        console.error('Failed to create delivery note:', error);
        res.status(500).json({ error: 'تعذر إنشاء إذن التسليم' });
    }
});
router.post('/invoices/:id/payments', async (req, res) => {
    const requestedAmount = Number(req.body?.amount);
    const amount = Number.isFinite(requestedAmount) ? Math.round(requestedAmount * 100) / 100 : Number.NaN;
    const paymentMethod = req.body?.paymentMethod;
    const cashboxId = typeof req.body?.cashboxId === 'string' ? req.body.cashboxId : null;
    const bankId = typeof req.body?.bankId === 'string' ? req.body.bankId : null;
    if (!Number.isFinite(amount) || amount <= 0 || !['CASH', 'CARD', 'BANK'].includes(paymentMethod)) {
        return res.status(400).json({ error: 'قيمة التحصيل وطريقة الدفع غير صالحتين' });
    }
    if (paymentMethod === 'CASH' && !cashboxId) {
        return res.status(400).json({ error: 'اختر الخزينة لاستلام المبلغ النقدي' });
    }
    if (paymentMethod === 'BANK' && !bankId) {
        return res.status(400).json({ error: 'اختر الحساب البنكي لاستلام التحويل' });
    }
    try {
        const payment = await prisma_1.prisma.$transaction(async (tx) => {
            const invoice = await tx.salesInvoice.findFirst({
                where: { id: req.params.id, ...(0, branchScope_1.branchWhere)(req) },
            });
            if (!invoice || !invoice.customerId)
                throw new Error('فاتورة العميل غير موجودة');
            if (!['POSTED', 'PARTIALLY_PAID'].includes(invoice.status) || invoice.remainingAmount <= 0) {
                throw new Error('لا توجد مديونية مفتوحة على هذه الفاتورة');
            }
            if (amount > invoice.remainingAmount)
                throw new Error('قيمة التحصيل تتجاوز المتبقي على الفاتورة');
            if (paymentMethod === 'CASH') {
                const cashbox = await tx.cashbox.findUnique({ where: { id: cashboxId } });
                if (!cashbox?.active)
                    throw new Error('الخزينة غير موجودة أو غير نشطة');
                if (req.user?.role !== 'admin' &&
                    cashbox.branchId &&
                    cashbox.branchId !== req.user?.branchId)
                    throw new Error('لا تملك صلاحية التحصيل على خزينة فرع آخر');
            }
            const bankAccount = paymentMethod === 'BANK'
                ? await tx.bank.findFirst({ where: { id: bankId, active: true }, select: { id: true } })
                : null;
            if (paymentMethod === 'BANK' && !bankAccount)
                throw new Error('الحساب البنكي غير موجود أو غير نشط');
            const remainingAmount = Math.round(Math.max(0, invoice.remainingAmount - amount) * 100) / 100;
            const nextStatus = remainingAmount === 0 ? 'PAID' : 'PARTIALLY_PAID';
            let cashTransactionId = null;
            let bankTransactionId = null;
            if (paymentMethod === 'CASH') {
                const cashTransaction = await tx.cashTransaction.create({
                    data: {
                        cashboxId: cashboxId,
                        type: 'RECEIPT',
                        amount,
                        referenceType: 'CUSTOMER_PAYMENT',
                        referenceId: invoice.id,
                        partyType: 'CUSTOMER',
                        customerId: invoice.customerId,
                        description: `تحصيل فاتورة ${invoice.invoiceNumber}`,
                        createdById: req.user?.id,
                    },
                });
                await tx.cashbox.update({
                    where: { id: cashboxId },
                    data: { balance: { increment: amount } },
                });
                cashTransactionId = cashTransaction.id;
            }
            if (paymentMethod === 'BANK' && bankAccount) {
                await tx.bank.update({
                    where: { id: bankAccount.id },
                    data: { currentBalance: { increment: amount } },
                });
                const bankTransaction = await tx.bankTransaction.create({
                    data: {
                        bankId: bankAccount.id,
                        type: 'DEPOSIT',
                        amount,
                        referenceNumber: invoice.invoiceNumber,
                        description: `تحصيل تحويل لفاتورة ${invoice.invoiceNumber}`,
                        createdById: req.user?.id,
                    },
                });
                bankTransactionId = bankTransaction.id;
            }
            const createdPayment = await tx.invoicePayment.create({
                data: {
                    invoiceId: invoice.id,
                    amount,
                    paymentMethod,
                    cashboxId: paymentMethod === 'CASH' ? cashboxId : null,
                    cashTransactionId,
                    bankTransactionId,
                    notes: typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 500) : null,
                },
            });
            await tx.salesInvoice.update({
                where: { id: invoice.id },
                data: {
                    paidAmount: { increment: amount },
                    remainingAmount,
                    status: nextStatus,
                },
            });
            await tx.customer.update({
                where: { id: invoice.customerId },
                data: { currentBalance: { decrement: amount } },
            });
            const debitAccount = paymentMethod === 'CASH' ? '1000' : paymentMethod === 'CARD' ? '1010' : '1020';
            await (0, accounting_1.postJournalEntry)(tx, {
                journalCode: 'CSH',
                memo: `تحصيل فاتورة ${invoice.invoiceNumber}`,
                referenceType: 'InvoicePayment',
                referenceId: createdPayment.id,
                branchId: invoice.branchId,
                lines: [
                    { accountCode: debitAccount, debit: amount, label: `تحصيل ${paymentMethod}` },
                    {
                        accountCode: '1100',
                        credit: amount,
                        label: `تحصيل مديونية ${invoice.invoiceNumber}`,
                        partnerType: 'CUSTOMER',
                        partnerId: invoice.customerId,
                    },
                ],
            });
            return { ...createdPayment, invoiceNumber: invoice.invoiceNumber, remainingAmount };
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'RECEIPT',
            entity: 'InvoicePayment',
            entityId: payment.id,
            details: `تحصيل ${amount} ج.م من فاتورة ${payment.invoiceNumber}`,
            ipAddress: req.ip,
        });
        res.status(201).json(payment);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر تسجيل التحصيل';
        res.status(message === 'فاتورة العميل غير موجودة' ? 404 : 400).json({ error: message });
    }
});
// --- List Sales Invoices ---
router.get('/invoices', async (req, res) => {
    try {
        const { type, customerId } = req.query;
        const whereClause = (0, branchScope_1.branchWhere)(req);
        if (type)
            whereClause.invoiceType = String(type);
        if (customerId)
            whereClause.customerId = String(customerId);
        const invoices = await prisma_1.prisma.salesInvoice.findMany({
            where: whereClause,
            include: {
                customer: true,
                vehicle: true,
                warehouse: true,
                convertedInvoice: { select: { id: true, invoiceNumber: true } },
                repairOrder: true,
                items: { include: { item: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json(invoices.map((invoice) => presentSalesInvoice(invoice, req)));
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// --- Single Invoice ---
router.get('/invoices/:id', async (req, res) => {
    try {
        const invoice = await prisma_1.prisma.salesInvoice.findFirst({
            where: { id: req.params.id, ...(0, branchScope_1.branchWhere)(req) },
            include: {
                customer: true,
                vehicle: true,
                warehouse: true,
                convertedInvoice: { select: { id: true, invoiceNumber: true } },
                repairOrder: {
                    include: {
                        technician: true,
                        serviceAdvisor: true,
                    },
                },
                items: { include: { item: true } },
            },
        });
        if (!invoice)
            return res.status(404).json({ error: 'الفاتورة غير موجودة' });
        res.json(presentSalesInvoice(invoice, req));
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.get('/pos/held', async (req, res) => {
    try {
        const heldInvoices = await prisma_1.prisma.posHeldInvoice.findMany({
            where: (0, branchScope_1.branchWhere)(req),
            orderBy: { updatedAt: 'desc' },
        });
        res.json(heldInvoices.map((invoice) => ({
            id: invoice.id,
            createdAt: invoice.createdAt,
            updatedAt: invoice.updatedAt,
            ...JSON.parse(invoice.payload),
        })));
    }
    catch (error) {
        console.error('Failed to load held POS invoices:', error);
        res.status(500).json({ error: 'تعذر تحميل الفواتير المعلقة' });
    }
});
router.post('/pos/held', async (req, res) => {
    const { customerId = null, customerName = null, vehicleId = null, items, discount = 0 } = req.body || {};
    const normalizedCustomerName = typeof customerName === 'string' ? customerName.trim() : '';
    if (!(0, posLineValidation_1.isValidPosLines)(items)
        || !Number.isFinite(Number(discount)) || Number(discount) < 0
        || (customerId !== null && typeof customerId !== 'string')
        || (customerName !== null && typeof customerName !== 'string')
        || normalizedCustomerName.length > 150
        || (vehicleId !== null && typeof vehicleId !== 'string')) {
        return res.status(400).json({ error: 'بيانات الفاتورة المعلقة غير مكتملة أو غير صالحة' });
    }
    try {
        const heldInvoice = await prisma_1.prisma.posHeldInvoice.create({
            data: {
                branchId: req.user?.branchId || null,
                createdById: req.user?.id || null,
                payload: JSON.stringify({
                    customerId,
                    customerName: customerId ? null : normalizedCustomerName || null,
                    vehicleId,
                    discount: Number(discount),
                    items: items.map((item) => ({
                        itemId: item.itemId,
                        ...(item.kitId ? {
                            kitId: item.kitId,
                            kitGroupId: item.kitGroupId,
                            kitQuantity: Number(item.kitQuantity),
                        } : {}),
                        ...(item.itemId === null ? {
                            description: String(item.description).trim(),
                            itemType: 'LABOR',
                        } : {}),
                        quantity: Number(item.quantity),
                        unitPrice: Number(item.unitPrice),
                    })),
                }),
            },
        });
        res.status(201).json({
            id: heldInvoice.id,
            createdAt: heldInvoice.createdAt,
            updatedAt: heldInvoice.updatedAt,
            customerId,
            customerName: customerId ? null : normalizedCustomerName || null,
            vehicleId,
            discount: Number(discount),
            items: items.map((item) => ({
                itemId: item.itemId,
                ...(item.kitId ? {
                    kitId: item.kitId,
                    kitGroupId: item.kitGroupId,
                    kitQuantity: Number(item.kitQuantity),
                } : {}),
                ...(item.itemId === null ? { description: String(item.description).trim(), itemType: 'LABOR' } : {}),
                quantity: Number(item.quantity),
                unitPrice: Number(item.unitPrice),
            })),
        });
    }
    catch (error) {
        console.error('Failed to hold POS invoice:', error);
        res.status(500).json({ error: 'تعذر تعليق الفاتورة' });
    }
});
router.delete('/pos/held/:id', async (req, res) => {
    try {
        const result = await prisma_1.prisma.posHeldInvoice.deleteMany({
            where: { id: req.params.id, ...(0, branchScope_1.branchWhere)(req) },
        });
        if (result.count === 0)
            return res.status(404).json({ error: 'الفاتورة المعلقة غير موجودة' });
        res.json({ success: true });
    }
    catch (error) {
        console.error('Failed to remove held POS invoice:', error);
        res.status(500).json({ error: 'تعذر حذف الفاتورة المعلقة' });
    }
});
const nextTrialIssueNumber = async (tx) => {
    const year = new Date().getFullYear();
    const key = `TRIAL-${year}`;
    const prefix = `TR-${year}-`;
    await tx.$executeRaw `
    INSERT INTO "NumberSequence" ("key", "lastValue")
    VALUES (
      ${key},
      COALESCE((
        SELECT MAX(CAST(substr("issueNumber", ${prefix.length + 1}) AS INTEGER))
        FROM "TrialIssue"
        WHERE "issueNumber" LIKE ${`${prefix}%`}
      ), 0) + 1
    )
    ON CONFLICT("key") DO UPDATE SET "lastValue" = "NumberSequence"."lastValue" + 1
  `;
    const sequence = await tx.numberSequence.findUniqueOrThrow({ where: { key } });
    return `${prefix}${String(sequence.lastValue).padStart(4, '0')}`;
};
router.get('/pos/trial-issues', async (req, res) => {
    try {
        const issues = await prisma_1.prisma.trialIssue.findMany({
            where: { status: { in: ['OPEN', 'READY_FOR_INVOICE'] }, ...(0, branchScope_1.branchWhere)(req) },
            include: {
                warehouse: { select: { id: true, name: true } },
                items: {
                    include: {
                        item: { select: { id: true, sku: true, barcode: true, nameAr: true } },
                    },
                },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json(issues);
    }
    catch (error) {
        console.error('Failed to load mechanic trial issues:', error);
        res.status(500).json({ error: 'تعذر تحميل أذون التجربة' });
    }
});
router.post('/pos/trial-issues', async (req, res) => {
    const mechanicName = typeof req.body?.mechanicName === 'string' ? req.body.mechanicName.trim() : '';
    const customerId = req.body?.customerId === null || req.body?.customerId === undefined
        ? null
        : typeof req.body.customerId === 'string' ? req.body.customerId : '';
    const vehicleId = req.body?.vehicleId === null || req.body?.vehicleId === undefined
        ? null
        : typeof req.body.vehicleId === 'string' ? req.body.vehicleId : '';
    const requestedWarehouseId = typeof req.body?.warehouseId === 'string' ? req.body.warehouseId : '';
    const lines = (0, trialIssues_1.parseTrialIssueLines)(req.body?.items);
    if (!mechanicName
        || mechanicName.length > 120
        || customerId === ''
        || vehicleId === ''
        || (req.body?.notes !== undefined && typeof req.body.notes !== 'string')
        || (typeof req.body?.notes === 'string' && req.body.notes.length > 500)
        || !lines) {
        return res.status(400).json({ error: 'بيانات إذن التجربة غير مكتملة أو غير صالحة' });
    }
    try {
        const requestedWarehouse = requestedWarehouseId
            ? await prisma_1.prisma.warehouse.findFirst({ where: { id: requestedWarehouseId, active: true } })
            : await prisma_1.prisma.warehouse.findFirst({ where: { code: 'WH-MAIN', active: true } });
        if (!requestedWarehouse)
            return res.status(400).json({ error: 'المخزن غير موجود أو غير نشط' });
        const userWarehouse = req.user?.id
            ? await prisma_1.prisma.user.findUnique({ where: { id: req.user.id }, select: { allowedWarehouseId: true } })
            : null;
        if (req.authenticatedRole !== 'admin'
            && requestedWarehouse.branchId
            && requestedWarehouse.branchId !== req.user?.branchId) {
            return res.status(403).json({ error: 'لا تملك صلاحية استخدام مخزن فرع آخر' });
        }
        if (userWarehouse?.allowedWarehouseId && userWarehouse.allowedWarehouseId !== requestedWarehouse.id) {
            return res.status(403).json({ error: 'لا تملك صلاحية استخدام هذا المخزن' });
        }
        const issue = await prisma_1.prisma.$transaction(async (tx) => {
            if (customerId && !await tx.customer.findUnique({ where: { id: customerId }, select: { id: true } })) {
                throw new Error('العميل المحدد غير موجود');
            }
            if (vehicleId) {
                const vehicle = await tx.vehicle.findUnique({ where: { id: vehicleId }, select: { id: true, customerId: true } });
                if (!vehicle || (customerId && vehicle.customerId !== customerId)) {
                    throw new Error('السيارة غير موجودة أو لا تتبع العميل المحدد');
                }
            }
            const issueNumber = await nextTrialIssueNumber(tx);
            for (const line of lines) {
                const item = await tx.item.findFirst({
                    where: { id: line.itemId, active: true },
                    select: { id: true, nameAr: true },
                });
                if (!item)
                    throw new Error('أحد الأصناف غير موجود أو غير نشط');
                const reserved = await tx.$executeRaw `
          UPDATE "StockBalance"
          SET "reservedQty" = "reservedQty" + ${line.quantity}, "updatedAt" = CURRENT_TIMESTAMP
          WHERE "itemId" = ${line.itemId}
            AND "warehouseId" = ${requestedWarehouse.id}
            AND "quantity" - "reservedQty" >= ${line.quantity}
        `;
                if (reserved !== 1)
                    throw new Error(`الكمية المتاحة من (${item.nameAr}) لا تكفي لإذن التجربة`);
            }
            return tx.trialIssue.create({
                data: {
                    issueNumber,
                    mechanicName,
                    customerId,
                    vehicleId,
                    warehouseId: requestedWarehouse.id,
                    branchId: req.user?.branchId || requestedWarehouse.branchId || null,
                    notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() || null : null,
                    createdById: req.user?.id,
                    items: { create: lines },
                },
                include: {
                    warehouse: { select: { id: true, name: true } },
                    items: { include: { item: { select: { id: true, sku: true, barcode: true, nameAr: true } } } },
                },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'TrialIssue',
            entityId: issue.id,
            details: `إصدار إذن تجربة ${issue.issueNumber} للميكانيكي ${mechanicName}`,
            ipAddress: req.ip,
        });
        return res.status(201).json(issue);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : '';
        const clientErrors = [
            'العميل المحدد غير موجود',
            'السيارة غير موجودة أو لا تتبع العميل المحدد',
            'أحد الأصناف غير موجود أو غير نشط',
        ];
        if (clientErrors.includes(message) || message.startsWith('الكمية المتاحة')) {
            return res.status(400).json({ error: message });
        }
        console.error('Failed to create mechanic trial issue:', error);
        return res.status(500).json({ error: 'تعذر إصدار إذن التجربة' });
    }
});
router.post('/pos/trial-issues/:id/returns', async (req, res) => {
    const barcode = typeof req.body?.barcode === 'string' ? req.body.barcode.trim() : '';
    if (!barcode || barcode.length > 100) {
        return res.status(400).json({ error: 'امسح باركود القطعة المرتجعة' });
    }
    try {
        const returnedLine = await prisma_1.prisma.$transaction(async (tx) => {
            const issue = await tx.trialIssue.findFirst({
                where: { id: req.params.id, status: 'OPEN', ...(0, branchScope_1.branchWhere)(req) },
                select: { id: true },
            });
            if (!issue)
                throw new Error('إذن التجربة غير موجود أو مغلق');
            const line = await tx.trialIssueItem.findFirst({
                where: {
                    trialIssueId: issue.id,
                    item: { OR: [{ barcode }, { sku: barcode }, { sku: barcode.toLocaleUpperCase() }] },
                },
                include: { item: { select: { id: true, sku: true, barcode: true, nameAr: true } } },
            });
            if (!line)
                throw new Error('القطعة غير موجودة في هذا الإذن');
            const returnedQty = (0, trialIssues_1.nextTrialIssueReturnedQuantity)(line.quantity, line.returnedQty);
            if (returnedQty === null)
                throw new Error('تم تسجيل كامل كمية هذه القطعة كمرتجعة');
            const updated = await tx.trialIssueItem.updateMany({
                where: { id: line.id, returnedQty: { lt: line.quantity } },
                data: { returnedQty: { increment: 1 } },
            });
            if (updated.count !== 1)
                throw new Error('تم تسجيل كامل كمية هذه القطعة كمرتجعة');
            return { ...line, returnedQty };
        });
        return res.json(returnedLine);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (message === 'إذن التجربة غير موجود أو مغلق')
            return res.status(404).json({ error: message });
        if (message === 'القطعة غير موجودة في هذا الإذن' || message === 'تم تسجيل كامل كمية هذه القطعة كمرتجعة') {
            return res.status(400).json({ error: message });
        }
        console.error('Failed to record trial issue return:', error);
        return res.status(500).json({ error: 'تعذر تسجيل القطعة المرتجعة' });
    }
});
router.post('/pos/trial-issues/:id/complete', async (req, res) => {
    try {
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            const issue = await tx.trialIssue.findFirst({
                where: { id: req.params.id, status: { in: ['OPEN', 'READY_FOR_INVOICE'] }, ...(0, branchScope_1.branchWhere)(req) },
                include: {
                    items: { include: { item: { select: { id: true, sku: true, barcode: true, nameAr: true } } } },
                },
            });
            if (!issue)
                throw new Error('إذن التجربة غير موجود أو مغلق');
            if (issue.status === 'OPEN') {
                for (const line of issue.items) {
                    if (line.returnedQty === 0)
                        continue;
                    const released = await tx.stockBalance.updateMany({
                        where: {
                            itemId: line.itemId,
                            warehouseId: issue.warehouseId,
                            reservedQty: { gte: line.returnedQty },
                        },
                        data: { reservedQty: { decrement: line.returnedQty } },
                    });
                    if (released.count !== 1)
                        throw new Error('تعذر تحرير الحجز؛ راجع رصيد المخزون قبل إغلاق الإذن');
                }
            }
            const installedItems = (0, trialIssues_1.getTrialIssueInstalledItems)(issue.items);
            const invoiceItems = await Promise.all(installedItems.map(async (line) => {
                const stock = await tx.stockBalance.findUnique({
                    where: { itemId_warehouseId: { itemId: line.itemId, warehouseId: issue.warehouseId } },
                    select: { quantity: true, reservedQty: true },
                });
                const item = issue.items.find((entry) => entry.itemId === line.itemId).item;
                return {
                    ...line,
                    nameAr: item.nameAr,
                    sku: item.sku,
                    availableQuantity: Math.max(0, (stock?.quantity || 0) - (stock?.reservedQty || 0) + line.quantity),
                };
            }));
            const status = invoiceItems.length > 0 ? 'READY_FOR_INVOICE' : 'COMPLETED';
            if (issue.status === 'OPEN') {
                await tx.trialIssue.update({
                    where: { id: issue.id },
                    data: { status, completedAt: new Date() },
                });
            }
            return {
                issueNumber: issue.issueNumber,
                trialIssueId: status === 'READY_FOR_INVOICE' ? issue.id : null,
                status,
                wasOpen: issue.status === 'OPEN',
                customerId: issue.customerId,
                vehicleId: issue.vehicleId,
                installedItems: invoiceItems,
            };
        });
        const { wasOpen, ...response } = result;
        if (wasOpen) {
            await (0, audit_1.logAudit)({
                userId: req.user?.id,
                action: 'POST',
                entity: 'TrialIssue',
                entityId: req.params.id,
                details: `إغلاق إذن تجربة وتحويل ${response.installedItems.length} صنف إلى سلة البيع`,
                ipAddress: req.ip,
            });
        }
        return res.json(response);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (message === 'إذن التجربة غير موجود أو مغلق')
            return res.status(404).json({ error: message });
        if (message === 'تعذر تحرير الحجز؛ راجع رصيد المخزون قبل إغلاق الإذن') {
            return res.status(409).json({ error: message });
        }
        console.error('Failed to complete mechanic trial issue:', error);
        return res.status(500).json({ error: 'تعذر إغلاق إذن التجربة' });
    }
});
router.get('/pos/shortage-requests', async (req, res) => {
    try {
        const where = {
            ...(0, branchScope_1.branchWhere)(req),
            status: { in: ['OPEN', 'READY_TO_CONTACT'] },
        };
        const weekStart = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        const [requests, weeklyRequests] = await Promise.all([
            prisma_1.prisma.customerShortageRequest.findMany({
                where,
                include: {
                    customer: { select: { id: true, name: true, phone: true, mobile: true } },
                    item: { select: { id: true, nameAr: true, sku: true, partNumber: true } },
                },
                orderBy: [{ status: 'desc' }, { createdAt: 'asc' }],
                take: 100,
            }),
            prisma_1.prisma.customerShortageRequest.findMany({
                where: { ...(0, branchScope_1.branchWhere)(req), status: { not: 'CANCELLED' }, createdAt: { gte: weekStart } },
                select: { itemName: true, partNumber: true },
                take: 10000,
            }),
        ]);
        const weeklyCounts = new Map();
        for (const request of weeklyRequests) {
            const key = (0, supplierPriceComparison_1.supplierItemKey)(request.itemName, request.partNumber || undefined);
            weeklyCounts.set(key, (weeklyCounts.get(key) || 0) + 1);
        }
        const canSeeSupplierOffers = (0, posQuickPurchaseAccess_1.canSeePosSupplierOffers)(req.authenticatedRole, req.rolePermissions);
        const offers = canSeeSupplierOffers
            ? (await prisma_1.prisma.supplierPriceComparison.findMany({
                orderBy: { createdAt: 'desc' },
                take: 100,
                select: { offers: true },
            })).flatMap((comparison) => JSON.parse(comparison.offers))
            : [];
        const result = requests
            .sort((left, right) => {
            if (left.status !== right.status)
                return left.status === 'READY_TO_CONTACT' ? -1 : 1;
            return left.createdAt.getTime() - right.createdAt.getTime();
        })
            .map((request) => ({
            ...request,
            customerPhone: request.customerPhone || request.customer?.mobile || request.customer?.phone || null,
            weekRequestCount: weeklyCounts.get((0, supplierPriceComparison_1.supplierItemKey)(request.itemName, request.partNumber || undefined)) || 0,
            recommendation: canSeeSupplierOffers
                ? (0, customerShortageRequests_1.findCheapestSupplierOffer)({
                    itemName: request.itemName,
                    partNumber: request.partNumber,
                }, offers)
                : null,
        }));
        res.json({ requests: result });
    }
    catch (error) {
        console.error('Failed to load customer shortage requests:', error);
        res.status(500).json({ error: 'تعذر تحميل كشكول نواقص العملاء' });
    }
});
router.post('/pos/shortage-requests', async (req, res) => {
    const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId.trim() : '';
    const itemNameInput = typeof req.body?.itemName === 'string' ? req.body.itemName.trim() : '';
    const partNumberInput = typeof req.body?.partNumber === 'string' ? req.body.partNumber.trim() : '';
    const customerId = typeof req.body?.customerId === 'string' ? req.body.customerId.trim() : '';
    const customerNameInput = typeof req.body?.customerName === 'string' ? req.body.customerName.trim() : '';
    const customerPhoneInput = typeof req.body?.customerPhone === 'string' ? req.body.customerPhone.trim() : '';
    const requestedQuantity = Number(req.body?.requestedQuantity);
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
    if ((!itemId && !itemNameInput)
        || itemNameInput.length > 250
        || partNumberInput.length > 100
        || (!customerId && (!customerNameInput || customerNameInput.length > 150 || !customerPhoneInput || customerPhoneInput.length > 40))
        || customerPhoneInput.length > 40
        || !Number.isSafeInteger(requestedQuantity) || requestedQuantity < 1 || requestedQuantity > 10000
        || notes.length > 500) {
        return res.status(400).json({ error: 'بيانات طلب النقص وبيانات العميل غير صالحة' });
    }
    try {
        const warehouse = await prisma_1.prisma.warehouse.findFirst({ where: { code: 'WH-MAIN', active: true } });
        if (!warehouse)
            return res.status(400).json({ error: 'لا يوجد مخزن رئيسي نشط' });
        const userAccess = req.user?.id
            ? await prisma_1.prisma.user.findUnique({
                where: { id: req.user.id },
                select: { allowedWarehouseId: true },
            })
            : null;
        if (req.authenticatedRole !== 'admin'
            && warehouse.branchId
            && warehouse.branchId !== req.user?.branchId)
            return res.status(403).json({ error: 'لا تملك صلاحية استخدام مخزن فرع آخر' });
        if (userAccess?.allowedWarehouseId && userAccess.allowedWarehouseId !== warehouse.id) {
            return res.status(403).json({ error: 'لا تملك صلاحية استخدام المخزن الرئيسي' });
        }
        const shortageRequest = await prisma_1.prisma.$transaction(async (tx) => {
            const customer = customerId
                ? await tx.customer.findFirst({ where: { id: customerId, active: true } })
                : null;
            if (customerId && !customer)
                throw new CustomerShortageRequestError('العميل غير موجود أو غير نشط', 404);
            const item = itemId
                ? await tx.item.findFirst({ where: { id: itemId, active: true } })
                : null;
            if (itemId && !item)
                throw new CustomerShortageRequestError('الصنف غير موجود أو غير نشط', 404);
            const itemName = item?.nameAr || itemNameInput;
            const partNumber = partNumberInput || item?.partNumber || null;
            const stock = item
                ? await tx.stockBalance.findUnique({
                    where: { itemId_warehouseId: { itemId: item.id, warehouseId: warehouse.id } },
                    select: { quantity: true, reservedQty: true },
                })
                : null;
            const readyNow = Math.max(0, (stock?.quantity || 0) - (stock?.reservedQty || 0)) >= requestedQuantity;
            return tx.customerShortageRequest.create({
                data: {
                    customerId: customer?.id || null,
                    customerName: customer?.name || customerNameInput,
                    customerPhone: customer
                        ? customer.mobile || customer.phone
                        : customerPhoneInput,
                    itemId: item?.id || null,
                    itemName,
                    partNumber,
                    requestedQuantity,
                    warehouseId: warehouse.id,
                    branchId: (0, branchScope_1.resolveBranchId)(req, warehouse.branchId),
                    status: readyNow ? 'READY_TO_CONTACT' : 'OPEN',
                    readyAt: readyNow ? new Date() : null,
                    notes: notes || null,
                    createdById: req.user?.id,
                },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'CustomerShortageRequest',
            entityId: shortageRequest.id,
            details: `تسجيل طلب نقص ${shortageRequest.itemName} للعميل ${shortageRequest.customerName}`,
            ipAddress: req.ip,
        });
        await (0, notifications_1.notifyEvent)('shortages', `تنبيه نواقص من نظام Alasly: سجل المستخدم نقص الصنف ${shortageRequest.itemName}${shortageRequest.partNumber ? ` (${shortageRequest.partNumber})` : ''} للعميل ${shortageRequest.customerName}. الكمية المطلوبة: ${shortageRequest.requestedQuantity}.`);
        const weeklyRequests = await prisma_1.prisma.customerShortageRequest.findMany({
            where: {
                ...(0, branchScope_1.branchWhere)(req),
                status: { not: 'CANCELLED' },
                createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
            },
            select: { itemName: true, partNumber: true },
            take: 10000,
        });
        const itemKey = (0, supplierPriceComparison_1.supplierItemKey)(shortageRequest.itemName, shortageRequest.partNumber || undefined);
        const weekRequestCount = weeklyRequests.filter((request) => (0, supplierPriceComparison_1.supplierItemKey)(request.itemName, request.partNumber || undefined) === itemKey).length;
        res.status(201).json({ request: shortageRequest, weekRequestCount });
    }
    catch (error) {
        if (error instanceof CustomerShortageRequestError) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        console.error('Failed to create customer shortage request:', error);
        return res.status(500).json({ error: 'تعذر تسجيل طلب النقص' });
    }
});
router.post('/pos/shortage-requests/:id/contacted', async (req, res) => {
    try {
        const request = await prisma_1.prisma.customerShortageRequest.findFirst({
            where: { id: req.params.id, ...(0, branchScope_1.branchWhere)(req) },
        });
        if (!request)
            return res.status(404).json({ error: 'طلب النقص غير موجود' });
        if (!['OPEN', 'READY_TO_CONTACT'].includes(request.status)) {
            return res.status(409).json({ error: 'تم تسجيل التواصل مع العميل مسبقاً' });
        }
        const updated = await prisma_1.prisma.customerShortageRequest.update({
            where: { id: request.id },
            data: {
                status: 'CONTACTED',
                contactedAt: new Date(),
                contactedById: req.user?.id,
            },
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'UPDATE',
            entity: 'CustomerShortageRequest',
            entityId: updated.id,
            details: `تم التواصل مع العميل ${updated.customerName} بشأن ${updated.itemName}`,
            ipAddress: req.ip,
        });
        res.json(updated);
    }
    catch (error) {
        console.error('Failed to mark customer shortage request contacted:', error);
        res.status(500).json({ error: 'تعذر تسجيل التواصل مع العميل' });
    }
});
router.post('/pos/items', async (req, res) => {
    const hasPermission = (permission) => req.authenticatedRole === 'admin' || req.rolePermissions?.includes(permission) === true;
    if (!hasPermission('manage_items') || !hasPermission('manage_item_prices')) {
        return res.status(403).json({ error: 'إضافة صنف للمخزون من نقطة البيع تتطلب صلاحية إدارة الأصناف والأسعار' });
    }
    const nameAr = typeof req.body?.nameAr === 'string' ? req.body.nameAr.trim() : '';
    const categoryId = typeof req.body?.categoryId === 'string' ? req.body.categoryId.trim() : '';
    const unitId = typeof req.body?.unitId === 'string' ? req.body.unitId.trim() : '';
    const sellPrice = Number(req.body?.sellPrice);
    const purchasePrice = Number(req.body?.purchasePrice ?? 0);
    const initialStock = Number(req.body?.initialStock);
    const saleQuantity = Number(req.body?.saleQuantity);
    if (!nameAr || nameAr.length > 200 || !categoryId || !unitId
        || !Number.isFinite(sellPrice) || sellPrice < 0
        || !Number.isFinite(purchasePrice) || purchasePrice < 0
        || !Number.isSafeInteger(initialStock) || initialStock < 1
        || !Number.isSafeInteger(saleQuantity) || saleQuantity < 1 || initialStock < saleQuantity) {
        return res.status(400).json({ error: 'بيانات الصنف أو رصيده الافتتاحي غير صالحة؛ يجب أن يغطي الرصيد كمية البيع' });
    }
    const warehouse = await prisma_1.prisma.warehouse.findFirst({ where: { code: 'WH-MAIN', active: true } });
    if (!warehouse)
        return res.status(400).json({ error: 'لا يوجد مخزن رئيسي نشط لإضافة الصنف' });
    const normalizeName = (value) => value
        .normalize('NFKC')
        .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
        .replace(/[آأإ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/\s+/g, ' ')
        .trim()
        .toLocaleLowerCase();
    try {
        const item = await prisma_1.prisma.$transaction(async (tx) => {
            const category = await tx.itemCategory.findUnique({ where: { id: categoryId } });
            if (!category?.active)
                throw new Error('التصنيف غير موجود أو غير نشط');
            const unit = await tx.unit.findUnique({ where: { id: unitId } });
            if (!unit)
                throw new Error('وحدة القياس غير موجودة');
            const categoryItems = await tx.item.findMany({ where: { categoryId }, select: { nameAr: true } });
            if (categoryItems.some((candidate) => normalizeName(candidate.nameAr) === normalizeName(nameAr))) {
                throw new Error('يوجد صنف بهذا الاسم في التصنيف؛ ابحث عنه وأضفه من قائمة الأصناف');
            }
            const createdItem = await tx.item.create({
                data: {
                    nameAr,
                    sku: `POS-${(0, node_crypto_1.randomUUID)().replace(/-/g, '').slice(0, 12).toUpperCase()}`,
                    categoryId,
                    unitId,
                    purchasePrice,
                    avgCost: purchasePrice,
                    sellPrice,
                    specialSellPrice: sellPrice * 0.9,
                    minStock: 5,
                    maxStock: 100,
                },
            });
            await tx.stockBalance.create({
                data: { itemId: createdItem.id, warehouseId: warehouse.id, quantity: initialStock },
            });
            const openingTransaction = await tx.stockTransaction.create({
                data: {
                    itemId: createdItem.id,
                    warehouseId: warehouse.id,
                    type: 'ADJUSTMENT',
                    quantity: initialStock,
                    unitCost: purchasePrice,
                    totalCost: initialStock * purchasePrice,
                    referenceType: 'Initial',
                    notes: 'رصيد افتتاحي عند تعريف الصنف من نقطة البيع',
                    createdById: req.user?.id,
                },
            });
            await (0, inventoryLots_1.receiveInventoryLot)(tx, {
                itemId: createdItem.id,
                warehouseId: warehouse.id,
                stockTransactionId: openingTransaction.id,
                quantity: initialStock,
                unitCost: purchasePrice,
            });
            return createdItem;
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'Item',
            entityId: item.id,
            details: `إضافة صنف من نقطة البيع: ${item.nameAr} (${item.sku}) برصيد افتتاحي ${initialStock}`,
            ipAddress: req.ip,
        });
        res.status(201).json({ ...item, availableQuantity: initialStock, totalQuantity: initialStock });
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'تعذر إضافة الصنف للمخزون';
        res.status(message.includes('يوجد صنف') ? 409 : 400).json({ error: message });
    }
});
router.post('/pos/quick-purchase', async (req, res) => {
    if (!(0, posQuickPurchaseAccess_1.canUsePosQuickPurchase)(req.authenticatedRole, req.rolePermissions)) {
        return res.status(403).json({ error: 'الشراء الخارجي السريع يتطلب صلاحيات المشتريات وإدارة الأصناف والأسعار' });
    }
    const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId.trim() : '';
    const itemName = typeof req.body?.itemName === 'string' ? req.body.itemName.trim() : '';
    const categoryId = typeof req.body?.categoryId === 'string' ? req.body.categoryId.trim() : '';
    const unitId = typeof req.body?.unitId === 'string' ? req.body.unitId.trim() : '';
    const supplierId = typeof req.body?.supplierId === 'string' ? req.body.supplierId.trim() : '';
    const supplierName = typeof req.body?.supplierName === 'string' ? req.body.supplierName.trim() : '';
    const supplierPhone = typeof req.body?.supplierPhone === 'string' ? req.body.supplierPhone.trim() : '';
    const cashboxId = typeof req.body?.cashboxId === 'string' ? req.body.cashboxId.trim() : '';
    const quantity = Number(req.body?.quantity);
    const unitCost = Number(req.body?.unitCost);
    const sellPrice = Number(req.body?.sellPrice);
    const paymentMethod = req.body?.paymentMethod;
    if ((!itemId && (!itemName || itemName.length > 200 || !categoryId || !unitId))
        || (itemId && itemName)
        || (!supplierId && (!supplierName || supplierName.length > 200))
        || (supplierId && supplierName)
        || supplierPhone.length > 100
        || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000
        || !Number.isFinite(unitCost) || unitCost <= 0 || unitCost > 1_000_000_000
        || !Number.isFinite(sellPrice) || sellPrice < 0 || sellPrice > 1_000_000_000
        || !['CASH', 'CREDIT'].includes(paymentMethod)) {
        return res.status(400).json({ error: 'بيانات الشراء الخارجي غير صالحة' });
    }
    if (paymentMethod === 'CASH' && (!(0, posQuickPurchaseAccess_1.canPayPosQuickPurchaseCash)(req.authenticatedRole, req.rolePermissions) || !cashboxId)) {
        return res.status(403).json({ error: 'السداد النقدي يتطلب صلاحية إدارة الخزينة واختيارها' });
    }
    const roundedUnitCost = Math.round(unitCost * 100) / 100;
    const roundedSellPrice = Math.round(sellPrice * 100) / 100;
    const total = Math.round(roundedUnitCost * quantity * 100) / 100;
    if (!Number.isFinite(total) || total <= 0 || total > 1_000_000_000_000) {
        return res.status(400).json({ error: 'إجمالي الشراء خارج النطاق المسموح' });
    }
    const normalizeName = (value) => value
        .normalize('NFKC')
        .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
        .replace(/[آأإ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/\s+/g, ' ')
        .trim()
        .toLocaleLowerCase();
    try {
        const warehouse = await prisma_1.prisma.warehouse.findFirst({ where: { code: 'WH-MAIN', active: true } });
        if (!warehouse)
            return res.status(400).json({ error: 'لا يوجد مخزن رئيسي نشط لإضافة المشتريات' });
        const userAccess = req.user?.id
            ? await prisma_1.prisma.user.findUnique({
                where: { id: req.user.id },
                select: { allowedWarehouseId: true, allowedCashboxId: true },
            })
            : null;
        if (req.authenticatedRole !== 'admin'
            && warehouse.branchId
            && warehouse.branchId !== req.user?.branchId)
            return res.status(403).json({ error: 'لا تملك صلاحية استخدام مخزن فرع آخر' });
        if (userAccess?.allowedWarehouseId && userAccess.allowedWarehouseId !== warehouse.id) {
            return res.status(403).json({ error: 'لا تملك صلاحية استخدام المخزن الرئيسي' });
        }
        if (paymentMethod === 'CASH' && userAccess?.allowedCashboxId && userAccess.allowedCashboxId !== cashboxId) {
            return res.status(403).json({ error: 'لا تملك صلاحية استخدام هذه الخزينة' });
        }
        const result = await (0, documentNumbers_1.withInvoiceTransaction)(prisma_1.prisma, async (tx) => {
            let supplier = supplierId
                ? await tx.supplier.findFirst({ where: { id: supplierId, active: true } })
                : await tx.supplier.findFirst({ where: { name: supplierName, active: true } });
            if (supplierId && !supplier)
                throw new PosQuickPurchaseError('المورد غير موجود أو غير نشط');
            if (!supplier) {
                supplier = await tx.supplier.create({
                    data: {
                        code: `SUP-Q-${(0, node_crypto_1.randomUUID)().replace(/-/g, '').slice(0, 12).toUpperCase()}`,
                        name: supplierName,
                        phone: supplierPhone,
                    },
                });
            }
            let item = itemId
                ? await tx.item.findFirst({ where: { id: itemId, active: true } })
                : null;
            if (itemId && !item)
                throw new PosQuickPurchaseError('الصنف غير موجود أو غير نشط');
            let createdItem = false;
            if (!item) {
                const category = await tx.itemCategory.findUnique({ where: { id: categoryId } });
                if (!category?.active)
                    throw new PosQuickPurchaseError('التصنيف غير موجود أو غير نشط');
                const unit = await tx.unit.findUnique({ where: { id: unitId } });
                if (!unit)
                    throw new PosQuickPurchaseError('وحدة القياس غير موجودة');
                const categoryItems = await tx.item.findMany({ where: { categoryId }, select: { nameAr: true } });
                if (categoryItems.some((candidate) => normalizeName(candidate.nameAr) === normalizeName(itemName))) {
                    throw new PosQuickPurchaseError('يوجد صنف بهذا الاسم في التصنيف؛ اختره من قائمة الأصناف');
                }
                item = await tx.item.create({
                    data: {
                        nameAr: itemName,
                        sku: `POS-${(0, node_crypto_1.randomUUID)().replace(/-/g, '').slice(0, 12).toUpperCase()}`,
                        categoryId,
                        unitId,
                        purchasePrice: roundedUnitCost,
                        avgCost: roundedUnitCost,
                        sellPrice: roundedSellPrice,
                        specialSellPrice: roundedSellPrice * 0.9,
                        minStock: 5,
                        maxStock: 100,
                    },
                });
                createdItem = true;
            }
            let cashbox = null;
            if (paymentMethod === 'CASH') {
                cashbox = await tx.cashbox.findUnique({
                    where: { id: cashboxId },
                    select: { id: true, branchId: true, balance: true, active: true },
                });
                if (!cashbox?.active)
                    throw new PosQuickPurchaseError('الخزينة غير موجودة أو غير نشطة');
                if (req.authenticatedRole !== 'admin'
                    && cashbox.branchId
                    && cashbox.branchId !== req.user?.branchId)
                    throw new PosQuickPurchaseError('لا تملك صلاحية استخدام خزينة فرع آخر');
                if (cashbox.balance < total)
                    throw new PosQuickPurchaseError('رصيد الخزينة لا يكفي لسداد الشراء نقداً');
            }
            const invoiceNumber = await (0, documentNumbers_1.nextInvoiceNumber)(tx, 'PINV');
            const invoice = await tx.purchaseInvoice.create({
                data: {
                    invoiceNumber,
                    supplierId: supplier.id,
                    warehouseId: warehouse.id,
                    branchId: req.user?.branchId || warehouse.branchId || null,
                    subtotal: total,
                    discount: 0,
                    taxAmount: 0,
                    grandTotal: total,
                    paidAmount: paymentMethod === 'CASH' ? total : 0,
                    remainingAmount: paymentMethod === 'CASH' ? 0 : total,
                    paymentMethod,
                    status: paymentMethod === 'CASH' ? 'PAID' : 'POSTED',
                    approvedById: req.user?.id,
                    approvedAt: new Date(),
                    notes: 'شراء خارجي سريع من نقطة البيع',
                    createdById: req.user?.id,
                    items: {
                        create: {
                            itemId: item.id,
                            quantity,
                            unitPrice: roundedUnitCost,
                            total,
                        },
                    },
                },
            });
            const currentBalance = await tx.stockBalance.findUnique({
                where: { itemId_warehouseId: { itemId: item.id, warehouseId: warehouse.id } },
            });
            const previousQuantity = currentBalance?.quantity ?? 0;
            if (currentBalance) {
                await tx.stockBalance.update({
                    where: { id: currentBalance.id },
                    data: { quantity: { increment: quantity } },
                });
            }
            else {
                await tx.stockBalance.create({
                    data: { itemId: item.id, warehouseId: warehouse.id, quantity },
                });
            }
            const purchaseTransaction = await tx.stockTransaction.create({
                data: {
                    itemId: item.id,
                    warehouseId: warehouse.id,
                    type: 'PURCHASE',
                    quantity,
                    unitCost: roundedUnitCost,
                    totalCost: total,
                    referenceType: 'PurchaseInvoice',
                    referenceId: invoice.id,
                    notes: `شراء خارجي سريع بموجب فاتورة ${invoiceNumber}`,
                    createdById: req.user?.id,
                },
            });
            await (0, inventoryLots_1.receiveInventoryLot)(tx, {
                itemId: item.id,
                warehouseId: warehouse.id,
                stockTransactionId: purchaseTransaction.id,
                quantity,
                unitCost: roundedUnitCost,
            });
            await (0, customerShortageRequests_1.markCustomerShortageRequestsReady)(tx, {
                itemId: item.id,
                itemName: item.nameAr,
                partNumber: item.partNumber,
                warehouseId: warehouse.id,
                branchId: invoice.branchId,
                purchaseInvoiceId: invoice.id,
            });
            const newAverageCost = previousQuantity + quantity > 0
                ? ((previousQuantity * item.avgCost) + (quantity * roundedUnitCost)) / (previousQuantity + quantity)
                : roundedUnitCost;
            item = await tx.item.update({
                where: { id: item.id },
                data: {
                    purchasePrice: roundedUnitCost,
                    avgCost: Math.round(newAverageCost * 100) / 100,
                    sellPrice: roundedSellPrice,
                },
            });
            if (paymentMethod === 'CREDIT') {
                await tx.supplier.update({
                    where: { id: supplier.id },
                    data: { currentBalance: { increment: total } },
                });
            }
            else {
                const cashboxDeduction = await tx.cashbox.updateMany({
                    where: { id: cashbox.id, active: true, balance: { gte: total } },
                    data: { balance: { decrement: total } },
                });
                if (cashboxDeduction.count !== 1) {
                    throw new PosQuickPurchaseError('رصيد الخزينة لا يكفي لسداد الشراء نقداً');
                }
                await tx.cashTransaction.create({
                    data: {
                        cashboxId: cashbox.id,
                        type: 'PAYMENT',
                        amount: total,
                        referenceType: 'PURCHASE',
                        referenceId: invoice.id,
                        partyType: 'SUPPLIER',
                        partyName: supplier.name,
                        supplierId: supplier.id,
                        description: `شراء خارجي سريع - فاتورة ${invoiceNumber}`,
                        createdById: req.user?.id,
                    },
                });
            }
            await (0, accounting_1.postJournalEntry)(tx, {
                journalCode: 'PUR',
                memo: `شراء خارجي سريع ${invoiceNumber}`,
                referenceType: 'PurchaseInvoice',
                referenceId: invoice.id,
                branchId: invoice.branchId,
                lines: [
                    { accountCode: '1200', debit: total, label: 'إضافة مشتريات إلى المخزون' },
                    paymentMethod === 'CASH'
                        ? { accountCode: '1000', credit: total, label: 'سداد شراء خارجي نقداً' }
                        : {
                            accountCode: '2000',
                            credit: total,
                            label: 'ذمم المورد',
                            partnerType: 'SUPPLIER',
                            partnerId: supplier.id,
                        },
                ],
            });
            const stock = await tx.stockBalance.findUniqueOrThrow({
                where: { itemId_warehouseId: { itemId: item.id, warehouseId: warehouse.id } },
            });
            const itemForPos = await tx.item.findUniqueOrThrow({
                where: { id: item.id },
                include: { category: true, unit: true },
            });
            return {
                item: {
                    ...itemForPos,
                    availableQuantity: stock.quantity - stock.reservedQty,
                    totalQuantity: stock.quantity,
                },
                purchaseInvoice: { id: invoice.id, invoiceNumber, grandTotal: total, paymentMethod, status: invoice.status },
                supplier: { id: supplier.id, name: supplier.name },
                createdItem,
                quantity,
            };
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'PurchaseInvoice',
            entityId: result.purchaseInvoice.id,
            details: `شراء خارجي سريع ${result.purchaseInvoice.invoiceNumber} للصنف ${result.item.nameAr} بكمية ${quantity} وإجمالي ${total} ج.م`,
            ipAddress: req.ip,
        });
        if (result.createdItem) {
            await (0, audit_1.logAudit)({
                userId: req.user?.id,
                action: 'CREATE',
                entity: 'Item',
                entityId: result.item.id,
                details: `إضافة صنف من خلال شراء خارجي سريع: ${result.item.nameAr} (${result.item.sku})`,
                ipAddress: req.ip,
            });
        }
        res.status(201).json(result);
    }
    catch (error) {
        if (error instanceof PosQuickPurchaseError)
            return res.status(400).json({ error: error.message });
        console.error('Failed to record quick external purchase:', error);
        return res.status(500).json({ error: 'تعذر تسجيل الشراء الخارجي السريع' });
    }
});
router.get('/pos/payment-banks', async (_req, res) => {
    try {
        const banks = await prisma_1.prisma.bank.findMany({
            where: { active: true },
            select: { id: true, bankName: true },
            orderBy: { bankName: 'asc' },
        });
        res.json({ data: banks });
    }
    catch (error) {
        console.error('Failed to load POS payment banks:', error);
        res.status(500).json({ error: 'تعذر تحميل حسابات إنستاباي المتاحة' });
    }
});
// --- Fast POS Checkout ---
router.post('/pos', async (req, res) => {
    try {
        const { customerId, vehicleId, warehouseId, branchId, discount = 0, paymentMethod = 'CASH', cashPaid = 0, cardPaid = 0, bankPaid = 0, bankId, notes, trialIssueId, technicianId, vehiclePlate, } = req.body;
        const enteredCustomerName = typeof req.body?.customerName === 'string' ? req.body.customerName.trim() : '';
        let resolvedCustomerId = typeof customerId === 'string' && customerId.trim() ? customerId.trim() : null;
        let items = req.body?.items;
        if (!(0, posLineValidation_1.isValidPosLines)(items)) {
            return res.status(400).json({ error: 'يجب اختيار أصناف صالحة للبيع مع تحديد السعر والكمية' });
        }
        if ((customerId !== undefined && customerId !== null && typeof customerId !== 'string')
            || (req.body?.customerName !== undefined && req.body?.customerName !== null && typeof req.body.customerName !== 'string')
            || enteredCustomerName.length > 150) {
            return res.status(400).json({ error: 'اسم العميل أو معرّف العميل غير صالح' });
        }
        if (!Number.isFinite(Number(discount)) || Number(discount) < 0) {
            return res.status(400).json({ error: 'قيمة الخصم غير صالحة' });
        }
        if (items.some((line) => line.kitId !== undefined)) {
            if (trialIssueId) {
                return res.status(400).json({ error: 'لا يمكن دمج الأطقم مع فاتورة إذن التجربة' });
            }
            const allKits = await prisma_1.prisma.partKit.findMany({ include: { components: true } });
            const activeKitIds = new Set(allKits.filter((kit) => kit.active).map((kit) => kit.id));
            if (items.some((line) => line.kitId && !activeKitIds.has(line.kitId))) {
                return res.status(400).json({ error: 'الطقم غير موجود أو غير نشط' });
            }
            const kitDefinitions = allKits.map((kit) => ({
                id: kit.id,
                discountPercent: kit.discountPercent,
                components: kit.components.map(({ itemId, childKitId, quantity }) => ({ itemId, childKitId, quantity })),
            }));
            const kitItemIds = [...new Set(items
                    .filter((line) => line.kitId !== undefined)
                    .map((line) => line.itemId)
                    .filter((itemId) => typeof itemId === 'string'))];
            const kitItems = kitItemIds.length
                ? await prisma_1.prisma.item.findMany({ where: { id: { in: kitItemIds }, active: true }, select: { id: true, sellPrice: true } })
                : [];
            const priceByItemId = new Map(kitItems.map((item) => [item.id, item.sellPrice]));
            items = (0, partKits_1.normalizeKitSaleLines)(items, kitDefinitions, priceByItemId);
        }
        const defaultWarehouse = warehouseId || (await prisma_1.prisma.warehouse.findFirst({ where: { code: 'WH-MAIN' } }))?.id;
        if (trialIssueId !== undefined && trialIssueId !== null && (typeof trialIssueId !== 'string' || !trialIssueId.trim())) {
            return res.status(400).json({ error: 'مرجع إذن التجربة غير صالح' });
        }
        const trialIssue = typeof trialIssueId === 'string'
            ? await prisma_1.prisma.trialIssue.findFirst({
                where: { id: trialIssueId, status: 'READY_FOR_INVOICE', ...(0, branchScope_1.branchWhere)(req) },
                include: { items: { select: { itemId: true, quantity: true, returnedQty: true } } },
            })
            : null;
        if (trialIssueId && !trialIssue) {
            return res.status(409).json({ error: 'إذن التجربة غير جاهز للفوترة أو لا يمكن الوصول إليه' });
        }
        if (trialIssue && (!defaultWarehouse
            || trialIssue.warehouseId !== defaultWarehouse
            || resolvedCustomerId !== trialIssue.customerId
            || (vehicleId || null) !== trialIssue.vehicleId)) {
            return res.status(400).json({ error: 'بيانات العميل أو المخزن لا تطابق إذن التجربة' });
        }
        if (trialIssue && enteredCustomerName && !resolvedCustomerId) {
            return res.status(400).json({ error: 'اختر العميل المسجل المرتبط بإذن التجربة' });
        }
        if (trialIssue) {
            const submittedQuantities = new Map();
            for (const line of items) {
                if (line.itemId === null)
                    continue;
                submittedQuantities.set(line.itemId, (submittedQuantities.get(line.itemId) || 0) + Number(line.quantity));
            }
            for (const line of trialIssue.items) {
                const installedQuantity = line.quantity - line.returnedQty;
                if (installedQuantity > 0 && (submittedQuantities.get(line.itemId) || 0) < installedQuantity) {
                    return res.status(400).json({ error: 'كميات القطع في الفاتورة لا تطابق القطع المركبة في إذن التجربة' });
                }
            }
        }
        const trialReservedQuantities = new Map(trialIssue?.items
            .map((line) => [line.itemId, Math.max(0, line.quantity - line.returnedQty)])
            .filter(([, quantity]) => quantity > 0) || []);
        const saleBranchId = trialIssue ? trialIssue.branchId : (branchId || null);
        // Check stock availability
        for (const it of items) {
            if (it.itemId === null)
                continue;
            const balance = await prisma_1.prisma.stockBalance.findUnique({
                where: {
                    itemId_warehouseId: {
                        itemId: it.itemId,
                        warehouseId: defaultWarehouse,
                    },
                },
            });
            const conversionFactor = Number(it.conversionFactor || 1);
            const deductQuantity = Number(it.quantity) * (Number.isFinite(conversionFactor) && conversionFactor > 0 ? conversionFactor : 1);
            const availableQuantity = (balance?.quantity || 0) - (balance?.reservedQty || 0);
            const availableForSale = availableQuantity + (trialReservedQuantities.get(it.itemId) || 0);
            if (!balance || availableForSale < deductQuantity) {
                const itemObj = await prisma_1.prisma.item.findUnique({ where: { id: it.itemId } });
                return res.status(400).json({
                    error: `الكمية المتوفرة من الصنف (${itemObj?.nameAr || it.itemId}) غير كافية! المتوفر: ${availableForSale}، المطلوب: ${deductQuantity}`,
                });
            }
        }
        const subtotal = items.reduce((sum, it) => sum + (it.isFree ? 0 : (parseFloat(it.unitPrice) * parseInt(it.quantity))), 0);
        const disc = parseFloat(discount) || 0;
        const taxable = Math.max(0, subtotal - disc);
        const taxAmount = 0;
        const grandTotal = Math.round((taxable + Number.EPSILON) * 100) / 100;
        const allocation = (0, posPaymentAllocation_1.calculatePosPaymentAllocation)({
            grandTotal,
            paymentMethod,
            cashPaid,
            cardPaid,
            bankPaid,
        });
        if (!allocation) {
            return res.status(400).json({ error: 'مبالغ الدفع غير صالحة أو تتجاوز إجمالي الفاتورة' });
        }
        if (allocation.bank > 0 && (typeof bankId !== 'string' || !bankId.trim())) {
            return res.status(400).json({ error: 'اختر حساب إنستاباي لاستلام المبلغ' });
        }
        const { cash, card, bank, paid, remainingAmount } = allocation;
        const invoice = await (0, documentNumbers_1.withInvoiceTransaction)(prisma_1.prisma, async (tx) => {
            if (items.some((line) => line.kitId !== undefined)) {
                const currentKits = await tx.partKit.findMany({ include: { components: true } });
                const activeKitIds = new Set(currentKits.filter((kit) => kit.active).map((kit) => kit.id));
                if (items.some((line) => line.kitId && !activeKitIds.has(line.kitId))) {
                    throw new Error('الطقم غير موجود أو غير نشط؛ أعد تحميل شاشة البيع');
                }
                const currentDefinitions = currentKits.map((kit) => ({
                    id: kit.id,
                    discountPercent: kit.discountPercent,
                    components: kit.components.map(({ itemId, childKitId, quantity }) => ({ itemId, childKitId, quantity })),
                }));
                const kitItemIds = [...new Set(items
                        .filter((line) => line.kitId !== undefined)
                        .map((line) => line.itemId)
                        .filter((itemId) => typeof itemId === 'string'))];
                const currentKitItems = kitItemIds.length
                    ? await tx.item.findMany({ where: { id: { in: kitItemIds }, active: true }, select: { id: true, sellPrice: true } })
                    : [];
                const currentPrices = new Map(currentKitItems.map((item) => [item.id, item.sellPrice]));
                const verifiedLines = (0, partKits_1.normalizeKitSaleLines)(items, currentDefinitions, currentPrices);
                if (verifiedLines.some((line, index) => line.kitId !== undefined && Math.abs(Number(line.unitPrice) - Number(items[index].unitPrice)) > 0.001)) {
                    throw new Error('تغير سعر الطقم أو أحد مكوناته؛ أعد تحميل شاشة البيع');
                }
            }
            const bankAccount = bank > 0
                ? await tx.bank.findFirst({ where: { id: bankId, active: true }, select: { id: true } })
                : null;
            if (bank > 0 && !bankAccount)
                throw new Error('حساب إنستاباي غير موجود أو غير نشط');
            if (resolvedCustomerId) {
                const customer = await tx.customer.findFirst({
                    where: { id: resolvedCustomerId, active: true },
                    select: { id: true },
                });
                if (!customer)
                    throw new Error('العميل المحدد غير موجود أو غير نشط');
            }
            else if (enteredCustomerName) {
                const activeCustomers = await tx.customer.findMany({
                    where: { active: true },
                    select: { id: true, name: true },
                });
                const normalizedName = enteredCustomerName.toLocaleLowerCase();
                const matchingCustomer = activeCustomers.find((customer) => customer.name.trim().toLocaleLowerCase() === normalizedName);
                if (matchingCustomer) {
                    resolvedCustomerId = matchingCustomer.id;
                }
                else {
                    const customerCodes = await tx.customer.findMany({
                        where: { code: { startsWith: 'CUS-' } },
                        select: { code: true },
                    });
                    const nextCustomerNumber = customerCodes.reduce((highest, customer) => {
                        const match = /^CUS-(\d+)$/.exec(customer.code);
                        return match ? Math.max(highest, Number(match[1])) : highest;
                    }, 0) + 1;
                    const customer = await tx.customer.create({
                        data: {
                            code: `CUS-${String(nextCustomerNumber).padStart(3, '0')}`,
                            name: enteredCustomerName,
                            phone: '',
                            customerType: 'INDIVIDUAL',
                        },
                        select: { id: true },
                    });
                    resolvedCustomerId = customer.id;
                }
            }
            if (remainingAmount > 0 && !resolvedCustomerId) {
                throw new Error('يجب اختيار عميل مسجل لإتمام البيع الآجل');
            }
            if (remainingAmount > 0 && resolvedCustomerId) {
                const customer = await tx.customer.findFirst({
                    where: { id: resolvedCustomerId, active: true },
                    select: { currentBalance: true, creditLimit: true },
                });
                if (!customer)
                    throw new Error('العميل المحدد غير موجود أو غير نشط');
                (0, customerCreditLimit_1.assertCustomerCreditAvailable)(customer.currentBalance, customer.creditLimit, remainingAmount);
            }
            const invoiceNumber = await (0, documentNumbers_1.nextInvoiceNumber)(tx, 'POS');
            // 1. Create Invoice
            const inv = await tx.salesInvoice.create({
                data: {
                    invoiceNumber,
                    customerId: resolvedCustomerId,
                    vehicleId: vehicleId || null,
                    technicianId: typeof technicianId === 'string' && technicianId.trim() ? technicianId.trim() : null,
                    vehiclePlate: typeof vehiclePlate === 'string' && vehiclePlate.trim() ? vehiclePlate.trim().slice(0, 50) : null,
                    isQuotation: false,
                    warehouseId: defaultWarehouse,
                    branchId: saleBranchId,
                    invoiceType: 'POS',
                    subtotal,
                    discount: disc,
                    taxAmount,
                    grandTotal,
                    paidAmount: paid,
                    remainingAmount,
                    paymentMethod,
                    cashPaid: cash,
                    cardPaid: card,
                    bankPaid: bank,
                    status: remainingAmount === 0 ? 'PAID' : paid > 0 ? 'PARTIALLY_PAID' : 'POSTED',
                    notes: notes || null,
                    items: {
                        create: await Promise.all(items.map(async (it) => {
                            if (it.itemId === null) {
                                return {
                                    itemId: null,
                                    description: String(it.description).trim(),
                                    quantity: Number(it.quantity),
                                    unitPrice: Number(it.unitPrice),
                                    costPrice: 0,
                                    discount: 0,
                                    taxRate: 0,
                                    taxAmount: 0,
                                    total: it.isFree ? 0 : Number(it.unitPrice) * Number(it.quantity),
                                    itemType: 'LABOR',
                                    isFree: it.isFree === true,
                                };
                            }
                            const itemObj = await tx.item.findUnique({ where: { id: it.itemId } });
                            if (!itemObj || !itemObj.active)
                                throw new Error(`الصنف ${it.itemId} غير موجود أو غير نشط`);
                            const itemTotal = Number(it.unitPrice) * Number(it.quantity);
                            return {
                                itemId: it.itemId,
                                warehouseId: defaultWarehouse,
                                kitId: it.kitId || null,
                                description: itemObj?.nameAr || null,
                                quantity: Number(it.quantity),
                                unitPrice: Number(it.unitPrice),
                                costPrice: itemObj?.avgCost || 0,
                                discount: parseFloat(it.discount) || 0,
                                taxRate: 0,
                                taxAmount: 0,
                                total: it.isFree ? 0 : itemTotal,
                                itemType: 'PART',
                                unitId: typeof it.unitId === 'string' && it.unitId.trim() ? it.unitId.trim() : null,
                                isFree: it.isFree === true,
                            };
                        })),
                    },
                },
                include: { items: { include: { item: true } }, customer: true },
            });
            // 2. Deduct stock & create transactions
            let costOfGoods = 0;
            for (const it of items) {
                if (it.itemId === null)
                    continue;
                const conversionFactor = Number(it.conversionFactor || 1);
                const qty = Number(it.quantity) * (Number.isFinite(conversionFactor) && conversionFactor > 0 ? conversionFactor : 1);
                const itemObj = await tx.item.findUnique({ where: { id: it.itemId } });
                const reservedTrialQuantity = trialReservedQuantities.get(it.itemId) || 0;
                const deducted = reservedTrialQuantity > 0
                    ? await tx.$executeRaw `
            UPDATE "StockBalance"
            SET "quantity" = "quantity" - ${qty},
                "reservedQty" = "reservedQty" - ${reservedTrialQuantity},
                "updatedAt" = CURRENT_TIMESTAMP
            WHERE "itemId" = ${it.itemId}
              AND "warehouseId" = ${defaultWarehouse}
              AND "reservedQty" >= ${reservedTrialQuantity}
              AND "quantity" - "reservedQty" + ${reservedTrialQuantity} >= ${qty}
          `
                    : await tx.$executeRaw `
            UPDATE "StockBalance"
            SET "quantity" = "quantity" - ${qty}, "updatedAt" = CURRENT_TIMESTAMP
            WHERE "itemId" = ${it.itemId}
              AND "warehouseId" = ${defaultWarehouse}
              AND "quantity" - "reservedQty" >= ${qty}
          `;
                if (deducted !== 1)
                    throw new Error(`الكمية المتاحة من الصنف (${itemObj?.nameAr || it.itemId}) تغيرت؛ أعد المحاولة`);
                const saleTransaction = await tx.stockTransaction.create({
                    data: {
                        itemId: it.itemId,
                        warehouseId: defaultWarehouse,
                        type: 'SALE',
                        quantity: -qty,
                        unitCost: itemObj?.avgCost || 0,
                        totalCost: -(qty * (itemObj?.avgCost || 0)),
                        referenceType: 'SalesInvoice',
                        referenceId: inv.id,
                        notes: `بيع بموجب فاتورة كاشير ${invoiceNumber}`,
                    },
                });
                await (0, inventoryLots_1.consumeInventoryLots)(tx, {
                    itemId: it.itemId,
                    warehouseId: defaultWarehouse,
                    stockTransactionId: saleTransaction.id,
                    quantity: qty,
                });
                costOfGoods += qty * (itemObj?.avgCost || 0);
            }
            const accountingLines = [
                ...(cash > 0 ? [{ accountCode: '1000', debit: cash, label: 'تحصيل نقدي' }] : []),
                ...(card > 0 ? [{ accountCode: '1010', debit: card, label: 'تحصيل بطاقة' }] : []),
                ...(bank > 0 ? [{ accountCode: '1020', debit: bank, label: 'تحصيل إنستاباي' }] : []),
                ...(remainingAmount > 0 ? [{
                        accountCode: '1100',
                        debit: remainingAmount,
                        label: 'ذمم العميل',
                        partnerType: 'CUSTOMER',
                        partnerId: resolvedCustomerId || undefined,
                    }] : []),
                ...((grandTotal - taxAmount) > 0 ? [{ accountCode: '4000', credit: grandTotal - taxAmount, label: 'إيراد بيع قطع غيار' }] : []),
                ...(taxAmount > 0 ? [{ accountCode: '2100', credit: taxAmount, label: 'ضريبة قيمة مضافة - مخرجات' }] : []),
                ...(costOfGoods > 0 ? [
                    { accountCode: '5000', debit: costOfGoods, label: 'تكلفة البضاعة المباعة' },
                    { accountCode: '1200', credit: costOfGoods, label: 'تخفيض المخزون المباع' },
                ] : []),
            ];
            await (0, accounting_1.postJournalEntry)(tx, {
                journalCode: 'SAL',
                memo: `فاتورة بيع ${invoiceNumber}`,
                referenceType: 'SalesInvoice',
                referenceId: inv.id,
                branchId: saleBranchId,
                lines: accountingLines,
            });
            // 3. Update customer balance if credit sale
            if (resolvedCustomerId && remainingAmount > 0) {
                const updatedCustomer = await tx.customer.update({
                    where: { id: resolvedCustomerId },
                    data: { currentBalance: { increment: remainingAmount } },
                    select: { currentBalance: true },
                });
                if (inv.customer) {
                    inv.customer = { ...inv.customer, currentBalance: updatedCustomer.currentBalance };
                }
            }
            if (typeof technicianId === 'string' && technicianId.trim()) {
                const technician = await tx.customer.findFirst({
                    where: { id: technicianId.trim(), active: true, isTechnician: true },
                    select: { id: true },
                });
                if (!technician)
                    throw new Error('الفني المحدد غير موجود أو غير مصنف كفني');
                const points = Math.floor(grandTotal / 50);
                if (points > 0) {
                    await tx.customer.update({
                        where: { id: technician.id },
                        data: { loyaltyPoints: { increment: points } },
                    });
                    await tx.loyaltyPointsLog.create({
                        data: {
                            technicianId: technician.id,
                            invoiceId: inv.id,
                            points,
                            notes: `نقاط فاتورة رقم ${invoiceNumber}`,
                        },
                    });
                }
            }
            // 4. Update Cashbox if cash received
            if (cash > 0) {
                const cashbox = await tx.cashbox.findFirst();
                if (cashbox) {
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
                            partyName: inv.customer?.name || 'عميل نقدي',
                            description: `تحصيل فاتورة مبيعات POS رقم ${invoiceNumber}`,
                        },
                    });
                }
            }
            if (bank > 0 && bankAccount) {
                await tx.bank.update({
                    where: { id: bankAccount.id },
                    data: { currentBalance: { increment: bank } },
                });
                const bankTransaction = await tx.bankTransaction.create({
                    data: {
                        bankId: bankAccount.id,
                        type: 'DEPOSIT',
                        amount: bank,
                        referenceNumber: invoiceNumber,
                        description: `تحصيل إنستاباي لفاتورة مبيعات POS رقم ${invoiceNumber}`,
                        createdById: req.user?.id,
                    },
                });
                await tx.invoicePayment.create({
                    data: {
                        invoiceId: inv.id,
                        amount: bank,
                        paymentMethod: 'BANK',
                        bankTransactionId: bankTransaction.id,
                        notes: 'تحصيل إنستاباي عند البيع',
                    },
                });
            }
            if (trialIssue) {
                const completedIssue = await tx.trialIssue.updateMany({
                    where: { id: trialIssue.id, status: 'READY_FOR_INVOICE' },
                    data: { status: 'COMPLETED', salesInvoiceId: inv.id },
                });
                if (completedIssue.count !== 1)
                    throw new Error('إذن التجربة لم يعد جاهزًا للفوترة؛ لم يتم اعتماد البيع');
            }
            return inv;
        });
        await (0, audit_1.logAudit)({
            action: 'POST',
            entity: 'SalesInvoice',
            entityId: invoice.id,
            details: `إصدار فاتورة بيع كاشير ${invoice.invoiceNumber} بمبلغ ${grandTotal} ج.م`,
        });
        let whatsappNotification = {
            sent: false, queued: false, reason: 'automatic_delivery_disabled',
        };
        try {
            const delivery = await (0, whatsappDocuments_1.enqueueWhatsappDocument)('salesInvoice', invoice.id, req.user?.id);
            whatsappNotification = { sent: false, queued: Boolean(delivery), reason: delivery ? undefined : 'automatic_delivery_disabled' };
        }
        catch (error) {
            console.error(`WhatsApp sales invoice enqueue failed for ${invoice.invoiceNumber}:`, error);
            whatsappNotification = { sent: false, queued: false, error: error instanceof Error ? error.message : 'تعذر وضع الفاتورة في قائمة الإرسال' };
        }
        res.status(201).json({
            ...presentSalesInvoice(invoice, req),
            whatsappNotification,
        });
    }
    catch (err) {
        console.error('POS Checkout error:', err);
        res.status(400).json({ error: err.message });
    }
});
router.post('/quotations', async (req, res) => {
    try {
        const { customerId, warehouseId, branchId, items, discount = 0, notes, technicianId, vehiclePlate, } = req.body || {};
        const hasPermission = (permission) => req.authenticatedRole === 'admin' || req.rolePermissions?.includes(permission) === true;
        if (!Array.isArray(items) || items.length === 0 || items.length > 500
            || items.some((item) => {
                if (!item
                    || !Number.isInteger(Number(item.quantity)) || Number(item.quantity) < 1
                    || !Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) < 0)
                    return true;
                if (typeof item.itemId === 'string' && item.itemId.trim())
                    return false;
                return item.createIfMissing !== true
                    || typeof item.description !== 'string' || !item.description.trim() || item.description.trim().length > 200
                    || typeof item.categoryId !== 'string' || !item.categoryId.trim()
                    || typeof item.unitId !== 'string' || !item.unitId.trim();
            })
            || !Number.isFinite(Number(discount)) || Number(discount) < 0
            || (customerId !== undefined && customerId !== null && typeof customerId !== 'string')
            || (branchId !== undefined && branchId !== null && typeof branchId !== 'string')) {
            return res.status(400).json({ error: 'بيانات عرض السعر غير مكتملة أو غير صالحة' });
        }
        if (items.some((item) => !item.itemId && item.createIfMissing === true)
            && (!hasPermission('manage_items') || !hasPermission('manage_item_prices'))) {
            return res.status(403).json({ error: 'إضافة صنف جديد من عرض السعر تتطلب صلاحية إدارة الأصناف والأسعار' });
        }
        const warehouse = warehouseId
            ? await prisma_1.prisma.warehouse.findUnique({ where: { id: warehouseId } })
            : await prisma_1.prisma.warehouse.findFirst({ where: { code: 'WH-MAIN' } });
        if (!warehouse)
            return res.status(400).json({ error: 'اختر مخزناً صالحاً لعرض السعر' });
        const subtotal = items.reduce((sum, item) => sum + (item.isFree === true ? 0 : Number(item.unitPrice) * Number(item.quantity)), 0);
        const taxable = Math.max(0, subtotal - Number(discount));
        const taxAmount = 0;
        const grandTotal = taxable;
        if (grandTotal <= 0)
            return res.status(400).json({ error: 'إجمالي عرض السعر يجب أن يكون أكبر من صفر' });
        const { quotation, createdItems } = await (0, documentNumbers_1.withInvoiceTransaction)(prisma_1.prisma, async (tx) => {
            const invoiceNumber = await (0, documentNumbers_1.nextInvoiceNumber)(tx, 'QUO');
            const resolvedItems = [];
            const created = [];
            for (const line of items) {
                let product;
                if (typeof line.itemId === 'string' && line.itemId.trim()) {
                    product = await tx.item.findUnique({ where: { id: line.itemId } });
                    if (!product || !product.active)
                        throw new Error(`الصنف ${line.itemId} غير موجود أو غير نشط`);
                }
                else {
                    const description = String(line.description).trim();
                    const category = await tx.itemCategory.findUnique({ where: { id: line.categoryId } });
                    if (!category?.active)
                        throw new Error('التصنيف غير موجود أو غير نشط');
                    const unit = await tx.unit.findUnique({ where: { id: line.unitId } });
                    if (!unit)
                        throw new Error('وحدة القياس غير موجودة');
                    const categoryItems = await tx.item.findMany({
                        where: { categoryId: category.id },
                        select: { id: true, nameAr: true, active: true, avgCost: true },
                    });
                    const existingItem = (0, itemNames_1.findItemByNormalizedName)(categoryItems.filter((item) => item.active), description);
                    const inactiveItem = existingItem
                        ? undefined
                        : (0, itemNames_1.findItemByNormalizedName)(categoryItems.filter((item) => !item.active), description);
                    if (inactiveItem)
                        throw new Error(`الصنف "${description}" موجود لكنه غير نشط`);
                    product = existingItem || await tx.item.create({
                        data: {
                            nameAr: description,
                            sku: `QUO-${(0, node_crypto_1.randomUUID)().replace(/-/g, '').slice(0, 12).toUpperCase()}`,
                            categoryId: category.id,
                            unitId: unit.id,
                            purchasePrice: 0,
                            avgCost: 0,
                            sellPrice: Number(line.unitPrice),
                            minStock: 5,
                            maxStock: 100,
                        },
                    });
                    if (!existingItem)
                        created.push({ id: product.id, nameAr: product.nameAr });
                }
                resolvedItems.push({
                    product,
                    quantity: Number(line.quantity),
                    unitPrice: Number(line.unitPrice),
                    unitId: typeof line.unitId === 'string' && line.unitId.trim() ? line.unitId.trim() : null,
                    isFree: line.isFree === true,
                });
            }
            const quotation = await tx.salesInvoice.create({
                data: {
                    invoiceNumber,
                    customerId: customerId || null,
                    technicianId: typeof technicianId === 'string' && technicianId.trim() ? technicianId.trim() : null,
                    vehiclePlate: typeof vehiclePlate === 'string' && vehiclePlate.trim() ? vehiclePlate.trim().slice(0, 50) : null,
                    isQuotation: true,
                    warehouseId: warehouse.id,
                    branchId: branchId || null,
                    invoiceType: 'QUOTATION',
                    subtotal,
                    discount: Number(discount),
                    taxAmount,
                    grandTotal,
                    paidAmount: 0,
                    remainingAmount: 0,
                    paymentMethod: 'CREDIT',
                    status: 'DRAFT',
                    notes: typeof notes === 'string' ? notes.trim() || null : null,
                    createdById: req.user?.id || null,
                    items: {
                        create: resolvedItems.map(({ product, quantity, unitPrice, unitId, isFree }) => {
                            const lineSubtotal = unitPrice * quantity;
                            return {
                                itemId: product.id,
                                unitId,
                                isFree,
                                description: product.nameAr,
                                quantity,
                                unitPrice,
                                costPrice: product.avgCost,
                                discount: 0,
                                taxRate: 0,
                                taxAmount: 0,
                                total: isFree ? 0 : lineSubtotal,
                                itemType: 'PART',
                            };
                        }),
                    },
                },
                include: { items: { include: { item: true } }, customer: true, warehouse: true },
            });
            return { quotation, createdItems: created };
        });
        for (const item of createdItems) {
            await (0, audit_1.logAudit)({
                userId: req.user?.id,
                action: 'CREATE',
                entity: 'Item',
                entityId: item.id,
                details: `إضافة صنف من عرض السعر: ${item.nameAr} برصيد افتتاحي صفر`,
                ipAddress: req.ip,
            });
        }
        await (0, audit_1.logAudit)({
            action: 'CREATE',
            entity: 'SalesQuotation',
            entityId: quotation.id,
            details: `إنشاء عرض السعر ${quotation.invoiceNumber} بإجمالي ${grandTotal} ج.م`,
        });
        void (0, whatsappDocuments_1.enqueueWhatsappDocument)('quotation', quotation.id, req.user?.id)
            .catch((error) => console.error(`WhatsApp quotation enqueue failed for ${quotation.invoiceNumber}:`, error));
        res.status(201).json({
            ...presentSalesInvoice(quotation, req),
            createdItems: createdItems.map((item) => item.nameAr),
        });
    }
    catch (error) {
        console.error('Sales quotation creation failed:', error);
        res.status(400).json({ error: error.message || 'تعذر إنشاء عرض السعر' });
    }
});
router.post('/invoices/:id/convert-quotation', async (req, res) => {
    try {
        const { paymentMethod = 'CASH', cashPaid = 0, cardPaid = 0 } = req.body || {};
        if (!['CASH', 'CARD', 'CREDIT', 'SPLIT'].includes(paymentMethod)
            || !Number.isFinite(Number(cashPaid)) || Number(cashPaid) < 0
            || !Number.isFinite(Number(cardPaid)) || Number(cardPaid) < 0) {
            return res.status(400).json({ error: 'طريقة السداد أو مبالغ التحصيل غير صالحة' });
        }
        const result = await (0, documentNumbers_1.withInvoiceTransaction)(prisma_1.prisma, async (tx) => {
            const quotation = await tx.salesInvoice.findUnique({
                where: { id: req.params.id },
                include: { items: true },
            });
            if (!quotation || quotation.invoiceType !== 'QUOTATION') {
                throw new Error('عرض السعر غير موجود');
            }
            if (quotation.status !== 'DRAFT') {
                const existingInvoice = await tx.salesInvoice.findUnique({
                    where: { quotationId: quotation.id },
                    include: { items: { include: { item: true } }, customer: true, warehouse: true },
                });
                if (existingInvoice)
                    return { invoice: existingInvoice, alreadyConverted: true };
                throw new Error('لا يمكن تحويل عرض السعر بحالته الحالية');
            }
            if (!quotation.warehouseId || quotation.items.some((line) => !line.itemId)) {
                throw new Error('عرض السعر يحتوي على صنف غير صالح أو لا يحدد مخزناً');
            }
            const quantities = new Map();
            for (const line of quotation.items) {
                quantities.set(line.itemId, (quantities.get(line.itemId) || 0) + line.quantity);
            }
            for (const [itemId, quantity] of quantities) {
                const balance = await tx.stockBalance.findUnique({
                    where: { itemId_warehouseId: { itemId, warehouseId: quotation.warehouseId } },
                });
                const product = await tx.item.findUnique({ where: { id: itemId } });
                const available = (balance?.quantity || 0) - (balance?.reservedQty || 0);
                if (!product || !product.active || available < quantity) {
                    throw new Error(`المخزون غير كافٍ للصنف ${product?.nameAr || itemId}. المتاح: ${available}، المطلوب: ${quantity}`);
                }
            }
            const invoiceNumber = await (0, documentNumbers_1.nextInvoiceNumber)(tx, 'POS');
            const cash = paymentMethod === 'CASH'
                ? quotation.grandTotal
                : paymentMethod === 'SPLIT' ? Number(cashPaid) : 0;
            const card = paymentMethod === 'CARD'
                ? quotation.grandTotal
                : paymentMethod === 'SPLIT' ? Number(cardPaid) : 0;
            if (cash + card > quotation.grandTotal) {
                throw new Error('مبلغ التحصيل يتجاوز إجمالي عرض السعر');
            }
            const paid = cash + card;
            const remainingAmount = quotation.grandTotal - paid;
            if (remainingAmount > 0) {
                if (!quotation.customerId)
                    throw new Error('يجب ربط عرض السعر بعميل مسجل لإتمام البيع الآجل');
                const customer = await tx.customer.findFirst({
                    where: { id: quotation.customerId, active: true },
                    select: { currentBalance: true, creditLimit: true },
                });
                if (!customer)
                    throw new Error('العميل غير موجود أو غير نشط');
                (0, customerCreditLimit_1.assertCustomerCreditAvailable)(customer.currentBalance, customer.creditLimit, remainingAmount);
            }
            const products = new Map((await tx.item.findMany({ where: { id: { in: [...quantities.keys()] } } }))
                .map((product) => [product.id, product]));
            const invoice = await tx.salesInvoice.create({
                data: {
                    invoiceNumber,
                    quotationId: quotation.id,
                    customerId: quotation.customerId,
                    technicianId: quotation.technicianId,
                    vehiclePlate: quotation.vehiclePlate,
                    isQuotation: false,
                    warehouseId: quotation.warehouseId,
                    branchId: quotation.branchId,
                    invoiceType: 'POS',
                    subtotal: quotation.subtotal,
                    discount: quotation.discount,
                    taxAmount: quotation.taxAmount,
                    grandTotal: quotation.grandTotal,
                    paidAmount: paid,
                    remainingAmount,
                    paymentMethod,
                    cashPaid: cash,
                    cardPaid: card,
                    status: remainingAmount === 0 ? 'PAID' : paid > 0 ? 'PARTIALLY_PAID' : 'POSTED',
                    notes: `صادرة من عرض السعر ${quotation.invoiceNumber}${quotation.notes ? ` - ${quotation.notes}` : ''}`,
                    createdById: req.user?.id || null,
                    items: {
                        create: quotation.items.map((line) => ({
                            itemId: line.itemId,
                            warehouseId: line.itemId ? quotation.warehouseId : null,
                            description: line.description,
                            quantity: line.quantity,
                            unitPrice: line.unitPrice,
                            unitId: line.unitId,
                            isFree: line.isFree,
                            costPrice: products.get(line.itemId)?.avgCost || 0,
                            discount: line.discount,
                            taxRate: line.taxRate,
                            taxAmount: line.taxAmount,
                            total: line.total,
                            itemType: line.itemType,
                        })),
                    },
                },
                include: { items: { include: { item: true } }, customer: true, warehouse: true },
            });
            let costOfGoods = 0;
            for (const [itemId, quantity] of quantities) {
                const product = products.get(itemId);
                await tx.stockBalance.update({
                    where: { itemId_warehouseId: { itemId, warehouseId: quotation.warehouseId } },
                    data: { quantity: { decrement: quantity } },
                });
                const totalCost = quantity * product.avgCost;
                costOfGoods += totalCost;
                const saleTransaction = await tx.stockTransaction.create({
                    data: {
                        itemId,
                        warehouseId: quotation.warehouseId,
                        type: 'SALE',
                        quantity: -quantity,
                        unitCost: product.avgCost,
                        totalCost: -totalCost,
                        referenceType: 'SalesInvoice',
                        referenceId: invoice.id,
                        notes: `بيع بموجب فاتورة ${invoiceNumber} المحولة من عرض السعر ${quotation.invoiceNumber}`,
                    },
                });
                await (0, inventoryLots_1.consumeInventoryLots)(tx, {
                    itemId,
                    warehouseId: quotation.warehouseId,
                    stockTransactionId: saleTransaction.id,
                    quantity,
                });
            }
            const revenue = invoice.grandTotal - invoice.taxAmount;
            await (0, accounting_1.postJournalEntry)(tx, {
                journalCode: 'SAL',
                memo: `فاتورة بيع ${invoiceNumber} من عرض السعر ${quotation.invoiceNumber}`,
                referenceType: 'SalesInvoice',
                referenceId: invoice.id,
                branchId: invoice.branchId,
                createdById: req.user?.id || null,
                lines: [
                    ...(cash > 0 ? [{ accountCode: '1000', debit: cash, label: 'تحصيل نقدي' }] : []),
                    ...(card > 0 ? [{ accountCode: '1010', debit: card, label: 'تحصيل بالبطاقة' }] : []),
                    ...(remainingAmount > 0 ? [{
                            accountCode: '1100',
                            debit: remainingAmount,
                            label: 'ذمم العميل',
                            partnerType: 'CUSTOMER',
                            partnerId: invoice.customerId || undefined,
                        }] : []),
                    ...(revenue > 0 ? [{ accountCode: '4000', credit: revenue, label: 'إيراد بيع قطع غيار' }] : []),
                    ...(invoice.taxAmount > 0 ? [{ accountCode: '2100', credit: invoice.taxAmount, label: 'ضريبة قيمة مضافة - مخرجات' }] : []),
                    ...(costOfGoods > 0 ? [
                        { accountCode: '5000', debit: costOfGoods, label: 'تكلفة البضاعة المباعة' },
                        { accountCode: '1200', credit: costOfGoods, label: 'تخفيض المخزون المباع' },
                    ] : []),
                ],
            });
            if (cash > 0) {
                const cashbox = await tx.cashbox.findFirst();
                if (cashbox) {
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
                            referenceId: invoice.id,
                            partyType: 'CUSTOMER',
                            partyName: invoice.customer?.name || 'عميل نقدي',
                            description: `تحصيل فاتورة ${invoiceNumber} المحولة من عرض السعر ${quotation.invoiceNumber}`,
                        },
                    });
                }
            }
            if (invoice.customerId && remainingAmount > 0) {
                await tx.customer.update({
                    where: { id: invoice.customerId },
                    data: { currentBalance: { increment: remainingAmount } },
                });
            }
            await tx.salesInvoice.update({
                where: { id: quotation.id },
                data: { status: 'CONVERTED' },
            });
            return { invoice, alreadyConverted: false };
        });
        let whatsappNotification = {
            sent: false,
            queued: false,
            reason: result.alreadyConverted ? 'already_converted' : 'automatic_delivery_disabled',
        };
        if (!result.alreadyConverted) {
            await (0, audit_1.logAudit)({
                action: 'CONVERT',
                entity: 'SalesQuotation',
                entityId: req.params.id,
                details: `تحويل عرض السعر إلى الفاتورة ${result.invoice.invoiceNumber}`,
            });
            try {
                const delivery = await (0, whatsappDocuments_1.enqueueWhatsappDocument)('salesInvoice', result.invoice.id, req.user?.id);
                whatsappNotification = { sent: false, queued: Boolean(delivery), reason: delivery ? undefined : 'automatic_delivery_disabled' };
            }
            catch (error) {
                console.error(`WhatsApp sales invoice enqueue failed for ${result.invoice.invoiceNumber}:`, error);
                whatsappNotification = { sent: false, queued: false, error: error instanceof Error ? error.message : 'تعذر وضع الفاتورة في قائمة الإرسال' };
            }
        }
        res.status(result.alreadyConverted ? 200 : 201).json({
            ...presentSalesInvoice(result.invoice, req),
            whatsappNotification,
        });
    }
    catch (error) {
        console.error('Sales quotation conversion failed:', error);
        res.status(400).json({ error: error.message || 'تعذر تحويل عرض السعر إلى فاتورة' });
    }
});
// --- Sales Returns ---
router.get('/returns', async (req, res) => {
    try {
        const returns = await prisma_1.prisma.salesReturn.findMany({
            where: { salesInvoice: { is: (0, branchScope_1.branchWhere)(req) } },
            include: {
                customer: { select: { id: true, name: true } },
                salesInvoice: {
                    select: { id: true, invoiceNumber: true, date: true, invoiceType: true },
                },
                items: { include: { item: { select: { id: true, nameAr: true, sku: true } } } },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json(returns);
    }
    catch (error) {
        console.error('Failed to load sales returns:', error);
        res.status(500).json({ error: 'تعذر تحميل مرتجعات المبيعات' });
    }
});
router.post('/returns', async (req, res) => {
    try {
        const { salesInvoiceId, items, reason } = req.body;
        if (typeof salesInvoiceId !== 'string' || !salesInvoiceId || !Array.isArray(items)) {
            return res.status(400).json({ error: 'بيانات مرتجع المبيعات غير صالحة' });
        }
        const requestedItems = items.map((item) => ({
            itemId: typeof item?.itemId === 'string' ? item.itemId : '',
            quantity: Number(item?.quantity),
        }));
        const returnRecord = await (0, documentNumbers_1.withInvoiceTransaction)(prisma_1.prisma, async (tx) => {
            const originalInvoice = await tx.salesInvoice.findFirst({
                where: { id: salesInvoiceId, ...(0, branchScope_1.branchWhere)(req) },
                include: {
                    items: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
                    returns: { where: { status: 'POSTED' }, include: { items: true } },
                    repairOrder: {
                        select: {
                            parts: {
                                select: { itemId: true, usedQty: true, warehouseId: true },
                                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                            },
                        },
                    },
                },
            });
            if (!originalInvoice || originalInvoice.invoiceType === 'QUOTATION') {
                throw new Error('الفاتورة الأصلية غير موجودة أو غير قابلة للإرجاع');
            }
            if (!originalInvoice.warehouseId && !originalInvoice.repairOrderId) {
                throw new Error('لا يوجد مخزن مرتبط بالفاتورة لإعادة القطع إليه');
            }
            const snapshot = (0, salesReturns_1.buildSalesReturnSnapshot)({
                subtotal: originalInvoice.subtotal,
                discount: originalInvoice.discount,
                taxAmount: originalInvoice.taxAmount,
                items: originalInvoice.items,
                existingReturns: originalInvoice.returns.flatMap((salesReturn) => salesReturn.items),
                requestedItems,
            });
            const returnWarehouseItems = (0, salesReturnWarehouses_1.allocateSalesReturnWarehouses)({
                items: snapshot.items,
                repairParts: originalInvoice.repairOrder?.parts || [],
                existingReturns: originalInvoice.returns.flatMap((salesReturn) => salesReturn.items),
                fallbackWarehouseId: originalInvoice.warehouseId,
            });
            const returnNumber = await (0, documentNumbers_1.nextInvoiceNumber)(tx, 'RET');
            const ret = await tx.salesReturn.create({
                data: {
                    returnNumber,
                    salesInvoiceId,
                    customerId: originalInvoice.customerId,
                    createdById: req.user?.id,
                    subtotal: snapshot.subtotal,
                    discount: snapshot.discount,
                    taxAmount: snapshot.taxAmount,
                    totalAmount: snapshot.totalAmount,
                    profitBasis: 'ORIGINAL_INVOICE',
                    reason: reason || null,
                    items: {
                        create: returnWarehouseItems.map(({ warehouseId, ...item }) => ({
                            ...item,
                            costPriceIsEstimated: false,
                        })),
                    },
                },
            });
            for (const item of returnWarehouseItems) {
                await tx.stockBalance.upsert({
                    where: { itemId_warehouseId: { itemId: item.itemId, warehouseId: item.warehouseId } },
                    create: {
                        itemId: item.itemId,
                        warehouseId: item.warehouseId,
                        quantity: item.quantity,
                    },
                    update: { quantity: { increment: item.quantity } },
                });
                const returnTransaction = await tx.stockTransaction.create({
                    data: {
                        itemId: item.itemId,
                        warehouseId: item.warehouseId,
                        type: 'SALE_RETURN',
                        quantity: item.quantity,
                        unitCost: item.costPrice,
                        totalCost: item.quantity * item.costPrice,
                        referenceType: 'SalesReturn',
                        referenceId: ret.id,
                        notes: `مرتجع مبيعات بموجب سند ${returnNumber} للفاتورة ${originalInvoice.invoiceNumber}`,
                    },
                });
                await (0, inventoryLots_1.restoreInventoryLots)(tx, {
                    itemId: item.itemId,
                    warehouseId: item.warehouseId,
                    stockTransactionId: returnTransaction.id,
                    quantity: item.quantity,
                    sourceReferenceType: originalInvoice.repairOrderId ? 'RepairOrder' : 'SalesInvoice',
                    sourceReferenceId: originalInvoice.repairOrderId || originalInvoice.id,
                    sourceTransactionType: originalInvoice.repairOrderId ? 'WORKSHOP_ISSUE' : 'SALE',
                    returnTransactionType: 'SALE_RETURN',
                    fallbackUnitCost: item.costPrice,
                });
            }
            // 3. Deduct customer balance if was credit, or deduct cashbox if cash
            if (originalInvoice.customerId && originalInvoice.remainingAmount > 0) {
                await tx.customer.update({
                    where: { id: originalInvoice.customerId },
                    data: { currentBalance: { decrement: Math.min(snapshot.totalAmount, originalInvoice.remainingAmount) } },
                });
            }
            return ret;
        });
        await (0, audit_1.logAudit)({
            action: 'POST',
            entity: 'SalesReturn',
            entityId: returnRecord.id,
            details: `إصدار مرتجع مبيعات ${returnRecord.returnNumber} بمبلغ ${returnRecord.totalAmount} ج.م`,
        });
        res.status(201).json(returnRecord);
    }
    catch (err) {
        res.status(400).json({ error: err.message });
    }
});
// --- Customer Statement of Account ---
router.get('/customers/:id/statement', async (req, res) => {
    try {
        const customer = await prisma_1.prisma.customer.findUnique({
            where: { id: req.params.id },
            include: {
                salesInvoices: {
                    where: { invoiceType: { not: 'QUOTATION' } },
                    orderBy: { date: 'desc' },
                    include: { items: { include: { item: true } } },
                },
                repairOrders: { orderBy: { createdAt: 'desc' } },
                vehicles: true,
                supplier: { select: { id: true, name: true, currentBalance: true } },
            },
        });
        if (!customer)
            return res.status(404).json({ error: 'العميل غير موجود' });
        res.json({
            customer: {
                ...customer,
                salesInvoices: customer.salesInvoices.map((invoice) => presentSalesInvoice(invoice, req)),
            },
            totalSpent: customer.salesInvoices.reduce((sum, inv) => sum + inv.grandTotal, 0),
            currentBalance: customer.currentBalance,
            invoicesCount: customer.salesInvoices.length,
            repairOrdersCount: customer.repairOrders.length,
            vehicles: customer.vehicles,
        });
    }
    catch (err) {
        res.status(500).json({ error: err.message });
    }
});
exports.default = router;
