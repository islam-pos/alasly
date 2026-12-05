"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const crypto_1 = require("crypto");
const audit_1 = require("../middleware/audit");
const prisma_1 = require("../lib/prisma");
const accounting_1 = require("../services/accounting");
const partnerProfitAllocation_1 = require("../services/partnerProfitAllocation");
const zakatCalculation_1 = require("../services/zakatCalculation");
const customerSupplierClearing_1 = require("../services/customerSupplierClearing");
const router = (0, express_1.Router)();
const accountTypes = new Set(['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE']);
const sumPositive = (values) => values.reduce((total, value) => total + Math.max(0, value), 0);
const sumNegative = (values) => values.reduce((total, value) => total + Math.max(0, -value), 0);
const partnerMovementTypes = new Set([
    'CAPITAL_IN',
    'CAPITAL_WITHDRAWAL',
    'LOAN_FROM_PARTNER',
    'LOAN_TO_PARTNER',
    'LOAN_REPAYMENT_TO_PARTNER',
    'LOAN_REPAYMENT_FROM_PARTNER',
]);
const createPartnerMovement = async (tx, input) => {
    const partner = await tx.partner.findUnique({
        where: { id: input.partnerId },
        select: { name: true },
    });
    if (!partner)
        throw new Error('الشريك غير موجود');
    const fundsIn = ['CAPITAL_IN', 'LOAN_FROM_PARTNER', 'LOAN_REPAYMENT_FROM_PARTNER'].includes(input.type);
    const partnerAccountCode = input.type === 'CAPITAL_IN' || input.type === 'CAPITAL_WITHDRAWAL'
        ? '3010'
        : input.type === 'LOAN_FROM_PARTNER' || input.type === 'LOAN_REPAYMENT_TO_PARTNER' || input.type === 'PROFIT_PAYOUT'
            ? '2010'
            : '1250';
    const movement = await tx.partnerMovement.create({
        data: {
            partnerId: input.partnerId,
            type: input.type,
            amount: input.amount,
            paymentMethod: input.paymentMethod,
            cashboxId: input.paymentMethod === 'CASH' ? input.cashboxId : null,
            bankId: input.paymentMethod === 'BANK' ? input.bankId : null,
            distributionLineId: input.distributionLineId,
            date: input.date,
            description: input.description || null,
            createdById: input.createdById,
        },
    });
    let cashTransactionId = null;
    let bankTransactionId = null;
    let branchId = input.branchId;
    if (input.paymentMethod === 'CASH') {
        const cashbox = await tx.cashbox.findFirst({
            where: { id: input.cashboxId, active: true },
            select: { id: true, branchId: true },
        });
        if (!cashbox)
            throw new Error('الخزينة غير موجودة أو غير نشطة');
        if (input.userRole !== 'admin' && cashbox.branchId && cashbox.branchId !== input.branchId) {
            throw new Error('لا تملك صلاحية استخدام خزينة فرع آخر');
        }
        if (fundsIn) {
            await tx.cashbox.update({ where: { id: cashbox.id }, data: { balance: { increment: input.amount } } });
        }
        else {
            const withdrawn = await tx.cashbox.updateMany({
                where: { id: cashbox.id, balance: { gte: input.amount } },
                data: { balance: { decrement: input.amount } },
            });
            if (withdrawn.count !== 1)
                throw new Error('رصيد الخزينة لا يكفي لهذه الحركة');
        }
        branchId = cashbox.branchId || branchId;
        const cashTransaction = await tx.cashTransaction.create({
            data: {
                cashboxId: cashbox.id,
                type: fundsIn ? 'RECEIPT' : 'PAYMENT',
                amount: input.amount,
                date: input.date,
                referenceType: 'PARTNER_MOVEMENT',
                referenceId: movement.id,
                partyType: 'OTHER',
                partyName: partner.name,
                description: input.description || `حركة شريك ${input.type}`,
                createdById: input.createdById,
            },
        });
        cashTransactionId = cashTransaction.id;
    }
    else {
        const bank = await tx.bank.findFirst({ where: { id: input.bankId, active: true }, select: { id: true } });
        if (!bank)
            throw new Error('الحساب البنكي غير موجود أو غير نشط');
        if (fundsIn) {
            await tx.bank.update({ where: { id: bank.id }, data: { currentBalance: { increment: input.amount } } });
        }
        else {
            const withdrawn = await tx.bank.updateMany({
                where: { id: bank.id, currentBalance: { gte: input.amount } },
                data: { currentBalance: { decrement: input.amount } },
            });
            if (withdrawn.count !== 1)
                throw new Error('رصيد الحساب البنكي لا يكفي لهذه الحركة');
        }
        const bankTransaction = await tx.bankTransaction.create({
            data: {
                bankId: bank.id,
                type: fundsIn ? 'DEPOSIT' : 'WITHDRAWAL',
                amount: input.amount,
                date: input.date,
                referenceNumber: `PARTNER-${movement.id}`,
                description: input.description || `حركة شريك ${input.type}`,
                createdById: input.createdById,
            },
        });
        bankTransactionId = bankTransaction.id;
    }
    await tx.partnerMovement.update({
        where: { id: movement.id },
        data: { cashTransactionId, bankTransactionId },
    });
    await (0, accounting_1.postJournalEntry)(tx, {
        journalCode: input.paymentMethod === 'CASH' ? 'CSH' : 'BNK',
        memo: input.description || `حركة شريك ${partner.name}`,
        referenceType: 'PartnerMovement',
        referenceId: movement.id,
        branchId,
        createdById: input.createdById,
        lines: fundsIn
            ? [
                {
                    accountCode: input.paymentMethod === 'CASH' ? '1000' : '1020',
                    debit: input.amount,
                    label: input.paymentMethod === 'CASH' ? 'استلام نقدية من الشريك' : 'إيداع بنكي من الشريك',
                },
                { accountCode: partnerAccountCode, credit: input.amount, label: 'قيد الشريك', partnerType: 'PARTNER', partnerId: input.partnerId },
            ]
            : [
                { accountCode: partnerAccountCode, debit: input.amount, label: 'قيد الشريك', partnerType: 'PARTNER', partnerId: input.partnerId },
                {
                    accountCode: input.paymentMethod === 'CASH' ? '1000' : '1020',
                    credit: input.amount,
                    label: input.paymentMethod === 'CASH' ? 'صرف نقدية للشريك' : 'تحويل بنكي للشريك',
                },
            ],
    });
    return movement;
};
const parseDate = (value, endOfDay = false) => {
    if (typeof value !== 'string' || !value)
        return undefined;
    const date = new Date(value);
    if (!Number.isFinite(date.getTime()))
        return null;
    if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(value))
        date.setUTCHours(23, 59, 59, 999);
    return date;
};
router.get('/zakat', async (_req, res) => {
    try {
        const [cashboxes, banks, balances, customers, suppliers, history] = await Promise.all([
            prisma_1.prisma.cashbox.findMany({ select: { balance: true } }),
            prisma_1.prisma.bank.findMany({ select: { currentBalance: true } }),
            prisma_1.prisma.stockBalance.findMany({
                where: { quantity: { gt: 0 } },
                select: { itemId: true, quantity: true, item: { select: { sellPrice: true } } },
            }),
            prisma_1.prisma.customer.findMany({ select: { currentBalance: true } }),
            prisma_1.prisma.supplier.findMany({ select: { currentBalance: true } }),
            prisma_1.prisma.zakatSnapshot.findMany({ orderBy: [{ asOfDate: 'desc' }, { createdAt: 'desc' }], take: 30 }),
        ]);
        const cashBalances = cashboxes.map((cashbox) => cashbox.balance);
        const bankBalances = banks.map((bank) => bank.currentBalance);
        const customerBalances = customers.map((customer) => customer.currentBalance);
        const supplierBalances = suppliers.map((supplier) => supplier.currentBalance);
        const unpricedStockRows = balances.filter((balance) => !Number.isFinite(balance.item.sellPrice) || balance.item.sellPrice <= 0);
        const values = {
            cashAmount: sumPositive(cashBalances),
            bankAmount: sumPositive(bankBalances),
            inventoryAmount: balances.reduce((total, balance) => total + (balance.item.sellPrice > 0 ? balance.quantity * balance.item.sellPrice : 0), 0),
            receivablesAmount: sumPositive(customerBalances) + sumNegative(supplierBalances),
            liabilitiesAmount: sumPositive(supplierBalances)
                + sumNegative(cashBalances)
                + sumNegative(bankBalances)
                + sumNegative(customerBalances),
        };
        const roundMoney = (amount) => Math.round((amount + Number.EPSILON) * 100) / 100;
        res.json({
            preview: {
                asOfDate: new Date().toISOString(),
                ...Object.fromEntries(Object.entries(values).map(([key, value]) => [key, roundMoney(value)])),
                unpricedInventoryItemCount: new Set(unpricedStockRows.map((row) => row.itemId)).size,
                unpricedInventoryQuantity: unpricedStockRows.reduce((total, row) => total + row.quantity, 0),
            },
            history,
        });
    }
    catch (error) {
        console.error('Failed to calculate zakat preview:', error);
        res.status(500).json({ error: 'تعذر تحميل بيانات حاسبة الزكاة' });
    }
});
router.post('/zakat/snapshots', async (req, res) => {
    const body = req.body || {};
    const amountFields = [
        'cashAmount',
        'bankAmount',
        'inventoryAmount',
        'receivablesAmount',
        'liabilitiesAmount',
        'goldPricePerGram',
    ];
    if (amountFields.some((field) => typeof body[field] !== 'number' || !Number.isFinite(body[field]))
        || (body.notes !== undefined && body.notes !== null && typeof body.notes !== 'string')) {
        return res.status(400).json({ error: 'أدخل قيمًا رقمية صحيحة لكل البنود وسعر الذهب' });
    }
    const asOfDate = parseDate(body.asOfDate);
    if (!asOfDate)
        return res.status(400).json({ error: 'تاريخ إعداد لقطة الزكاة غير صالح' });
    if (asOfDate.getTime() > Date.now())
        return res.status(400).json({ error: 'لا يمكن إعداد لقطة بتاريخ مستقبلي' });
    const inputs = {
        cashAmount: body.cashAmount,
        bankAmount: body.bankAmount,
        inventoryAmount: body.inventoryAmount,
        receivablesAmount: body.receivablesAmount,
        liabilitiesAmount: body.liabilitiesAmount,
        goldPricePerGram: body.goldPricePerGram,
    };
    let calculated;
    try {
        calculated = (0, zakatCalculation_1.calculateZakat)(inputs);
    }
    catch (error) {
        return res.status(400).json({ error: error instanceof Error ? error.message : 'قيم الحاسبة غير صالحة' });
    }
    try {
        const snapshot = await prisma_1.prisma.zakatSnapshot.create({
            data: {
                ...inputs,
                ...calculated,
                asOfDate,
                notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 1000) || null : null,
                createdById: req.user?.id || null,
            },
        });
        await (0, audit_1.logAudit)({
            action: 'CREATE',
            entity: 'ZakatSnapshot',
            entityId: snapshot.id,
            details: `حفظ لقطة حساب زكاة بتاريخ ${asOfDate.toLocaleDateString('ar-EG')} بقيمة ${snapshot.zakatAmount} ج.م`,
        });
        res.status(201).json(snapshot);
    }
    catch (error) {
        console.error('Failed to save zakat snapshot:', error);
        res.status(500).json({ error: 'تعذر حفظ لقطة حساب الزكاة' });
    }
});
router.get('/customer-supplier-clearings/eligible/:customerId', async (req, res) => {
    try {
        const customer = await prisma_1.prisma.customer.findUnique({
            where: { id: req.params.customerId },
            select: { id: true, name: true, currentBalance: true },
        });
        if (!customer)
            return res.status(404).json({ error: 'العميل غير موجود' });
        const supplier = await prisma_1.prisma.supplier.findUnique({
            where: { customerId: customer.id },
            select: { id: true, name: true, currentBalance: true },
        });
        if (!supplier)
            return res.status(404).json({ error: 'لا يوجد مورد مرتبط بهذا العميل' });
        res.json({ customer, supplier });
    }
    catch (error) {
        console.error('Failed to load customer-supplier clearing balances:', error);
        res.status(500).json({ error: 'تعذر تحميل أرصدة المقاصة' });
    }
});
router.get('/customer-supplier-clearings', async (_req, res) => {
    try {
        const clearings = await prisma_1.prisma.customerSupplierClearing.findMany({
            include: {
                customer: { select: { id: true, code: true, name: true } },
                supplier: { select: { id: true, code: true, name: true } },
                journalEntry: { select: { id: true, number: true, date: true, memo: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 100,
        });
        res.json(clearings);
    }
    catch (error) {
        console.error('Failed to load customer-supplier clearings:', error);
        res.status(500).json({ error: 'تعذر تحميل سجل المقاصات' });
    }
});
router.post('/customer-supplier-clearings', async (req, res) => {
    const customerId = typeof req.body?.customerId === 'string' ? req.body.customerId.trim() : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
    if (!customerId || (req.body?.notes !== undefined && typeof req.body.notes !== 'string') || notes.length > 500) {
        return res.status(400).json({ error: 'بيانات العميل أو ملاحظات المقاصة غير صالحة' });
    }
    try {
        const clearing = await prisma_1.prisma.$transaction(async (tx) => {
            const customer = await tx.customer.findUnique({
                where: { id: customerId },
                select: { id: true, name: true, currentBalance: true },
            });
            if (!customer)
                throw new customerSupplierClearing_1.ClearingNotFoundError('العميل غير موجود');
            const supplier = await tx.supplier.findUnique({
                where: { customerId },
                select: { id: true, name: true, currentBalance: true },
            });
            if (!supplier)
                throw new customerSupplierClearing_1.ClearingNotFoundError('لا يوجد مورد مرتبط بهذا العميل');
            const amount = (0, customerSupplierClearing_1.validateClearingAmount)(req.body?.amount, customer.currentBalance, supplier.currentBalance);
            const customerUpdate = await tx.customer.updateMany({
                where: { id: customer.id, currentBalance: { gte: amount } },
                data: { currentBalance: { decrement: amount } },
            });
            const supplierUpdate = await tx.supplier.updateMany({
                where: { id: supplier.id, currentBalance: { gte: amount } },
                data: { currentBalance: { decrement: amount } },
            });
            if (customerUpdate.count !== 1 || supplierUpdate.count !== 1) {
                throw new customerSupplierClearing_1.ClearingConflictError('تغير أحد الرصيدين أثناء تنفيذ المقاصة؛ أعد تحميل الحساب وحاول مجدداً');
            }
            const id = (0, crypto_1.randomUUID)();
            const referenceNumber = `CLR-${new Date().getFullYear()}-${id.slice(0, 12).toUpperCase()}`;
            const journalEntry = await (0, accounting_1.postJournalEntry)(tx, {
                journalCode: 'GEN',
                memo: `مقاصة بين العميل ${customer.name} والمورد ${supplier.name} - ${referenceNumber}`,
                referenceType: 'CustomerSupplierClearing',
                referenceId: id,
                branchId: req.user?.branchId || null,
                createdById: req.user?.id,
                lines: [
                    {
                        accountCode: '2000',
                        debit: amount,
                        label: `تخفيض مستحق المورد ${supplier.name}`,
                        partnerType: 'SUPPLIER',
                        partnerId: supplier.id,
                    },
                    {
                        accountCode: '1100',
                        credit: amount,
                        label: `تخفيض مديونية العميل ${customer.name}`,
                        partnerType: 'CUSTOMER',
                        partnerId: customer.id,
                    },
                ],
            });
            return tx.customerSupplierClearing.create({
                data: {
                    id,
                    referenceNumber,
                    customerId: customer.id,
                    supplierId: supplier.id,
                    amount,
                    notes: notes || null,
                    journalEntryId: journalEntry.id,
                    branchId: req.user?.branchId || null,
                    createdById: req.user?.id,
                },
                include: {
                    customer: { select: { id: true, code: true, name: true } },
                    supplier: { select: { id: true, code: true, name: true } },
                    journalEntry: { select: { id: true, number: true, date: true } },
                },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'CustomerSupplierClearing',
            entityId: clearing.id,
            details: `مقاصة ${clearing.amount.toFixed(2)} ج.م بين ${clearing.customer.name} و${clearing.supplier.name} (${clearing.referenceNumber})`,
            ipAddress: req.ip,
        });
        res.status(201).json(clearing);
    }
    catch (error) {
        if (error instanceof customerSupplierClearing_1.ClearingValidationError)
            return res.status(400).json({ error: error.message });
        if (error instanceof customerSupplierClearing_1.ClearingNotFoundError)
            return res.status(404).json({ error: error.message });
        if (error instanceof customerSupplierClearing_1.ClearingConflictError)
            return res.status(409).json({ error: error.message });
        console.error('Failed to create customer-supplier clearing:', error);
        return res.status(500).json({ error: 'تعذر تنفيذ المقاصة؛ لم تتغير الأرصدة' });
    }
});
router.get('/partners', async (_req, res) => {
    try {
        const [partners, movementTotals, approvedLines, distributions, cashboxes, banks] = await Promise.all([
            prisma_1.prisma.partner.findMany({
                include: {
                    movements: {
                        include: {
                            cashbox: { select: { id: true, name: true } },
                            bank: { select: { id: true, bankName: true } },
                        },
                        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
                        take: 50,
                    },
                    distributionLines: {
                        where: { distribution: { status: 'APPROVED' } },
                        include: { distribution: { select: { id: true, periodStart: true, periodEnd: true, status: true } } },
                        orderBy: { createdAt: 'desc' },
                        take: 50,
                    },
                },
                orderBy: { name: 'asc' },
            }),
            prisma_1.prisma.partnerMovement.groupBy({
                by: ['partnerId', 'type'],
                _sum: { amount: true },
            }),
            prisma_1.prisma.partnerProfitDistributionLine.findMany({
                where: { distribution: { status: 'APPROVED' } },
                select: { partnerId: true, amount: true, paidAmount: true },
            }),
            prisma_1.prisma.partnerProfitDistribution.findMany({
                include: {
                    lines: { include: { partner: { select: { id: true, name: true } } } },
                },
                orderBy: [{ periodStart: 'desc' }, { createdAt: 'desc' }],
                take: 30,
            }),
            prisma_1.prisma.cashbox.findMany({ where: { active: true }, select: { id: true, name: true, branchId: true }, orderBy: { name: 'asc' } }),
            prisma_1.prisma.bank.findMany({ where: { active: true }, select: { id: true, bankName: true }, orderBy: { bankName: 'asc' } }),
        ]);
        const totalsByPartner = new Map();
        for (const row of movementTotals) {
            const byType = totalsByPartner.get(row.partnerId) || new Map();
            byType.set(row.type, row._sum.amount || 0);
            totalsByPartner.set(row.partnerId, byType);
        }
        const profitDueByPartner = new Map();
        for (const line of approvedLines) {
            profitDueByPartner.set(line.partnerId, (profitDueByPartner.get(line.partnerId) || 0) + line.amount - line.paidAmount);
        }
        const roundMoney = (amount) => Math.round((amount + Number.EPSILON) * 100) / 100;
        res.json({
            partners: partners.map((partner) => {
                const totals = totalsByPartner.get(partner.id) || new Map();
                return {
                    ...partner,
                    capitalBalance: roundMoney((totals.get('CAPITAL_IN') || 0) - (totals.get('CAPITAL_WITHDRAWAL') || 0)),
                    loanPayableBalance: roundMoney((totals.get('LOAN_FROM_PARTNER') || 0) - (totals.get('LOAN_REPAYMENT_TO_PARTNER') || 0)),
                    loanReceivableBalance: roundMoney((totals.get('LOAN_TO_PARTNER') || 0) - (totals.get('LOAN_REPAYMENT_FROM_PARTNER') || 0)),
                    profitDue: roundMoney(profitDueByPartner.get(partner.id) || 0),
                };
            }),
            distributions,
            options: { cashboxes, banks },
        });
    }
    catch (error) {
        console.error('Failed to load partner accounts:', error);
        res.status(500).json({ error: 'تعذر تحميل حسابات الشركاء' });
    }
});
router.post('/partners', async (req, res) => {
    const { name, sharePercent, notes } = req.body || {};
    const share = Number(sharePercent);
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 120
        || !Number.isFinite(share) || share < 0 || share > 100
        || (notes !== undefined && notes !== null && typeof notes !== 'string')) {
        return res.status(400).json({ error: 'أدخل اسم الشريك ونسبة ملكية بين 0 و100%' });
    }
    try {
        const partner = await prisma_1.prisma.partner.create({
            data: { name: name.trim(), sharePercent: share, notes: typeof notes === 'string' ? notes.trim() || null : null },
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'Partner',
            entityId: partner.id,
            details: `إضافة الشريك ${partner.name} بنسبة ${partner.sharePercent}%`,
            ipAddress: req.ip,
        });
        res.status(201).json(partner);
    }
    catch (error) {
        console.error('Failed to create partner:', error);
        res.status(500).json({ error: 'تعذر إضافة الشريك' });
    }
});
router.patch('/partners/:id', async (req, res) => {
    const { name, sharePercent, notes, active } = req.body || {};
    const share = Number(sharePercent);
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 120
        || !Number.isFinite(share) || share < 0 || share > 100
        || typeof active !== 'boolean'
        || (notes !== undefined && notes !== null && typeof notes !== 'string')) {
        return res.status(400).json({ error: 'بيانات الشريك أو نسبة الملكية غير صالحة' });
    }
    try {
        const partner = await prisma_1.prisma.partner.update({
            where: { id: req.params.id },
            data: { name: name.trim(), sharePercent: share, active, notes: typeof notes === 'string' ? notes.trim() || null : null },
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'UPDATE',
            entity: 'Partner',
            entityId: partner.id,
            details: `تحديث بيانات الشريك ${partner.name}؛ النسبة ${partner.sharePercent}%`,
            ipAddress: req.ip,
        });
        res.json(partner);
    }
    catch (error) {
        if (error.code === 'P2025')
            return res.status(404).json({ error: 'الشريك غير موجود' });
        console.error('Failed to update partner:', error);
        res.status(500).json({ error: 'تعذر تحديث بيانات الشريك' });
    }
});
router.post('/partners/:id/movements', async (req, res) => {
    const body = req.body || {};
    const amount = Math.round(Number(body.amount) * 100) / 100;
    const date = body.date ? parseDate(body.date) : new Date();
    if (!partnerMovementTypes.has(body.type)
        || !Number.isFinite(amount) || amount <= 0
        || !['CASH', 'BANK'].includes(body.paymentMethod)
        || (body.paymentMethod === 'CASH' && (typeof body.cashboxId !== 'string' || !body.cashboxId))
        || (body.paymentMethod === 'BANK' && (typeof body.bankId !== 'string' || !body.bankId))
        || (body.description !== undefined && body.description !== null && typeof body.description !== 'string')
        || !date) {
        return res.status(400).json({ error: 'بيانات حركة الشريك أو طريقة الدفع غير صالحة' });
    }
    try {
        const movement = await prisma_1.prisma.$transaction(async (tx) => {
            const partner = await tx.partner.findFirst({ where: { id: req.params.id, active: true } });
            if (!partner)
                throw new Error('الشريك غير موجود أو غير نشط');
            if (['CAPITAL_WITHDRAWAL', 'LOAN_REPAYMENT_TO_PARTNER', 'LOAN_REPAYMENT_FROM_PARTNER'].includes(body.type)) {
                const previousMovements = await tx.partnerMovement.findMany({
                    where: { partnerId: partner.id },
                    select: { type: true, amount: true },
                });
                const total = (type) => previousMovements
                    .filter((record) => record.type === type)
                    .reduce((sum, record) => sum + record.amount, 0);
                const available = body.type === 'CAPITAL_WITHDRAWAL'
                    ? total('CAPITAL_IN') - total('CAPITAL_WITHDRAWAL')
                    : body.type === 'LOAN_REPAYMENT_TO_PARTNER'
                        ? total('LOAN_FROM_PARTNER') - total('LOAN_REPAYMENT_TO_PARTNER')
                        : total('LOAN_TO_PARTNER') - total('LOAN_REPAYMENT_FROM_PARTNER');
                if (amount > Math.round((available + Number.EPSILON) * 100) / 100) {
                    throw new Error('المبلغ يتجاوز رصيد رأس المال أو القرض القائم للشريك');
                }
            }
            return createPartnerMovement(tx, {
                partnerId: partner.id,
                type: body.type,
                amount,
                paymentMethod: body.paymentMethod,
                cashboxId: body.cashboxId,
                bankId: body.bankId,
                date,
                description: typeof body.description === 'string' ? body.description.trim() : null,
                createdById: req.user?.id,
                branchId: req.user?.branchId,
                userRole: req.user?.role,
            });
        }, { isolationLevel: 'Serializable' });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'PartnerMovement',
            entityId: movement.id,
            details: `تسجيل حركة ${movement.type} للشريك بمبلغ ${movement.amount} ج.م`,
            ipAddress: req.ip,
        });
        res.status(201).json(movement);
    }
    catch (error) {
        if (error.code === 'P2034') {
            return res.status(409).json({ error: 'تعارضت الحركة مع تحديث آخر؛ أعد المحاولة' });
        }
        res.status(400).json({ error: error.message || 'تعذر تسجيل حركة الشريك' });
    }
});
router.post('/partners/distributions', async (req, res) => {
    const body = req.body || {};
    const periodStart = parseDate(body.periodStart);
    const periodEnd = parseDate(body.periodEnd, true);
    const profitAmount = Math.round(Number(body.profitAmount) * 100) / 100;
    if (!periodStart || !periodEnd || periodStart > periodEnd
        || !Number.isFinite(profitAmount) || profitAmount <= 0
        || (body.notes !== undefined && body.notes !== null && typeof body.notes !== 'string')) {
        return res.status(400).json({ error: 'حدد فترة صحيحة ومبلغ أرباح موجبًا للتوزيع' });
    }
    try {
        const distribution = await prisma_1.prisma.$transaction(async (tx) => {
            const partners = await tx.partner.findMany({
                where: { active: true },
                select: { id: true, sharePercent: true },
                orderBy: { name: 'asc' },
            });
            const allocations = (0, partnerProfitAllocation_1.allocatePartnerProfit)(profitAmount, partners);
            return tx.partnerProfitDistribution.create({
                data: {
                    periodStart,
                    periodEnd,
                    profitAmount,
                    notes: typeof body.notes === 'string' ? body.notes.trim() || null : null,
                    createdById: req.user?.id,
                    lines: {
                        create: allocations.map((allocation) => ({
                            partnerId: allocation.partnerId,
                            sharePercent: allocation.sharePercent,
                            amount: allocation.amount,
                        })),
                    },
                },
                include: { lines: { include: { partner: { select: { id: true, name: true } } } } },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CREATE',
            entity: 'PartnerProfitDistribution',
            entityId: distribution.id,
            details: `إنشاء مسودة توزيع أرباح بقيمة ${distribution.profitAmount} ج.م`,
            ipAddress: req.ip,
        });
        res.status(201).json(distribution);
    }
    catch (error) {
        if (error.code === 'P2002')
            return res.status(409).json({ error: 'يوجد توزيع مسجل لهذه الفترة بالفعل' });
        res.status(400).json({ error: error.message || 'تعذر إعداد توزيع الأرباح' });
    }
});
router.post('/partners/distributions/:id/approve', async (req, res) => {
    try {
        const distribution = await prisma_1.prisma.$transaction(async (tx) => {
            const record = await tx.partnerProfitDistribution.findUnique({
                where: { id: req.params.id },
                include: { lines: { include: { partner: { select: { id: true, name: true } } } } },
            });
            if (!record || record.status !== 'DRAFT')
                throw new Error('مسودة توزيع الأرباح غير موجودة أو سبق اعتمادها');
            const claimed = await tx.partnerProfitDistribution.updateMany({
                where: { id: record.id, status: 'DRAFT' },
                data: { status: 'APPROVED', approvedAt: new Date(), approvedById: req.user?.id },
            });
            if (claimed.count !== 1)
                throw new Error('تم اعتماد التوزيع من مستخدم آخر');
            await (0, accounting_1.postJournalEntry)(tx, {
                journalCode: 'GEN',
                memo: `اعتماد توزيع أرباح الشركاء للفترة ${record.periodStart.toLocaleDateString('ar-EG')} - ${record.periodEnd.toLocaleDateString('ar-EG')}`,
                referenceType: 'PartnerProfitDistribution',
                referenceId: record.id,
                createdById: req.user?.id,
                lines: [
                    { accountCode: '3020', debit: record.profitAmount, label: 'أرباح محتجزة معتمدة للتوزيع' },
                    ...record.lines.map((line) => ({
                        accountCode: '2010',
                        credit: line.amount,
                        label: `مستحق توزيع أرباح للشريك ${line.partner.name}`,
                        partnerType: 'PARTNER',
                        partnerId: line.partnerId,
                    })),
                ],
            });
            return tx.partnerProfitDistribution.findUnique({
                where: { id: record.id },
                include: { lines: { include: { partner: { select: { id: true, name: true } } } } },
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'APPROVE',
            entity: 'PartnerProfitDistribution',
            entityId: distribution?.id,
            details: `اعتماد توزيع أرباح بقيمة ${distribution?.profitAmount} ج.م`,
            ipAddress: req.ip,
        });
        res.json(distribution);
    }
    catch (error) {
        res.status(400).json({ error: error.message || 'تعذر اعتماد توزيع الأرباح' });
    }
});
router.post('/partners/distributions/:id/cancel', async (req, res) => {
    try {
        const cancelled = await prisma_1.prisma.partnerProfitDistribution.updateMany({
            where: { id: req.params.id, status: 'DRAFT' },
            data: { status: 'CANCELLED' },
        });
        if (cancelled.count !== 1)
            return res.status(409).json({ error: 'لا يمكن إلغاء التوزيع؛ يجب أن يكون مسودة' });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'CANCEL',
            entity: 'PartnerProfitDistribution',
            entityId: req.params.id,
            details: 'إلغاء مسودة توزيع أرباح الشركاء',
            ipAddress: req.ip,
        });
        res.json({ success: true });
    }
    catch (error) {
        console.error('Failed to cancel partner distribution:', error);
        res.status(500).json({ error: 'تعذر إلغاء مسودة التوزيع' });
    }
});
router.post('/partners/distribution-lines/:id/payout', async (req, res) => {
    const body = req.body || {};
    const amount = Math.round(Number(body.amount) * 100) / 100;
    const date = body.date ? parseDate(body.date) : new Date();
    if (!Number.isFinite(amount) || amount <= 0
        || !['CASH', 'BANK'].includes(body.paymentMethod)
        || (body.paymentMethod === 'CASH' && (typeof body.cashboxId !== 'string' || !body.cashboxId))
        || (body.paymentMethod === 'BANK' && (typeof body.bankId !== 'string' || !body.bankId))
        || !date) {
        return res.status(400).json({ error: 'بيانات صرف نصيب الشريك غير صالحة' });
    }
    try {
        const movement = await prisma_1.prisma.$transaction(async (tx) => {
            const line = await tx.partnerProfitDistributionLine.findUnique({
                where: { id: req.params.id },
                include: { distribution: true, partner: { select: { id: true } } },
            });
            if (!line || line.distribution.status !== 'APPROVED')
                throw new Error('نصيب الأرباح غير موجود أو لم يعتمد بعد');
            const remaining = Math.round((line.amount - line.paidAmount + Number.EPSILON) * 100) / 100;
            if (amount > remaining)
                throw new Error('مبلغ الصرف يتجاوز المتبقي من نصيب الشريك');
            const updatedLine = await tx.partnerProfitDistributionLine.updateMany({
                where: { id: line.id, paidAmount: { equals: line.paidAmount } },
                data: { paidAmount: { increment: amount } },
            });
            if (updatedLine.count !== 1)
                throw new Error('تم تحديث نصيب الأرباح من مستخدم آخر');
            return createPartnerMovement(tx, {
                partnerId: line.partnerId,
                type: 'PROFIT_PAYOUT',
                amount,
                paymentMethod: body.paymentMethod,
                cashboxId: body.cashboxId,
                bankId: body.bankId,
                date,
                description: `صرف نصيب أرباح التوزيع ${line.distribution.periodStart.toLocaleDateString('ar-EG')}`,
                distributionLineId: line.id,
                createdById: req.user?.id,
                branchId: req.user?.branchId,
                userRole: req.user?.role,
            });
        });
        await (0, audit_1.logAudit)({
            userId: req.user?.id,
            action: 'PAYOUT',
            entity: 'PartnerMovement',
            entityId: movement.id,
            details: `صرف ${movement.amount} ج.م من أرباح الشريك`,
            ipAddress: req.ip,
        });
        res.status(201).json(movement);
    }
    catch (error) {
        res.status(400).json({ error: error.message || 'تعذر صرف نصيب الأرباح' });
    }
});
router.get('/accounts', async (_req, res) => {
    try {
        const accounts = await prisma_1.prisma.account.findMany({
            orderBy: { code: 'asc' },
            include: { _count: { select: { journalLines: true } } },
        });
        res.json(accounts);
    }
    catch (error) {
        console.error('Failed to load chart of accounts:', error);
        res.status(500).json({ error: 'تعذر تحميل دليل الحسابات' });
    }
});
router.post('/accounts', async (req, res) => {
    try {
        const { code, nameAr, nameEn, type } = req.body || {};
        if (typeof code !== 'string' || !/^[0-9.]{2,20}$/.test(code.trim())
            || typeof nameAr !== 'string' || !nameAr.trim()
            || typeof type !== 'string' || !accountTypes.has(type)
            || (nameEn !== undefined && nameEn !== null && typeof nameEn !== 'string')) {
            return res.status(400).json({ error: 'أدخل رقم الحساب واسمه ونوعه بشكل صحيح' });
        }
        const account = await prisma_1.prisma.account.create({
            data: {
                code: code.trim(),
                nameAr: nameAr.trim(),
                nameEn: typeof nameEn === 'string' && nameEn.trim() ? nameEn.trim() : null,
                type,
            },
        });
        await (0, audit_1.logAudit)({ action: 'CREATE', entity: 'Account', entityId: account.id, details: `إضافة الحساب ${account.code} - ${account.nameAr}` });
        res.status(201).json(account);
    }
    catch (error) {
        if (error.code === 'P2002')
            return res.status(409).json({ error: 'رقم الحساب مستخدم من قبل' });
        console.error('Failed to create account:', error);
        res.status(500).json({ error: 'تعذر إنشاء الحساب' });
    }
});
router.patch('/accounts/:id', async (req, res) => {
    try {
        const { active } = req.body || {};
        if (typeof active !== 'boolean')
            return res.status(400).json({ error: 'حالة الحساب غير صالحة' });
        const account = await prisma_1.prisma.account.findUnique({ where: { id: req.params.id } });
        if (!account)
            return res.status(404).json({ error: 'الحساب غير موجود' });
        if (account.isSystem && !active)
            return res.status(400).json({ error: 'لا يمكن تعطيل حساب نظام أساسي' });
        const updated = await prisma_1.prisma.account.update({ where: { id: account.id }, data: { active } });
        await (0, audit_1.logAudit)({ action: 'UPDATE', entity: 'Account', entityId: account.id, details: `${active ? 'تفعيل' : 'تعطيل'} الحساب ${account.code}` });
        res.json(updated);
    }
    catch (error) {
        console.error('Failed to update account:', error);
        res.status(500).json({ error: 'تعذر تحديث الحساب' });
    }
});
router.get('/journals', async (_req, res) => {
    try {
        res.json(await prisma_1.prisma.accountingJournal.findMany({ where: { active: true }, orderBy: { code: 'asc' } }));
    }
    catch (error) {
        console.error('Failed to load accounting journals:', error);
        res.status(500).json({ error: 'تعذر تحميل دفاتر اليومية' });
    }
});
router.get('/entries', async (req, res) => {
    try {
        const from = parseDate(req.query.from);
        const to = parseDate(req.query.to, true);
        if (from === null || to === null)
            return res.status(400).json({ error: 'نطاق التاريخ غير صالح' });
        const take = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
        const entries = await prisma_1.prisma.journalEntry.findMany({
            where: {
                status: 'POSTED',
                ...(req.query.journalId ? { journalId: String(req.query.journalId) } : {}),
                ...(from || to ? { date: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
                ...(req.query.accountId ? { lines: { some: { accountId: String(req.query.accountId) } } } : {}),
            },
            include: { journal: true, lines: { include: { account: true } } },
            orderBy: [{ date: 'desc' }, { number: 'desc' }],
            take,
        });
        res.json(entries);
    }
    catch (error) {
        console.error('Failed to load journal entries:', error);
        res.status(500).json({ error: 'تعذر تحميل القيود اليومية' });
    }
});
router.get('/ledger/:accountId', async (req, res) => {
    try {
        const account = await prisma_1.prisma.account.findUnique({ where: { id: req.params.accountId } });
        if (!account)
            return res.status(404).json({ error: 'الحساب غير موجود' });
        const lines = await prisma_1.prisma.journalEntryLine.findMany({
            where: { accountId: account.id, entry: { status: 'POSTED' } },
            include: { entry: { include: { journal: true } } },
            orderBy: [{ entry: { date: 'asc' } }, { createdAt: 'asc' }],
            take: 1000,
        });
        let balance = 0;
        const ledger = lines.map((line) => {
            balance += line.debit - line.credit;
            return { ...line, balance: Math.round(balance * 100) / 100 };
        });
        res.json({ account, lines: ledger });
    }
    catch (error) {
        console.error('Failed to load account ledger:', error);
        res.status(500).json({ error: 'تعذر تحميل كشف الحساب' });
    }
});
router.get('/trial-balance', async (req, res) => {
    try {
        const from = parseDate(req.query.from);
        const to = parseDate(req.query.to, true);
        if (from === null || to === null)
            return res.status(400).json({ error: 'نطاق التاريخ غير صالح' });
        const accounts = await prisma_1.prisma.account.findMany({ orderBy: { code: 'asc' } });
        const lines = await prisma_1.prisma.journalEntryLine.findMany({
            where: {
                entry: {
                    status: 'POSTED',
                    ...(to ? { date: { lte: to } } : {}),
                },
            },
            select: { accountId: true, debit: true, credit: true, entry: { select: { date: true } } },
        });
        const balances = new Map();
        for (const line of lines) {
            const balance = balances.get(line.accountId) || { opening: 0, debit: 0, credit: 0 };
            const isOpening = from ? line.entry.date < from : false;
            if (isOpening) {
                balance.opening += line.debit - line.credit;
            }
            else {
                balance.debit += line.debit;
                balance.credit += line.credit;
            }
            balances.set(line.accountId, balance);
        }
        const rows = accounts.map((account) => {
            const balance = balances.get(account.id) || { opening: 0, debit: 0, credit: 0 };
            const closing = balance.opening + balance.debit - balance.credit;
            return {
                account,
                openingDebit: Math.max(balance.opening, 0),
                openingCredit: Math.max(-balance.opening, 0),
                debit: balance.debit,
                credit: balance.credit,
                closingDebit: Math.max(closing, 0),
                closingCredit: Math.max(-closing, 0),
            };
        });
        res.json({
            rows,
            totals: rows.reduce((totals, row) => ({
                debit: totals.debit + row.debit,
                credit: totals.credit + row.credit,
                closingDebit: totals.closingDebit + row.closingDebit,
                closingCredit: totals.closingCredit + row.closingCredit,
            }), { debit: 0, credit: 0, closingDebit: 0, closingCredit: 0 }),
        });
    }
    catch (error) {
        console.error('Failed to calculate trial balance:', error);
        res.status(500).json({ error: 'تعذر إعداد ميزان المراجعة' });
    }
});
router.post('/entries', async (req, res) => {
    try {
        const { journalCode, memo, date, branchId, lines } = req.body || {};
        if (typeof journalCode !== 'string' || typeof memo !== 'string'
            || !Array.isArray(lines) || lines.some((line) => !line || typeof line.accountCode !== 'string')
            || (branchId !== undefined && branchId !== null && typeof branchId !== 'string')) {
            return res.status(400).json({ error: 'بيانات القيد غير مكتملة أو غير صالحة' });
        }
        const entryDate = date === undefined ? new Date() : new Date(date);
        if (!Number.isFinite(entryDate.getTime()))
            return res.status(400).json({ error: 'تاريخ القيد غير صالح' });
        const entry = await prisma_1.prisma.$transaction((tx) => (0, accounting_1.postJournalEntry)(tx, {
            journalCode,
            memo,
            date: entryDate,
            branchId: branchId || null,
            createdById: req.user?.id || null,
            lines,
        }));
        await (0, audit_1.logAudit)({ action: 'POST', entity: 'JournalEntry', entityId: entry.id, details: `ترحيل القيد ${entry.number}` });
        res.status(201).json(entry);
    }
    catch (error) {
        console.error('Failed to post manual journal entry:', error);
        res.status(400).json({ error: error.message || 'تعذر ترحيل القيد' });
    }
});
router.post('/entries/:id/reverse', async (req, res) => {
    try {
        const original = await prisma_1.prisma.journalEntry.findUnique({
            where: { id: req.params.id },
            include: { journal: true, lines: { include: { account: true } } },
        });
        if (!original || original.status !== 'POSTED')
            return res.status(404).json({ error: 'القيد المرحل غير موجود' });
        const reversal = await prisma_1.prisma.$transaction((tx) => (0, accounting_1.postJournalEntry)(tx, {
            journalCode: original.journal.code,
            memo: `عكس القيد ${original.number}`,
            referenceType: 'REVERSAL',
            referenceId: original.id,
            branchId: original.branchId,
            createdById: req.user?.id || null,
            lines: original.lines.map((line) => ({
                accountCode: line.account.code,
                debit: line.credit,
                credit: line.debit,
                label: `عكس: ${line.label || original.memo}`,
                partnerType: line.partnerType || undefined,
                partnerId: line.partnerId || undefined,
            })),
        }));
        await (0, audit_1.logAudit)({ action: 'REVERSE', entity: 'JournalEntry', entityId: original.id, details: `إنشاء قيد عكسي ${reversal.number} للقيد ${original.number}` });
        res.status(201).json(reversal);
    }
    catch (error) {
        console.error('Failed to reverse journal entry:', error);
        res.status(400).json({ error: error.message || 'تعذر إنشاء القيد العكسي' });
    }
});
exports.default = router;
