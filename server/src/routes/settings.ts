import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { PERMISSIONS } from '../lib/permissions';
import { AuthenticatedRequest } from '../middleware/auth';
import { getIntegrationStatus, saveIntegrationSettings, testIntegration, type NotificationChannel } from '../services/notifications';
import { disconnectWhatsappQr, getWhatsappQrStatus, startWhatsappQrPairing } from '../services/whatsappQr';
import {
  disconnectTelegramQr,
  getTelegramQrStatus,
  startTelegramQrPairing,
  submitTelegramQrPassword,
} from '../services/telegramQr';
import { getOffsiteBackupStatus } from '../services/offsiteBackups';
import { sendWhatsappDocumentManually } from '../services/whatsappDocuments';
import type { WhatsappDocumentFormat, WhatsappDocumentType } from '../services/notifications';

const router = Router();

const requireAdmin = async (req: AuthenticatedRequest, res: import('express').Response) => {
  if (!req.user) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً' });
    return false;
  }
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { active: true, role: { select: { name: true } } },
    });
    if (user?.active && user.role.name === 'admin') return true;
    res.status(403).json({ error: 'إدارة ربط التنبيهات متاحة لمدير النظام فقط' });
    return false;
  } catch (error) {
    console.error('Failed to authorize notification settings access:', error);
    res.status(500).json({ error: 'تعذر التحقق من صلاحية إدارة التنبيهات' });
    return false;
  }
};

router.get('/operations/health', async (req, res) => {
  if (!await requireAdmin(req as AuthenticatedRequest, res)) return;
  try {
    await prisma.$queryRaw`SELECT 1`;
    const [pendingNotifications, dueNotifications, oldestDue, offsite, integrations] = await Promise.all([
      prisma.notificationDelivery.count({ where: { status: 'PENDING' } }),
      prisma.notificationDelivery.count({ where: { status: 'PENDING', nextAttemptAt: { lte: new Date() } } }),
      prisma.notificationDelivery.findFirst({
        where: { status: 'PENDING', nextAttemptAt: { lte: new Date() } },
        orderBy: { nextAttemptAt: 'asc' },
        select: { nextAttemptAt: true },
      }),
      Promise.resolve(getOffsiteBackupStatus()),
      getIntegrationStatus(),
    ]);
    res.json({
      checkedAt: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      services: {
        api: { status: 'HEALTHY' },
        database: { status: 'HEALTHY' },
        offsiteBackups: {
          status: offsite.configured ? 'CONFIGURED' : 'NOT_CONFIGURED',
          ...offsite,
        },
        notifications: {
          status: dueNotifications > 0 ? 'NEEDS_ATTENTION' : 'HEALTHY',
          pending: pendingNotifications,
          due: dueNotifications,
          oldestDueAt: oldestDue?.nextAttemptAt || null,
        },
        messaging: {
          whatsapp: integrations.whatsapp.connected ? 'CONNECTED' : 'DISCONNECTED',
          telegram: integrations.telegram.connected ? 'CONNECTED' : 'DISCONNECTED',
        },
      },
    });
  } catch (error) {
    console.error('Failed to load operations health:', error);
    res.status(500).json({ error: 'تعذر تحميل حالة تشغيل النظام' });
  }
});

router.get('/integrations', async (req, res) => {
  if (!await requireAdmin(req as AuthenticatedRequest, res)) return;
  try {
    res.json(await getIntegrationStatus());
  } catch (error) {
    console.error('Failed to load notification integrations:', error);
    res.status(500).json({ error: 'تعذر تحميل إعدادات التنبيهات' });
  }
});

router.put('/integrations', async (req, res) => {
  if (!await requireAdmin(req as AuthenticatedRequest, res)) return;
  try {
    res.json(await saveIntegrationSettings(req.body || {}));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'تعذر حفظ إعدادات التنبيهات';
    res.status(400).json({ error: message });
  }
});

