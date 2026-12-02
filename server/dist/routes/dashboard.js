"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = require("../lib/prisma");
const profitCalculations_1 = require("../services/profitCalculations");
const costDataAccess_1 = require("../services/costDataAccess");
const router = (0, express_1.Router)();
router.get('/stats', async (req, res) => {
    try {
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        // 1. Sales today
        const salesToday = await prisma_1.prisma.salesInvoice.aggregate({
            _sum: { grandTotal: true },
            _count: { id: true },
            where: {
                date: { gte: startOfToday },
                status: { in: ['PAID', 'PARTIALLY_PAID', 'POSTED', 'RETURNED'] },
                invoiceType: { not: 'QUOTATION' },
            },
        });
        // 2. Sales month
        const salesMonth = await prisma_1.prisma.salesInvoice.aggregate({
            _sum: { grandTotal: true },
            where: {
                date: { gte: startOfMonth },
                status: { in: ['PAID', 'PARTIALLY_PAID', 'POSTED', 'RETURNED'] },
                invoiceType: { not: 'QUOTATION' },
            },
        });
        // 3. Maintenance revenue (month)
        const maintenanceRev = await prisma_1.prisma.salesInvoice.aggregate({
            _sum: { grandTotal: true },
            where: {
                date: { gte: startOfMonth },
                invoiceType: 'MAINTENANCE',
                status: { in: ['PAID', 'PARTIALLY_PAID', 'POSTED', 'RETURNED'] },
            },
        });
        // 4. Expenses month
        const expensesMonth = await prisma_1.prisma.expense.aggregate({
            _sum: { totalAmount: true },
            where: {
                date: { gte: startOfMonth },
            },
        });
        // 5. Vehicles in workshop
        const activeRepairStatuses = [
            'NEW', 'PENDING_INSPECTION', 'PENDING_APPROVAL', 'APPROVED',
            'IN_PROGRESS', 'WAITING_PARTS', 'READY_FOR_DELIVERY'
        ];
        const vehiclesInWorkshop = await prisma_1.prisma.repairOrder.count({
            where: { status: { in: activeRepairStatuses } },
        });
        const openJobCards = await prisma_1.prisma.repairOrder.count({
            where: { status: { notIn: ['CLOSED', 'CANCELLED'] } },
        });
        // 6. Receivables & Payables
        const customers = await prisma_1.prisma.customer.findMany({ select: { currentBalance: true } });
        const customerReceivables = customers.reduce((acc, c) => acc + (c.currentBalance > 0 ? c.currentBalance : 0), 0);
        const suppliers = await prisma_1.prisma.supplier.findMany({ select: { currentBalance: true } });
        const supplierPayables = suppliers.reduce((acc, s) => acc + (s.currentBalance > 0 ? s.currentBalance : 0), 0);
        // 7. Inventory Value
        const stockBalances = await prisma_1.prisma.stockBalance.findMany({
            include: { item: { select: { avgCost: true } } },
        });
        const inventoryValue = stockBalances.reduce((acc, sb) => acc + (sb.quantity * sb.item.avgCost), 0);
        const profitDateRange = { gte: startOfMonth, lte: now };
        const [profitInvoices, salesReturns, commissions, revenues, profitExpenses] = await Promise.all([
            prisma_1.prisma.salesInvoice.findMany({
                where: {
                    date: profitDateRange,
                    status: { in: ['PAID', 'PARTIALLY_PAID', 'POSTED', 'RETURNED'] },
                    invoiceType: { not: 'QUOTATION' },
                },
                include: { items: { select: { itemType: true, quantity: true, total: true, costPrice: true } } },
            }),
            prisma_1.prisma.salesReturn.findMany({
                where: { date: profitDateRange, status: 'POSTED' },
                include: { items: { select: { quantity: true, costPrice: true, costPriceIsEstimated: true } } },
            }),
            prisma_1.prisma.commission.findMany({ where: { createdAt: profitDateRange }, select: { amount: true } }),
            prisma_1.prisma.revenue.findMany({ where: { date: profitDateRange }, select: { amount: true } }),
            prisma_1.prisma.expense.findMany({ where: { date: profitDateRange }, select: { amount: true } }),
        ]);
        const profitTotals = (0, profitCalculations_1.calculateProfitTotals)({
            invoices: profitInvoices,
            returns: salesReturns,
            commissions,
            revenues,
            expenses: profitExpenses,
        });
        const totalSalesNum = salesMonth._sum.grandTotal || 0;
        const totalExpNum = expensesMonth._sum.totalAmount || 0;
        const stats = {
            salesToday: salesToday._sum.grandTotal || 0,
            todayInvoicesCount: salesToday._count.id || 0,
            salesMonth: totalSalesNum,
            maintenanceRevenue: maintenanceRev._sum.grandTotal || 0,
            sparePartsCost: profitTotals.parts.cost,
            expensesMonth: totalExpNum,
            netProfit: profitTotals.netProfit,
            vehiclesInWorkshop,
            openJobCards,
            customerReceivables,
            supplierPayables,
            inventoryValue,
        };
        if (!(0, costDataAccess_1.canViewCostData)(req)) {
            delete stats.sparePartsCost;
            delete stats.netProfit;
            delete stats.inventoryValue;
        }
        res.json(stats);
    }
    catch (error) {
        console.error('Stats error:', error);
        res.status(500).json({ error: error.message });
    }
});
router.get('/charts', async (req, res) => {
    try {
        const now = new Date();
        // Last 7 days sales
        const last7Days = [];
        const arabicDays = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
        for (let i = 6; i >= 0; i--) {
            const d = new Date(now);
            d.setDate(d.getDate() - i);
            const start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
            const end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);
            const dayInvoices = await prisma_1.prisma.salesInvoice.findMany({
                where: {
                    date: { gte: start, lte: end },
                    status: { not: 'CANCELLED' },
                    invoiceType: { not: 'QUOTATION' },
                },
            });
            const dayTotal = dayInvoices.reduce((acc, inv) => acc + inv.grandTotal, 0);
            const partsTotal = dayInvoices.filter(i => i.invoiceType === 'POS').reduce((acc, i) => acc + i.grandTotal, 0);
            const maintTotal = dayInvoices.filter(i => i.invoiceType === 'MAINTENANCE').reduce((acc, i) => acc + i.grandTotal, 0);
            last7Days.push({
                date: `${d.getMonth() + 1}/${d.getDate()}`,
                day: arabicDays[d.getDay()],
                sales: Math.round(dayTotal),
                parts: Math.round(partsTotal),
                maintenance: Math.round(maintTotal),
            });
        }
        // Top 5 selling items
        const topItemsData = await prisma_1.prisma.salesInvoiceItem.groupBy({
            by: ['itemId'],
            _sum: { quantity: true, total: true },
            where: {
                itemId: { not: null },
                invoice: { status: { not: 'CANCELLED' }, invoiceType: { not: 'QUOTATION' } },
            },
            orderBy: { _sum: { quantity: 'desc' } },
            take: 5,
        });
        const topItems = await Promise.all(topItemsData.map(async (ti) => {
            const item = await prisma_1.prisma.item.findUnique({ where: { id: ti.itemId } });
            return {
                name: item?.nameAr || 'صنف غير معروف',
                sku: item?.sku || '',
                quantity: ti._sum.quantity || 0,
                total: Math.round(ti._sum.total || 0),
            };
        }));
        // Top services executed
        const topServicesData = await prisma_1.prisma.repairLabor.groupBy({
            by: ['serviceName'],
            _count: { id: true },
            _sum: { total: true },
            orderBy: { _count: { id: 'desc' } },
            take: 5,
        });
        const topServices = topServicesData.map(ts => ({
            name: ts.serviceName,
            count: ts._count.id,
            revenue: Math.round(ts._sum.total || 0),
        }));
        // Technician productivity
        const techLabors = await prisma_1.prisma.repairLabor.findMany({
            include: { technician: true },
        });
        const techMap = {};
        for (const tl of techLabors) {
            if (!tl.technician)
                continue;
            const tId = tl.technician.id;
            if (!techMap[tId]) {
                techMap[tId] = { name: tl.technician.name, hours: 0, revenue: 0, jobsCount: 0 };
            }
            techMap[tId].hours += tl.hours;
            techMap[tId].revenue += tl.total;
            techMap[tId].jobsCount += 1;
        }
        const techProductivity = Object.values(techMap).sort((a, b) => b.revenue - a.revenue);
        res.json({
            last7Days,
            topItems,
            topServices,
            techProductivity,
        });
    }
    catch (error) {
        console.error('Charts error:', error);
        res.status(500).json({ error: error.message });
    }
});
router.get('/alerts', async (req, res) => {
    try {
        const alerts = [];
        // 1. Low stock items
        const allItems = await prisma_1.prisma.item.findMany({
            include: { stockBalances: true },
            where: { active: true },
        });
        for (const it of allItems) {
            const totalQty = it.stockBalances.reduce((acc, sb) => acc + sb.quantity, 0);
            if (totalQty === 0) {
                alerts.push({
                    id: `out-of-stock-${it.id}`,
                    type: 'OUT_OF_STOCK',
                    title: `نفاد مخزون: ${it.nameAr}`,
                    message: `الكمية المتوفرة حالياً 0 (الحد الأدنى ${it.minStock})`,
                    severity: 'danger',
                    link: '/warehouses',
                });
            }
            else if (totalQty <= it.minStock) {
                alerts.push({
                    id: `low-stock-${it.id}`,
                    type: 'LOW_STOCK',
                    title: `وصل لحد الطلب: ${it.nameAr}`,
                    message: `الكمية المتوفرة ${totalQty} تقترب من حد إعادة الطلب (${it.minStock})`,
                    severity: 'warning',
                    link: '/warehouses',
                });
            }
        }
        // 2. Pending customer approval job cards
        const pendingApprovals = await prisma_1.prisma.repairOrder.findMany({
            where: { status: 'PENDING_APPROVAL' },
            include: { customer: true, vehicle: true },
        });
        for (const pa of pendingApprovals) {
            alerts.push({
                id: `pending-app-${pa.id}`,
                type: 'PENDING_APPROVAL',
                title: `أمر إصلاح بانتظار موافقة العميل: ${pa.orderNumber}`,
                message: `العميل ${pa.customer.name} - سيارة ${pa.vehicle.make} ${pa.vehicle.model} (${pa.vehicle.plateNumber})`,
                severity: 'info',
                link: `/workshop/job-cards/${pa.id}`,
            });
        }
        // 3. Overdue unpaid sales invoices
        const unpaidInvoices = await prisma_1.prisma.salesInvoice.findMany({
            where: {
                remainingAmount: { gt: 0 },
                status: { not: 'CANCELLED' },
                invoiceType: { not: 'QUOTATION' },
            },
            include: { customer: true },
            take: 5,
        });
        for (const up of unpaidInvoices) {
            alerts.push({
                id: `unpaid-inv-${up.id}`,
                type: 'UNPAID_INVOICE',
                title: `فاتورة غير مسددة: ${up.invoiceNumber}`,
                message: `العميل ${up.customer?.name || 'نقدي'} - المبلغ المتبقي: ${up.remainingAmount} ج.م`,
                severity: 'warning',
                link: '/sales',
            });
        }
        res.json(alerts);
    }
    catch (error) {
        res.status(500).json({ error: error.message });
    }
});
exports.default = router;
