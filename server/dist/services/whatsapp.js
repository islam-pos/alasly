"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.escapeWhatsAppHtml = exports.hashPublicToken = exports.findPublicPurchaseRequest = exports.sendShortageRequest = exports.createPublicPurchaseRequestLink = exports.sendInvoicePdf = void 0;
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const pdfkit_1 = __importDefault(require("pdfkit"));
const prisma_1 = require("../lib/prisma");
const getWhatsAppConfig = () => ({
    graphVersion: process.env.WHATSAPP_API_VERSION,
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN,
});
const isWhatsAppConfigured = () => {
    const config = getWhatsAppConfig();
    return Boolean(config.graphVersion && config.phoneNumberId && config.accessToken);
};
const normalizePhone = (value) => {
    const digits = value.replace(/\D/g, '');
    const international = digits.startsWith('0') ? `20${digits.slice(1)}` : digits;
    if (international.length < 10 || international.length > 15) {
        throw new Error('رقم واتساب غير صالح؛ أدخله بصيغة دولية');
    }
    return international;
};
const createInvoicePdf = async (invoiceType, invoice, company) => {
    const fontPath = process.env.ARABIC_FONT_PATH || '/usr/share/fonts/ttf-dejavu/DejaVuSans.ttf';
    if (!(0, fs_1.existsSync)(fontPath))
        throw new Error('خط PDF العربي غير موجود على الخادم');
    const doc = new pdfkit_1.default({ size: 'A4', margin: 42 });
    const chunks = [];
    const pdf = new Promise((resolve, reject) => {
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
    });
    doc.font(fontPath);
    const writeLine = (text, options = {}) => {
        doc.text(text, { align: 'right', features: ['rtla', 'liga'], ...options });
    };
    writeLine(company?.name || 'فاتورة', { fontSize: 18 });
    if (company?.invoiceHeader)
        writeLine(company.invoiceHeader);
    writeLine(`${invoiceType === 'sales' ? 'فاتورة مبيعات' : 'فاتورة مشتريات'} رقم: ${invoice.invoiceNumber}`);
    writeLine(`التاريخ: ${new Date(invoice.createdAt || Date.now()).toLocaleDateString('ar-EG')}`);
    writeLine(`${invoiceType === 'sales' ? 'العميل' : 'المورد'}: ${invoiceType === 'sales' ? invoice.customer?.name || 'عميل نقدي' : invoice.supplier?.name || ''}`);
    if (company?.address)
        writeLine(company.address);
    if (company?.phone)
        writeLine(`الهاتف: ${company.phone}`);
    doc.moveDown();
    writeLine('الأصناف', { fontSize: 14 });
    for (const row of invoice.items || []) {
        const name = row.item?.nameAr || row.description || 'صنف';
        writeLine(`${name} — ${row.quantity} × ${row.unitPrice} = ${row.total}`);
    }
    doc.moveDown();
    writeLine(`المجموع الفرعي: ${invoice.subtotal}`);
    if (invoice.discount)
        writeLine(`الخصم: ${invoice.discount}`);
    writeLine(`الإجمالي: ${invoice.grandTotal} ${company?.currencySymbol || ''}`, { fontSize: 14 });
    if (company?.invoiceFooter) {
        doc.moveDown();
        writeLine(company.invoiceFooter);
    }
    if (company?.termsAndConditions)
        writeLine(company.termsAndConditions);
    doc.end();
    return pdf;
};
const createPurchaseRequestPdf = async (request) => {
    const fontPath = process.env.ARABIC_FONT_PATH || '/usr/share/fonts/ttf-dejavu/DejaVuSans.ttf';
    if (!(0, fs_1.existsSync)(fontPath))
        throw new Error('خط PDF العربي غير موجود على الخادم');
    const doc = new pdfkit_1.default({ size: 'A4', margin: 42 });
    const chunks = [];
    const pdf = new Promise((resolve, reject) => {
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
    });
    const writeLine = (text, options = {}) => {
        doc.text(text, { align: 'right', features: ['rtla', 'liga'], ...options });
    };
    doc.font(fontPath);
    writeLine('طلب نواقص مخزون', { fontSize: 18 });
    writeLine(`رقم الطلب: ${request.requestNumber}`);
    writeLine(`التاريخ: ${new Date(request.createdAt || Date.now()).toLocaleDateString('ar-EG')}`);
    writeLine(`المورد: ${request.supplier?.name || ''}`);
    writeLine(`المخزن: ${request.warehouse?.name || ''}`);
    if (request.reason)
        writeLine(`السبب: ${request.reason}`);
    doc.moveDown();
    writeLine('الأصناف والكميات المطلوبة', { fontSize: 14 });
    for (const [index, row] of (request.items || []).entries()) {
        writeLine(`${index + 1}. ${row.item?.nameAr || 'صنف'} — الكمية المطلوبة: ${row.quantity}`);
        if (row.item?.sku)
            writeLine(`SKU: ${row.item.sku}`, { fontSize: 9, color: '#475569' });
    }
    doc.end();
    return pdf;
};
const uploadPdf = async (phoneNumberId, fileName, content) => {
    const config = getWhatsAppConfig();
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', 'application/pdf');
    form.append('file', new Blob([new Uint8Array(content)], { type: 'application/pdf' }), fileName);
    const response = await fetch(`https://graph.facebook.com/${config.graphVersion}/${phoneNumberId}/media`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.accessToken}` },
        body: form,
    });
    const body = await response.json();
    if (!response.ok || !body.id)
        throw new Error(body.error?.message || 'فشل رفع ملف الفاتورة إلى واتساب');
    return body.id;
};
const sendDocumentTemplate = async (recipient, templateName, bodyParameters, documentId, fileName, buttonToken) => {
    const config = getWhatsAppConfig();
    if (!config.graphVersion || !config.phoneNumberId || !config.accessToken) {
        return { sent: false, reason: 'not_configured' };
    }
    const response = await fetch(`https://graph.facebook.com/${config.graphVersion}/${config.phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${config.accessToken}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: normalizePhone(recipient),
            type: 'template',
            template: {
                name: templateName,
                language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'ar' },
                components: [
                    {
                        type: 'header',
                        parameters: [{ type: 'document', document: { id: documentId, filename: fileName } }],
                    },
                    {
                        type: 'body',
                        parameters: bodyParameters.map((text) => ({ type: 'text', text })),
                    },
                    {
                        type: 'button',
                        sub_type: 'url',
                        index: '0',
                        parameters: [{ type: 'text', text: buttonToken }],
                    },
                ],
            },
        }),
    });
    const body = await response.json();
    if (!response.ok || !body.messages?.length)
        throw new Error(body.error?.message || 'تعذر إرسال ملف طلب النواقص عبر واتساب');
    return { sent: true };
};
const sendTemplate = async (recipient, templateName, bodyParameters, documentId, documentFileName = 'invoice.pdf') => {
    const config = getWhatsAppConfig();
    if (!config.graphVersion || !config.phoneNumberId || !config.accessToken) {
        return { sent: false, reason: 'not_configured' };
    }
    const components = [];
    if (documentId) {
        components.push({
            type: 'header',
            parameters: [{ type: 'document', document: { id: documentId, filename: documentFileName } }],
        });
    }
    if (bodyParameters.length) {
        components.push({
            type: 'body',
            parameters: bodyParameters.map((text) => ({ type: 'text', text })),
        });
    }
    const response = await fetch(`https://graph.facebook.com/${config.graphVersion}/${config.phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${config.accessToken}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: normalizePhone(recipient),
            type: 'template',
            template: {
                name: templateName,
                language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'ar' },
                components,
            },
        }),
    });
    const body = await response.json();
    if (!response.ok || !body.messages?.length)
        throw new Error(body.error?.message || 'رفض واتساب إرسال الرسالة');
    return { sent: true };
};
const sendInvoicePdf = async (type, invoice, company, recipient) => {
    if (!recipient.whatsappOptIn || !recipient.whatsappNumber)
        return { sent: false, reason: 'no_opt_in_or_number' };
    if (!isWhatsAppConfigured())
        return { sent: false, reason: 'not_configured' };
    const pdf = await createInvoicePdf(type, invoice, company);
    const config = getWhatsAppConfig();
    const mediaId = await uploadPdf(config.phoneNumberId, `${invoice.invoiceNumber}.pdf`, pdf);
    const template = type === 'sales'
        ? process.env.WHATSAPP_SALES_INVOICE_TEMPLATE || 'sales_invoice_pdf_ar'
        : process.env.WHATSAPP_SUPPLIER_INVOICE_TEMPLATE || 'supplier_invoice_pdf_ar';
    const recipientName = type === 'sales' ? invoice.customer?.name : invoice.supplier?.name;
    return sendTemplate(recipient.whatsappNumber, template, [
        recipientName || '',
        invoice.invoiceNumber,
        String(invoice.grandTotal ?? ''),
    ], mediaId, `${invoice.invoiceNumber}.pdf`);
};
exports.sendInvoicePdf = sendInvoicePdf;
const createPublicPurchaseRequestLink = async (requestId) => {
    const baseUrl = process.env.PUBLIC_APP_URL;
    if (!baseUrl)
        throw new Error('PUBLIC_APP_URL غير مضبوط لإنشاء رابط المورد');
    const token = (0, crypto_1.randomBytes)(32).toString('hex');
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    await prisma_1.prisma.purchaseRequest.update({
        where: { id: requestId },
        data: {
            publicTokenHash: (0, crypto_1.createHash)('sha256').update(token).digest('hex'),
            publicTokenExpiresAt: expiresAt,
        },
    });
    return `${baseUrl.replace(/\/+$/, '')}/api/public/purchase-requests/${token}`;
};
exports.createPublicPurchaseRequestLink = createPublicPurchaseRequestLink;
const sendShortageRequest = async (request, recipient) => {
    if (!recipient.whatsappOptIn || !recipient.whatsappNumber)
        return { sent: false, reason: 'no_opt_in_or_number' };
    if (!isWhatsAppConfigured())
        return { sent: false, reason: 'not_configured' };
    const link = await (0, exports.createPublicPurchaseRequestLink)(request.id);
    const config = getWhatsAppConfig();
    if (!config.graphVersion || !config.phoneNumberId || !config.accessToken) {
        return { sent: false, reason: 'not_configured' };
    }
    const pdf = await createPurchaseRequestPdf(request);
    const fileName = `${request.requestNumber}.pdf`;
    const documentId = await uploadPdf(config.phoneNumberId, fileName, pdf);
    const template = process.env.WHATSAPP_SHORTAGE_PDF_TEMPLATE || 'stock_shortage_request_pdf_ar';
    return sendDocumentTemplate(recipient.whatsappNumber, template, [
        request.supplier?.name || '',
        request.requestNumber,
        String(request.items?.length || 0),
    ], documentId, fileName, link.split('/').pop() || '');
};
exports.sendShortageRequest = sendShortageRequest;
const findPublicPurchaseRequest = async (token) => {
    const hash = (0, crypto_1.createHash)('sha256').update(token).digest('hex');
    return prisma_1.prisma.purchaseRequest.findFirst({
        where: {
            publicTokenHash: hash,
            publicTokenExpiresAt: { gt: new Date() },
        },
        include: { supplier: true, items: { include: { item: true } }, warehouse: true },
    });
};
exports.findPublicPurchaseRequest = findPublicPurchaseRequest;
const hashPublicToken = (token) => (0, crypto_1.createHash)('sha256').update(token).digest('hex');
exports.hashPublicToken = hashPublicToken;
const escapeWhatsAppHtml = (value) => value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
})[character] || character);
exports.escapeWhatsAppHtml = escapeWhatsAppHtml;