router.post('/integrations/documents/:type/:id/send', async (req, res) => {
  const authenticatedRequest = req as AuthenticatedRequest;
  if (!authenticatedRequest.user) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً' });
    return;
  }
  const documentTypes: WhatsappDocumentType[] = [
    'salesInvoice', 'quotation', 'repairOrder', 'purchaseRequest', 'purchaseInvoice', 'purchaseReturn',
  ];
  const requiredPermission: Record<WhatsappDocumentType, string[]> = {
    salesInvoice: ['manage_sales'],
    quotation: ['manage_sales'],
    repairOrder: ['manage_workshop', 'manage_jobcards'],
    purchaseRequest: ['manage_purchases'],
    purchaseInvoice: ['manage_purchases'],
    purchaseReturn: ['manage_purchases'],
  };
  const formats: WhatsappDocumentFormat[] = ['PDF', 'PNG', 'JPEG'];
  if (!documentTypes.includes(req.params.type as WhatsappDocumentType)) {
    res.status(400).json({ error: 'نوع المستند غير معروف' });
    return;
  }
  const type = req.params.type as WhatsappDocumentType;
  if (authenticatedRequest.authenticatedRole !== 'admin'
    && !requiredPermission[type].some((permission) => authenticatedRequest.rolePermissions?.includes(permission))) {
    res.status(403).json({ error: 'لا تملك صلاحية إرسال هذا النوع من المستندات' });
    return;
  }
  const format = req.body?.format;
  if (format !== undefined && !formats.includes(format as WhatsappDocumentFormat)) {
    res.status(400).json({ error: 'صيغة المستند غير مدعومة' });
    return;
  }
  try {
    await sendWhatsappDocumentManually(
      type,
      req.params.id,
      authenticatedRequest.user.id,
      format as WhatsappDocumentFormat | undefined,
    );
    res.status(202).json({ queued: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'تعذر إرسال المستند عبر WhatsApp';
    res.status(400).json({ error: message });
  }
});

router.get('/integrations/documents/queue', async (req, res) => {
  if (!await requireAdmin(req as AuthenticatedRequest, res)) return;
  try {
    const deliveries = await prisma.whatsappDocumentDelivery.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        documentType: true,
        documentId: true,
        recipient: true,
        format: true,
        status: true,
        attemptCount: true,
        lastError: true,
        sentAt: true,
        createdAt: true,
      },
    });
    res.json(deliveries);
  } catch (error) {
    console.error('Failed to load WhatsApp document delivery queue:', error);
    res.status(500).json({ error: 'تعذر تحميل سجل إرسال المستندات' });
  }
});

router.get('/integrations/whatsapp/qr', async (req, res) => {
  if (!await requireAdmin(req as AuthenticatedRequest, res)) return;
  try {
    res.json(await getWhatsappQrStatus());
  } catch (error) {
    console.error('Failed to load WhatsApp QR status:', error);
    res.status(500).json({ error: 'تعذر تحميل حالة ربط WhatsApp' });
  }
});

router.post('/integrations/whatsapp/connect', async (req, res) => {
  if (!await requireAdmin(req as AuthenticatedRequest, res)) return;
  try {
    res.json(await startWhatsappQrPairing());
  } catch (error) {
    const message = error instanceof Error ? error.message : 'تعذر بدء ربط WhatsApp';
    res.status(400).json({ error: message });
  }
});

router.delete('/integrations/whatsapp/connect', async (req, res) => {
  if (!await requireAdmin(req as AuthenticatedRequest, res)) return;
  try {
    res.json(await disconnectWhatsappQr());
  } catch (error) {
    console.error('Failed to disconnect WhatsApp QR session:', error);
    res.status(500).json({ error: 'تعذر فصل حساب WhatsApp' });
  }
});

router.get('/integrations/telegram/qr', async (req, res) => {
  if (!await requireAdmin(req as AuthenticatedRequest, res)) return;
  try {
    res.json(await getTelegramQrStatus());
  } catch (error) {
    console.error('Failed to load Telegram QR status:', error);
    res.status(500).json({ error: 'تعذر تحميل حالة ربط Telegram' });
  }
});

router.post('/integrations/telegram/connect', async (req, res) => {
  if (!await requireAdmin(req as AuthenticatedRequest, res)) return;
  try {
    res.json(await startTelegramQrPairing());
  } catch (error) {
    const message = error instanceof Error ? error.message : 'تعذر بدء ربط Telegram';
    res.status(400).json({ error: message });
  }
});

router.post('/integrations/telegram/password', async (req, res) => {
  if (!await requireAdmin(req as AuthenticatedRequest, res)) return;
  try {
    res.json(await submitTelegramQrPassword(String(req.body?.password || '')));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'تعذر التحقق من كلمة مرور Telegram';
    res.status(400).json({ error: message });
  }
});

router.delete('/integrations/telegram/connect', async (req, res) => {
  if (!await requireAdmin(req as AuthenticatedRequest, res)) return;
  try {
    res.json(await disconnectTelegramQr());
  } catch (error) {
    console.error('Failed to disconnect Telegram QR session:', error);
    res.status(500).json({ error: 'تعذر فصل حساب Telegram' });
  }
});

router.post('/integrations/test/:channel', async (req, res) => {
  if (!await requireAdmin(req as AuthenticatedRequest, res)) return;
  const channel = req.params.channel;
  if (channel !== 'whatsapp' && channel !== 'telegram') {
    res.status(400).json({ error: 'قناة التنبيه غير معروفة' });
    return;
  }
  try {
    res.json(await testIntegration(channel as NotificationChannel, req.body || {}));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'فشل اختبار الاتصال';
    res.status(502).json({ error: message });
  }
});

router.get('/audit-logs', async (req, res) => {
  try {
    const { action, entity, limit = 50 } = req.query;
    const whereClause: any = {};
    if (action) whereClause.action = String(action);
    if (entity) whereClause.entity = String(entity);

    const logs = await prisma.auditLog.findMany({
      where: whereClause,
      include: { user: { select: { username: true, fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: parseInt(String(limit)),
    });

    res.json(logs);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/permissions', (req, res) => {
  res.json(PERMISSIONS);
});

export default router;
