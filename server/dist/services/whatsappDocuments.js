"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendWhatsappDocumentManually = exports.processWhatsappDocumentOutbox = exports.enqueueWhatsappDocument = void 0;
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const pdfkit_1 = __importDefault(require("pdfkit"));
const sharp_1 = __importDefault(require("sharp"));
const prisma_1 = require("../lib/prisma");
const audit_1 = require("../middleware/audit");
const notifications_1 = require("./notifications");
const whatsappQr_1 = require("./whatsappQr");
const getDocumentContent = async (type, id) => {
    if (type === 'salesInvoice' || type === 'quotation') {
        const invoice = await prisma_1.prisma.salesInvoice.findUnique({
            where: { id },
            include: { customer: true, vehicle: true, items: { include: { item: true } } },
        });
        if (!invoice)
            throw new Error('مستند المبيعات غير موجود');
        if (!invoice.customer?.whatsappOptIn || !invoice.customer.whatsappNumber)
            throw new Error('العميل لم يسجل موافقته أو لا يملك رقم WhatsApp');
        return {
            title: type === 'quotation' ? 'عرض سعر' : 'فاتورة مبيعات',
            number: invoice.invoiceNumber,
            recipient: invoice.customer.whatsappNumber,
            partyName: invoice.customer.name,
            partyPhone: invoice.customer.phone,
            partyAddress: invoice.customer.address || undefined,
            date: invoice.date,
            status: invoice.status,
            vehicle: invoice.vehicle ? `${invoice.vehicle.make} ${invoice.vehicle.model}` : undefined,
            vehiclePlate: invoice.vehicle?.plateNumber || undefined,
            lines: invoice.items.map((row) => `${row.item?.sku ? `${row.item.sku} — ` : ''}${row.item?.nameAr || row.description || 'صنف'} — ${row.quantity} × ${row.unitPrice} = ${row.total}`),
            notes: invoice.notes,
            subtotal: invoice.subtotal,
            discount: invoice.discount,
            tax: invoice.taxAmount,
            total: invoice.grandTotal,
            paidAmount: invoice.paidAmount,
            remainingAmount: invoice.remainingAmount,
        };
    }
    if (type === 'repairOrder') {
        const order = await prisma_1.prisma.repairOrder.findUnique({
            where: { id },
            include: { customer: true, vehicle: true, parts: { include: { item: true } } },
        });
        if (!order)
            throw new Error('أمر الإصلاح غير موجود');
        if (!order.customer.whatsappOptIn || !order.customer.whatsappNumber)
            throw new Error('العميل لم يسجل موافقته أو لا يملك رقم WhatsApp');
        return {
            title: 'أمر إصلاح',
            number: order.orderNumber,
            recipient: order.customer.whatsappNumber,
            partyName: order.customer.name,
            partyPhone: order.customer.phone,
            partyAddress: order.customer.address || undefined,
            date: order.createdAt,
            status: order.status,
            vehicle: `${order.vehicle.make} ${order.vehicle.model}`,
            vehiclePlate: order.vehicle.plateNumber,
            lines: [
                `شكوى العميل: ${order.customerComplaint}`,
                ...order.parts.map((part) => `${part.item?.sku ? `${part.item.sku} — ` : ''}${part.item?.nameAr || part.description || 'قطعة'} — ${part.requestedQty}`),
            ],
            notes: order.notes,
            subtotal: order.totalParts + order.totalLabor,
            discount: order.discount,
            tax: order.taxAmount,
            total: order.grandTotal,
            paidAmount: order.paidAmount,
            remainingAmount: order.remainingAmount,
        };
    }
    if (type === 'purchaseRequest') {
        const request = await prisma_1.prisma.purchaseRequest.findUnique({
            where: { id },
            include: { supplier: true, warehouse: true, items: { include: { item: true } } },
        });
        if (!request)
            throw new Error('طلب التوريد غير موجود');
        if (!request.supplier?.whatsappOptIn || !request.supplier.whatsappNumber)
            throw new Error('المورد لم يسجل موافقته أو لا يملك رقم WhatsApp');
        return {
            title: 'طلب نواقص وتوريد',
            number: request.requestNumber,
            recipient: request.supplier.whatsappNumber,
            partyName: request.supplier.name,
            partyPhone: request.supplier.phone,
            partyAddress: request.supplier.address || undefined,
            date: request.date,
            status: request.status,
            lines: [
                `المستودع: ${request.warehouse.name}`,
                ...request.items.map((row) => `${row.item.sku} — ${row.item.nameAr} — الكمية المطلوبة: ${row.quantity}`),
            ],
            notes: request.notes || request.reason,
            currentBalance: request.supplier.currentBalance,
        };
    }
    if (type === 'purchaseInvoice') {
        const invoice = await prisma_1.prisma.purchaseInvoice.findUnique({
            where: { id },
            include: { supplier: true, items: { include: { item: true } } },
        });
        if (!invoice)
            throw new Error('فاتورة المشتريات غير موجودة');
        if (!invoice.supplier.whatsappOptIn || !invoice.supplier.whatsappNumber)
            throw new Error('المورد لم يسجل موافقته أو لا يملك رقم WhatsApp');
        return {
            title: 'فاتورة مشتريات',
            number: invoice.invoiceNumber,
            recipient: invoice.supplier.whatsappNumber,
            partyName: invoice.supplier.name,
            partyPhone: invoice.supplier.phone,
            partyAddress: invoice.supplier.address || undefined,
            date: invoice.date,
            status: invoice.status,
            lines: invoice.items.map((row) => `${row.item.sku} — ${row.item.nameAr} — ${row.quantity} × ${row.unitPrice} = ${row.total}`),
            notes: invoice.notes,
            subtotal: invoice.subtotal,
            discount: invoice.discount,
            tax: invoice.taxAmount,
            total: invoice.grandTotal,
            paidAmount: invoice.paidAmount,
            remainingAmount: invoice.remainingAmount,
            currentBalance: invoice.supplier.currentBalance,
        };
    }
    const purchaseReturn = await prisma_1.prisma.purchaseReturn.findUnique({
        where: { id },
        include: { supplier: true, items: { include: { item: true } } },
    });
    if (!purchaseReturn)
        throw new Error('مرتجع المشتريات غير موجود');
    if (!purchaseReturn.supplier.whatsappOptIn || !purchaseReturn.supplier.whatsappNumber)
        throw new Error('المورد لم يسجل موافقته أو لا يملك رقم WhatsApp');
    return {
        title: 'مرتجع مشتريات',
        number: purchaseReturn.returnNumber,
        recipient: purchaseReturn.supplier.whatsappNumber,
        partyName: purchaseReturn.supplier.name,
        partyPhone: purchaseReturn.supplier.phone,
        partyAddress: purchaseReturn.supplier.address || undefined,
        date: purchaseReturn.date,
        status: purchaseReturn.status,
        lines: purchaseReturn.items.map((row) => `${row.item.sku} — ${row.item.nameAr} — ${row.quantity} × ${row.unitPrice} = ${row.total}`),
        notes: purchaseReturn.reason,
        subtotal: purchaseReturn.subtotal,
        tax: purchaseReturn.taxAmount,
        total: purchaseReturn.totalAmount,
        currentBalance: purchaseReturn.supplier.currentBalance,
    };
};
const renderPdf = async (content, company, logo) => {
    const fontPath = process.env.ARABIC_FONT_PATH || '/usr/share/fonts/ttf-dejavu/DejaVuSans.ttf';
    if (!(0, fs_1.existsSync)(fontPath))
        throw new Error('خط PDF العربي غير موجود على الخادم');
    const doc = new pdfkit_1.default({ size: 'A4', margin: 42 });
    const chunks = [];
    const result = new Promise((resolve, reject) => {
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
    });
    doc.font(fontPath);
    if (logo)
        doc.image(logo, 42, 42, { fit: [54, 54] });
    const line = (text, options = {}) => {
        doc.text(text, { align: 'right', features: ['rtla', 'liga'], ...options });
    };
    const headerLayout = logo ? { x: 108, width: 445 } : {};
    line(company?.name || 'مركز الأصلي لتجارة قطع الغيار وخدمات صيانة السيارات', { ...headerLayout, fontSize: 18, color: '#0f2342' });
    line(`${company?.phone || ''}${company?.address ? ` — ${company.address}` : ''}`, { ...headerLayout, fontSize: 9, color: '#64748b' });
    doc.moveDown(0.5);
    line(content.title, { fontSize: 17 });
    line(`رقم المستند: ${content.number} — التاريخ: ${content.date.toLocaleDateString('ar-EG')}`);
    if (content.status)
        line(`الحالة: ${content.status}`);
    if (content.partyName)
        line(`العميل / المورد: ${content.partyName}`);
    if (content.partyPhone)
        line(`الهاتف: ${content.partyPhone}`);
    if (content.partyAddress)
        line(`العنوان: ${content.partyAddress}`);
    if (content.vehicle)
        line(`السيارة: ${content.vehicle}${content.vehiclePlate ? ` — ${content.vehiclePlate}` : ''}`);
    doc.moveDown();
    for (const row of content.lines)
        line(row);
    if (content.notes) {
        doc.moveDown();
        line(`ملاحظات: ${content.notes}`);
    }
    if (content.total !== undefined) {
        doc.moveDown();
        if (content.subtotal !== undefined)
            line(`المجموع الفرعي: ${content.subtotal.toFixed(2)}`);
        if (content.discount)
            line(`الخصم: ${content.discount.toFixed(2)}`);
        if (content.tax)
            line(`الضريبة: ${content.tax.toFixed(2)}`);
        line(`الإجمالي: ${content.total.toFixed(2)} ${company?.currencySymbol || 'ج.م'}`, { fontSize: 15 });
        if (content.paidAmount !== undefined)
            line(`المدفوع: ${content.paidAmount.toFixed(2)}`);
        if (content.remainingAmount !== undefined)
            line(`المتبقي: ${content.remainingAmount.toFixed(2)}`);
    }
    if (content.currentBalance !== undefined)
        line(`الرصيد الحالي للمورد: ${content.currentBalance.toFixed(2)} ${company?.currencySymbol || 'ج.م'}`);
    doc.moveDown();
    line('شكرًا لثقتكم في مركز الأصلي لتجارة قطع الغيار وخدمات صيانة السيارات', { fontSize: 9, color: '#64748b' });
    doc.end();
    return result;
};
const renderImage = async (content, format, company, logo) => {
    const rows = [
        company?.name || 'مركز الأصلي لتجارة قطع الغيار وخدمات صيانة السيارات',
        `${company?.phone || ''}${company?.address ? ` — ${company.address}` : ''}`,
        content.title,
        `رقم المستند: ${content.number}`,
        `التاريخ: ${content.date.toLocaleDateString('ar-EG')}`,
        ...(content.status ? [`الحالة: ${content.status}`] : []),
        ...(content.partyName ? [`العميل / المورد: ${content.partyName}`] : []),
        ...(content.partyPhone ? [`الهاتف: ${content.partyPhone}`] : []),
        ...(content.vehicle ? [`السيارة: ${content.vehicle}${content.vehiclePlate ? ` — ${content.vehiclePlate}` : ''}`] : []),
        ...content.lines,
        ...(content.notes ? [`ملاحظات: ${content.notes}`] : []),
    ];
    if (content.subtotal !== undefined)
        rows.push(`المجموع الفرعي: ${content.subtotal.toFixed(2)}`);
    if (content.discount)
        rows.push(`الخصم: ${content.discount.toFixed(2)}`);
    if (content.tax)
        rows.push(`الضريبة: ${content.tax.toFixed(2)}`);
    if (content.total !== undefined)
        rows.push(`الإجمالي: ${content.total.toFixed(2)} ${company?.currencySymbol || 'ج.م'}`);
    if (content.paidAmount !== undefined)
        rows.push(`المدفوع: ${content.paidAmount.toFixed(2)}`);
    if (content.remainingAmount !== undefined)
        rows.push(`المتبقي: ${content.remainingAmount.toFixed(2)}`);
    if (content.currentBalance !== undefined)
        rows.push(`الرصيد الحالي للمورد: ${content.currentBalance.toFixed(2)}`);
    const height = Math.max(480, 150 + rows.length * 52);
    const logoMarkup = logo
        ? `<image x="50" y="46" width="70" height="70" href="data:image/png;base64,${logo.toString('base64')}" preserveAspectRatio="xMidYMid meet"/>`
        : '';
    const text = rows.map((row, index) => `<text x="940" y="${90 + index * 52}" text-anchor="end" font-family="Arial, sans-serif" font-size="${index === 0 ? 32 : 23}" fill="#172554" direction="rtl">${escapeXml(row)}</text>`).join('');
    const svg = `<svg width="1000" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="white"/><rect x="20" y="20" width="960" height="${height - 40}" rx="24" fill="#f8fafc" stroke="#cbd5e1"/>${logoMarkup}${text}</svg>`;
    const renderer = (0, sharp_1.default)(Buffer.from(svg)).flatten({ background: '#ffffff' });
    return format === 'PNG' ? renderer.png().toBuffer() : renderer.jpeg({ quality: 92 }).toBuffer();
};
const escapeXml = (value) => value.replace(/[<>&"']/g, (character) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;',
}[character] || character));
const sendDelivery = async (type, id, recipient, format) => {
    const content = await getDocumentContent(type, id);
    const company = await prisma_1.prisma.companySetting.findFirst({
        select: { name: true, phone: true, address: true, currencySymbol: true, logoUrl: true },
    });
    const logoMatch = company?.logoUrl?.match(/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/i);
    const logo = logoMatch ? await (0, sharp_1.default)(Buffer.from(logoMatch[1], 'base64')).png().toBuffer() : null;
    const currency = company?.currencySymbol || 'ج.م';
    const caption = type === 'purchaseRequest'
        ? `السلام عليكم ${content.partyName || ''}، طلب توريد رقم ${content.number} بتاريخ ${content.date.toLocaleDateString('ar-EG')}، يتضمن ${content.lines.length - 1} صنف.`
        : type === 'repairOrder'
            ? `أمر الإصلاح رقم ${content.number} — الحالة: ${content.status || ''}${content.vehicle ? ` — ${content.vehicle}` : ''}${content.total === undefined ? '' : ` — الإجمالي ${content.total.toFixed(2)} ${currency}`}`
            : type === 'quotation'
                ? `عرض السعر رقم ${content.number} للعميل ${content.partyName || ''} — الإجمالي ${content.total?.toFixed(2) || '0.00'} ${currency}.`
                : type === 'purchaseInvoice' || type === 'purchaseReturn'
                    ? `${content.title} رقم ${content.number} للمورد ${content.partyName || ''} — القيمة ${content.total?.toFixed(2) || '0.00'} ${currency}${content.currentBalance === undefined ? '' : ` — الرصيد الحالي ${content.currentBalance.toFixed(2)} ${currency}`}.`
                    : `فاتورة مبيعات رقم ${content.number} للعميل ${content.partyName || ''}${content.vehicle ? ` — ${content.vehicle}` : ''} — الإجمالي ${content.total?.toFixed(2) || '0.00'} ${currency}${content.remainingAmount === undefined ? '' : ` — المتبقي ${content.remainingAmount.toFixed(2)} ${currency}`}.`;
    if (format === 'PDF') {
        await (0, whatsappQr_1.sendWhatsappQrDocument)(recipient, `${content.number}.pdf`, await renderPdf(content, company, logo), caption);
    }
    else {
        await (0, whatsappQr_1.sendWhatsappQrImage)(recipient, await renderImage(content, format, company, logo), format === 'PNG' ? 'image/png' : 'image/jpeg', caption);
    }
};
const retryDelay = () => 3000 + Math.floor(Math.random() * 4001);
let processing = false;
const enqueueWhatsappDocument = async (type, id, createdById, manual = false, requestedFormat, eventVersion) => {
    const config = await (0, notifications_1.getIntegrationState)();
    const documentSettings = config.documents[type];
    if (!manual && !documentSettings.enabled)
        return null;
    const content = await getDocumentContent(type, id);
    const eventKey = manual ? `manual:${(0, crypto_1.randomUUID)()}` : `auto:${type}:${id}${eventVersion ? `:${eventVersion}` : ''}`;
    const row = await prisma_1.prisma.whatsappDocumentDelivery.upsert({
        where: { eventKey },
        create: {
            eventKey,
            documentType: type,
            documentId: id,
            recipient: content.recipient,
            format: requestedFormat || documentSettings.format,
            createdById,
        },
        update: {},
    });
    void (0, exports.processWhatsappDocumentOutbox)();
    return row;
};
exports.enqueueWhatsappDocument = enqueueWhatsappDocument;
const processWhatsappDocumentOutbox = async () => {
    if (processing)
        return;
    processing = true;
    try {
        await prisma_1.prisma.whatsappDocumentDelivery.updateMany({
            where: {
                status: 'SENDING',
                updatedAt: { lt: new Date(Date.now() - 15 * 60 * 1000) },
            },
            data: { status: 'PENDING', nextAttemptAt: new Date() },
        });
        while (true) {
            const delivery = await prisma_1.prisma.whatsappDocumentDelivery.findFirst({
                where: { status: 'PENDING', nextAttemptAt: { lte: new Date() } },
                orderBy: { createdAt: 'asc' },
            });
            if (!delivery)
                break;
            const claimed = await prisma_1.prisma.whatsappDocumentDelivery.updateMany({
                where: { id: delivery.id, status: 'PENDING' },
                data: { status: 'SENDING', attemptCount: { increment: 1 } },
            });
            if (!claimed.count)
                continue;
            try {
                await sendDelivery(delivery.documentType, delivery.documentId, delivery.recipient, delivery.format);
                await prisma_1.prisma.whatsappDocumentDelivery.update({
                    where: { id: delivery.id },
                    data: { status: 'SENT', sentAt: new Date(), lastError: null },
                });
                await (0, audit_1.logAudit)({
                    userId: delivery.createdById || undefined,
                    action: 'WHATSAPP_SEND',
                    entity: 'WhatsappDocumentDelivery',
                    entityId: delivery.id,
                    details: `تم إرسال ${delivery.documentType} للمستلم ${delivery.recipient}`,
                });
            }
            catch (error) {
                const message = error instanceof Error ? error.message : 'تعذر إرسال المستند';
                const attempts = delivery.attemptCount + 1;
                await prisma_1.prisma.whatsappDocumentDelivery.update({
                    where: { id: delivery.id },
                    data: {
                        status: attempts >= 5 ? 'FAILED' : 'PENDING',
                        lastError: message.slice(0, 1000),
                        nextAttemptAt: new Date(Date.now() + Math.min(60_000, 1000 * (2 ** attempts))),
                    },
                });
                await (0, audit_1.logAudit)({
                    userId: delivery.createdById || undefined,
                    action: 'WHATSAPP_SEND_FAILED',
                    entity: 'WhatsappDocumentDelivery',
                    entityId: delivery.id,
                    details: `فشل إرسال ${delivery.documentType}: ${message.slice(0, 500)}`,
                });
                console.error(`WhatsApp document delivery ${delivery.id} failed:`, message);
            }
            await new Promise((resolve) => setTimeout(resolve, retryDelay()));
        }
    }
    catch (error) {
        console.error('WhatsApp document outbox processing failed:', error);
    }
    finally {
        processing = false;
    }
};
exports.processWhatsappDocumentOutbox = processWhatsappDocumentOutbox;
const sendWhatsappDocumentManually = async (type, id, createdById, format) => {
    if (!(await (0, whatsappQr_1.getWhatsappQrStatus)()).connected)
        throw new Error('جلسة WhatsApp غير متصلة');
    await (0, exports.enqueueWhatsappDocument)(type, id, createdById, true, format);
};
exports.sendWhatsappDocumentManually = sendWhatsappDocumentManually;
setInterval(() => {
    void (0, exports.processWhatsappDocumentOutbox)();
}, 5000).unref();
