"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = require("../lib/prisma");
const profitCalculations_1 = require("../services/profitCalculations");
const router = (0, express_1.Router)();
router.get('/summary', async (req, res) => {
    try {
        const requestedPeriod = typeof req.query.period === 'string' ? req.query.period : 'month';
        const period = ['day', 'week', 'month', 'year'].includes(requestedPeriod) ? requestedPeriod : 'month';
        const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
        const endDate = new Date();
        let startDate;
        if (period === 'day') {
            startDate = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
        }
        else if (period === 'week') {
            startDate = new Date(endDate);
            startDate.setDate(endDate.getDate() - 7);
        }
        else if (period === 'year') {
            startDate = new Date(endDate.getFullYear(), 0, 1);
        }
        else {
            startDate = new Date(endDate.getFullYear(), endDate.getMonth(), 1);
        }
        const dateRange = { gte: startDate, lte: endDate };
        const salesInvoices = await prisma_1.prisma.salesInvoice.findMany({
            where: {
                date: dateRange,
                status: { in: ['PAID', 'PARTIALLY_PAID', 'POSTED', 'RETURNED'] },
                invoiceType: { not: 'QUOTATION' },
                ...(branchId ? { branchId } : {}),
            },
            include: {
                items: {
                    select: { itemType: true, quantity: true, total: true, costPrice: true },
                },
            },
        });
        const [salesReturns, commissions, revenues, expenses] = await Promise.all([
            prisma_1.prisma.salesReturn.findMany({
                where: {
                    date: dateRange,
                    status: 'POSTED',
                    ...(branchId ? { salesInvoice: { branchId } } : {}),
                },
                include: {
                    items: { select: { quantity: true, costPrice: true, costPriceIsEstimated: true } },
                },
            }),
            prisma_1.prisma.commission.findMany({
                where: {
                    createdAt: dateRange,
                    ...(branchId ? { repairOrder: { branchId } } : {}),
                },
                select: { amount: true },
            }),
            prisma_1.prisma.revenue.findMany({ where: { date: dateRange }, select: { amount: true } }),
            prisma_1.prisma.expense.findMany({
                where: { date: dateRange },
                include: { category: true },
            }),
        ]);
        const totals = (0, profitCalculations_1.calculateProfitTotals)({ invoices: salesInvoices, returns: salesReturns, commissions, expenses, revenues });
        const expensesByCategory = {};
        for (const expense of expenses) {
            const category = expense.category?.name || 'مصروفات عامة';
            expensesByCategory[category] = (expensesByCategory[category] || 0) + expense.amount;
        }
        const warnings = [];
        if (totals.historicalReturnEstimate) {
            warnings.push('تتضمن الفترة مرتجعات قديمة لا تحفظ تكلفة البيع أو الخصم والضريبة الأصلية؛ عولجت كتقديرات.');
        }
        if (branchId) {
            warnings.push('المصروفات والإيرادات الإضافية غير موزعة حسب الفرع في البيانات الحالية، لذلك تشمل إجمالي الفروع.');
        }
        res.json({
            period,
            startDate,
            endDate,
            totalIncome: totals.totalIncome,
            parts: totals.parts,
            workshop: totals.workshop,
            expenses: {
                total: totals.expenses,
                byCategory: Object.entries(expensesByCategory).map(([name, amount]) => ({ name, amount })),
            },
            revenues: { total: totals.revenues },
            salesReturns: {
                salesDeducted: totals.returnedSales,
                costRestored: totals.returnedPartsCost,
            },
            grossProfit: totals.grossProfit,
            netProfit: totals.netProfit,
            profitMargin: totals.profitMargin,
            warnings,
        });
    }
    catch (error) {
        console.error('Failed to calculate profit and loss summary:', error);
        res.status(500).json({ error: 'تعذر حساب تقرير الأرباح والخسائر' });
    }
});
exports.default = router;
