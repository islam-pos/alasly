"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const crypto_1 = __importDefault(require("crypto"));
const express_1 = require("express");
const prisma_1 = require("../lib/prisma");
const router = (0, express_1.Router)();
router.get('/:token', async (req, res) => {
    const tokenHash = crypto_1.default.createHash('sha256').update(req.params.token).digest('hex');
    const link = await prisma_1.prisma.customerPortalLink.findUnique({
        where: { tokenHash },
        include: { customer: true },
    });
    if (!link || link.expiresAt <= new Date()) {
        return res.status(404).json({ error: 'رابط البوابة غير صالح أو منتهي' });
    }
    await prisma_1.prisma.customerPortalLink.update({
        where: { id: link.id },
        data: { lastUsedAt: new Date() },
    });
    const [vehicles, appointments, repairOrders, invoices] = await Promise.all([
        prisma_1.prisma.vehicle.findMany({ where: { customerId: link.customerId }, orderBy: { updatedAt: 'desc' } }),
        prisma_1.prisma.appointment.findMany({ where: { customerId: link.customerId }, include: { vehicle: true }, orderBy: { startsAt: 'desc' }, take: 30 }),
        prisma_1.prisma.repairOrder.findMany({ where: { customerId: link.customerId }, include: { vehicle: true, salesInvoice: true }, orderBy: { createdAt: 'desc' }, take: 50 }),
        prisma_1.prisma.salesInvoice.findMany({ where: { customerId: link.customerId }, include: { items: true }, orderBy: { date: 'desc' }, take: 50 }),
    ]);
    res.json({
        customer: { name: link.customer.name, phone: link.customer.phone, email: link.customer.email },
        vehicles,
        appointments,
        repairOrders,
        invoices,
    });
});
exports.default = router;
