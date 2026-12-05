import crypto from 'crypto';
import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { normalizeRepairFeedback } from '../services/customerFeedback';

const router = Router();

router.get('/:token', async (req, res) => {
  const tokenHash = crypto.createHash('sha256').update(req.params.token).digest('hex');
  const link = await prisma.customerPortalLink.findUnique({
    where: { tokenHash },
    include: { customer: true },
  });
  if (!link || link.expiresAt <= new Date()) {
    return res.status(404).json({ error: 'رابط البوابة غير صالح أو منتهي' });
  }
  await prisma.customerPortalLink.update({
    where: { id: link.id },
    data: { lastUsedAt: new Date() },
  });
  const [vehicles, appointments, repairOrders, invoices] = await Promise.all([
    prisma.vehicle.findMany({ where: { customerId: link.customerId }, orderBy: { updatedAt: 'desc' } }),
    prisma.appointment.findMany({ where: { customerId: link.customerId }, include: { vehicle: true }, orderBy: { startsAt: 'desc' }, take: 30 }),
    prisma.repairOrder.findMany({
      where: { customerId: link.customerId },
      include: { vehicle: true, salesInvoice: true, customerFeedback: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    prisma.salesInvoice.findMany({ where: { customerId: link.customerId }, include: { items: true }, orderBy: { date: 'desc' }, take: 50 }),
  ]);
  res.json({
    customer: { name: link.customer.name, phone: link.customer.phone, email: link.customer.email },
    vehicles,
    appointments,
    repairOrders,
    invoices,
  });
});

router.post('/:token/repair-orders/:repairOrderId/feedback', async (req, res) => {
  const parsed = normalizeRepairFeedback(req.body?.rating, req.body?.comment);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const feedbackInput = parsed.value;
  if (!feedbackInput) return res.status(400).json({ error: 'بيانات التقييم غير صالحة' });

  try {
    const tokenHash = crypto.createHash('sha256').update(req.params.token).digest('hex');
    const link = await prisma.customerPortalLink.findUnique({
      where: { tokenHash },
      select: { id: true, customerId: true, expiresAt: true },
    });
    if (!link || link.expiresAt <= new Date()) {
      return res.status(404).json({ error: 'رابط البوابة غير صالح أو منتهي' });
    }

    const feedback = await prisma.$transaction(async (tx) => {
      const repairOrder = await tx.repairOrder.findFirst({
        where: {
          id: req.params.repairOrderId,
          customerId: link.customerId,
          status: 'CLOSED',
          deliveredAt: { not: null },
        },
        select: { id: true },
      });
      if (!repairOrder) throw Object.assign(new Error('أمر الإصلاح غير موجود أو لم يتم تسليمه'), { statusCode: 404 });
      const existing = await tx.repairFeedback.findUnique({
        where: { repairOrderId: repairOrder.id },
        select: { id: true },
      });
      if (existing) throw Object.assign(new Error('تم تسجيل تقييم لهذا الإصلاح بالفعل'), { statusCode: 409 });
      const createdFeedback = await tx.repairFeedback.create({
        data: { repairOrderId: repairOrder.id, ...feedbackInput },
      });
      await tx.customerPortalLink.update({
        where: { id: link.id },
        data: { lastUsedAt: new Date() },
      });
      return createdFeedback;
    });
    res.status(201).json(feedback);
  } catch (error: any) {
    if (error.code === 'P2002') return res.status(409).json({ error: 'تم تسجيل تقييم لهذا الإصلاح بالفعل' });
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Public repair feedback submission failed:', error);
    res.status(500).json({ error: 'تعذر حفظ تقييم الصيانة' });
  }
});

export default router;
