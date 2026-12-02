"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = require("../lib/prisma");
const branchScope_1 = require("../services/branchScope");
const router = (0, express_1.Router)();
router.get('/suggestions', async (req, res) => {
    try {
        const q = String(req.query.q || '').trim();
        if (!q)
            return res.json({ suggestions: [] });
        const [customers, suppliers, employees, vehicles, items, categories, units, warehouses, jobCards, salesInvoices, purchaseInvoices, cashTransactions] = await Promise.all([
            prisma_1.prisma.customer.findMany({
                where: { OR: [{ name: { contains: q } }, { code: { contains: q } }, { phone: { contains: q } }, { mobile: { contains: q } }, { email: { contains: q } }, { address: { contains: q } }, { taxNumber: { contains: q } }, { notes: { contains: q } }] },
                take: 8,
            }),
            prisma_1.prisma.supplier.findMany({
                where: { OR: [{ name: { contains: q } }, { company: { contains: q } }, { code: { contains: q } }, { phone: { contains: q } }, { mobile: { contains: q } }, { email: { contains: q } }, { address: { contains: q } }, { taxNumber: { contains: q } }, { notes: { contains: q } }] },
                take: 8,
            }),
            prisma_1.prisma.employee.findMany({
                where: { ...(req.authenticatedRole === 'admin' ? {} : { branchId: req.user?.branchId || '__NO_ASSIGNED_BRANCH__' }), OR: [{ name: { contains: q } }, { code: { contains: q } }, { phone: { contains: q } }, { email: { contains: q } }, { department: { contains: q } }] },
                include: { job: true },
                take: 8,
            }),
            prisma_1.prisma.vehicle.findMany({
                where: { OR: [{ plateNumber: { contains: q } }, { vin: { contains: q } }, { make: { contains: q } }, { model: { contains: q } }, { color: { contains: q } }, { engineType: { contains: q } }, { engineNumber: { contains: q } }, { notes: { contains: q } }] },
                include: { customer: true },
                take: 8,
            }),
            prisma_1.prisma.item.findMany({
                where: { OR: [{ nameAr: { contains: q } }, { nameEn: { contains: q } }, { sku: { contains: q } }, { barcode: { contains: q } }, { partNumber: { contains: q } }, { manufacturer: { contains: q } }, { countryOfOrigin: { contains: q } }, { defaultLocation: { contains: q } }] },
                take: 8,
            }),
            prisma_1.prisma.itemCategory.findMany({
                where: { OR: [{ name: { contains: q } }, { description: { contains: q } }] },
                take: 8,
            }),
            prisma_1.prisma.unit.findMany({ where: { OR: [{ name: { contains: q } }, { symbol: { contains: q } }] }, take: 8 }),
            prisma_1.prisma.warehouse.findMany({
                where: { ...(req.authenticatedRole === 'admin' ? {} : (0, branchScope_1.branchWhere)(req)), OR: [{ code: { contains: q } }, { name: { contains: q } }, { location: { contains: q } }] },
                take: 8,
            }),
            prisma_1.prisma.repairOrder.findMany({
                where: { ...(0, branchScope_1.branchWhere)(req), OR: [{ orderNumber: { contains: q } }, { customerComplaint: { contains: q } }, { intakeNotes: { contains: q } }, { notes: { contains: q } }] },
                take: 8,
            }),
            prisma_1.prisma.salesInvoice.findMany({
                where: { ...(0, branchScope_1.branchWhere)(req), OR: [{ invoiceNumber: { contains: q } }, { notes: { contains: q } }, { status: { contains: q } }] },
                take: 8,
            }),
            prisma_1.prisma.purchaseInvoice.findMany({
                where: { ...(0, branchScope_1.branchWhere)(req), OR: [{ invoiceNumber: { contains: q } }, { supplierInvoiceNumber: { contains: q } }, { notes: { contains: q } }, { status: { contains: q } }] },
                take: 8,
            }),
            prisma_1.prisma.cashTransaction.findMany({
                where: { ...(req.authenticatedRole === 'admin' ? {} : { cashbox: (0, branchScope_1.branchWhere)(req) }), OR: [{ partyName: { contains: q } }, { description: { contains: q } }, { referenceId: { contains: q } }, { referenceType: { contains: q } }] },
                take: 8,
            }),
        ]);
        const matches = (value) => typeof value === 'string' && value.toLocaleLowerCase().includes(q.toLocaleLowerCase());
        const suggestions = [];
        const add = (label, values) => {
            values.forEach((value) => {
                if (matches(value))
                    suggestions.push({ value: String(value).trim(), label });
            });
        };
        customers.forEach((row) => add(`عميل: ${row.name}`, [row.name, row.code, row.phone, row.mobile, row.email, row.address, row.taxNumber, row.notes]));
        suppliers.forEach((row) => add(`مورد: ${row.name}`, [row.name, row.company, row.code, row.phone, row.mobile, row.email, row.address, row.taxNumber, row.notes]));
        employees.forEach((row) => add(`موظف: ${row.name}`, [row.name, row.code, row.phone, row.email, row.department, row.job.name]));
        vehicles.forEach((row) => add(`سيارة: ${row.plateNumber} · ${row.make} ${row.model}`, [row.plateNumber, row.vin, row.make, row.model, String(row.year), row.color, row.engineType, row.engineNumber, row.notes]));
        items.forEach((row) => add(`صنف: ${row.nameAr}`, [row.nameAr, row.nameEn, row.sku, row.barcode, row.partNumber, row.manufacturer, row.countryOfOrigin, row.defaultLocation]));
        categories.forEach((row) => add(`تصنيف: ${row.name}`, [row.name, row.description]));
        units.forEach((row) => add(`وحدة: ${row.name}`, [row.name, row.symbol]));
        warehouses.forEach((row) => add(`مخزن: ${row.name}`, [row.code, row.name, row.location]));
        jobCards.forEach((row) => add(`أمر إصلاح: ${row.orderNumber}`, [row.orderNumber, row.customerComplaint, row.intakeNotes, row.notes]));
        salesInvoices.forEach((row) => add(`${row.invoiceType === 'QUOTATION' ? 'عرض سعر' : 'فاتورة مبيعات'}: ${row.invoiceNumber}`, [row.invoiceNumber, row.notes, row.status]));
        purchaseInvoices.forEach((row) => add(`فاتورة مشتريات: ${row.invoiceNumber}`, [row.invoiceNumber, row.supplierInvoiceNumber, row.notes, row.status]));
        cashTransactions.forEach((row) => add(`سند: ${row.partyName || row.referenceId || row.id}`, [row.partyName, row.description, row.referenceId, row.referenceType]));
        const seen = new Set();
        const unique = suggestions.filter((suggestion) => {
            const key = suggestion.value.toLocaleLowerCase();
            if (!key || seen.has(key))
                return false;
            seen.add(key);
            return true;
        });
        res.json({ suggestions: unique.slice(0, 40) });
    }
    catch (error) {
        console.error('Failed to load smart search suggestions:', error);
        res.status(500).json({ error: 'تعذر تحميل اقتراحات البحث' });
    }
});
router.get('/', async (req, res) => {
    try {
        const q = String(req.query.q || '').trim();
        if (!q) {
            return res.json({
                vehicles: [],
                customers: [],
                items: [],
                jobCards: [],
                invoices: [],
                suppliers: [],
            });
        }
        const [vehicles, customers, items, jobCards, invoices, suppliers] = await Promise.all([
            prisma_1.prisma.vehicle.findMany({
                where: {
                    OR: [
                        { plateNumber: { contains: q } },
                        { vin: { contains: q } },
                        { make: { contains: q } },
                        { model: { contains: q } },
                        { color: { contains: q } },
                        { engineNumber: { contains: q } },
                        { notes: { contains: q } },
                    ],
                },
                include: {
                    customer: true,
                    repairOrders: { take: 3, orderBy: { createdAt: 'desc' } },
                    salesInvoices: { take: 3, orderBy: { date: 'desc' } },
                },
                take: 5,
            }),
            prisma_1.prisma.customer.findMany({
                where: {
                    OR: [
                        { name: { contains: q } },
                        { phone: { contains: q } },
                        { mobile: { contains: q } },
                        { code: { contains: q } },
                        { email: { contains: q } },
                        { address: { contains: q } },
                        { taxNumber: { contains: q } },
                    ],
                },
                include: { vehicles: true },
                take: 5,
            }),
            prisma_1.prisma.item.findMany({
                where: {
                    OR: [
                        { nameAr: { contains: q } },
                        { nameEn: { contains: q } },
                        { sku: { contains: q } },
                        { barcode: { contains: q } },
                        { partNumber: { contains: q } },
                        { manufacturer: { contains: q } },
                        { countryOfOrigin: { contains: q } },
                        { defaultLocation: { contains: q } },
                    ],
                },
                include: {
                    stockBalances: {
                        include: { warehouse: true },
                        where: req.authenticatedRole === 'admin' ? undefined : { warehouse: (0, branchScope_1.branchWhere)(req) },
                    },
                },
                take: 5,
            }),
            prisma_1.prisma.repairOrder.findMany({
                where: {
                    ...(0, branchScope_1.branchWhere)(req),
                    OR: [
                        { orderNumber: { contains: q } },
                        { customerComplaint: { contains: q } },
                        { notes: { contains: q } },
                        { intakeNotes: { contains: q } },
                    ],
                },
                include: { customer: true, vehicle: true },
                take: 5,
            }),
            prisma_1.prisma.salesInvoice.findMany({
                where: { ...(0, branchScope_1.branchWhere)(req), OR: [{ invoiceNumber: { contains: q } }, { notes: { contains: q } }, { status: { contains: q } }] },
                include: { customer: true, vehicle: true },
                take: 5,
            }),
            prisma_1.prisma.supplier.findMany({
                where: {
                    OR: [
                        { name: { contains: q } },
                        { company: { contains: q } },
                        { code: { contains: q } },
                        { phone: { contains: q } },
                        { mobile: { contains: q } },
                        { email: { contains: q } },
                        { address: { contains: q } },
                        { taxNumber: { contains: q } },
                    ],
                },
                take: 5,
            }),
        ]);
        res.json({
            vehicles,
            customers,
            items: items.map((item) => ({
                ...item,
                totalQuantity: item.stockBalances.reduce((sum, balance) => sum + balance.quantity, 0),
            })),
            jobCards,
            invoices,
            suppliers,
        });
    }
    catch (error) {
        console.error('Failed to search records:', error);
        res.status(500).json({ error: 'تعذر تنفيذ البحث' });
    }
});
exports.default = router;
