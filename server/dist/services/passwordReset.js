"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getPasswordResetApproverEmail = exports.sendPasswordResetLinkEmail = exports.sendPasswordResetApprovalEmail = exports.isValidPasswordReset = exports.hashPasswordResetToken = exports.createPasswordResetToken = exports.isPasswordResetEmailConfigured = exports.PASSWORD_RESET_POLICY_MESSAGE = void 0;
const node_crypto_1 = require("node:crypto");
const nodemailer_1 = __importDefault(require("nodemailer"));
const passwordPolicy_1 = require("../lib/passwordPolicy");
exports.PASSWORD_RESET_POLICY_MESSAGE = 'يجب أن تتكون كلمة المرور من 12 إلى 15 خانة من الأحرف الإنجليزية والأرقام، وألا تكون admin';
const escapeHtml = (value) => value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
})[character] || character);
const getMailConfig = () => {
    const host = process.env.SMTP_HOST?.trim();
    const port = Number(process.env.SMTP_PORT);
    const user = process.env.SMTP_USER?.trim();
    const password = process.env.SMTP_PASSWORD;
    const from = process.env.SMTP_FROM?.trim();
    const approverEmail = process.env.PASSWORD_RESET_APPROVER_EMAIL?.trim();
    const appUrl = process.env.PUBLIC_APP_URL?.trim();
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !user || !password || !from || !approverEmail || !appUrl) {
        return null;
    }
    let baseUrl;
    try {
        baseUrl = new URL(appUrl);
    }
    catch {
        return null;
    }
    if (baseUrl.protocol !== 'https:' && baseUrl.hostname !== 'localhost')
        return null;
    return {
        host,
        port,
        secure: process.env.SMTP_SECURE === 'true',
        user,
        password,
        from,
        approverEmail,
        baseUrl,
    };
};
const isPasswordResetEmailConfigured = () => Boolean(getMailConfig());
exports.isPasswordResetEmailConfigured = isPasswordResetEmailConfigured;
const createPasswordResetToken = () => (0, node_crypto_1.randomBytes)(32).toString('base64url');
exports.createPasswordResetToken = createPasswordResetToken;
const hashPasswordResetToken = (token) => (0, node_crypto_1.createHash)('sha256').update(token).digest('hex');
exports.hashPasswordResetToken = hashPasswordResetToken;
const isValidPasswordReset = (password) => (0, passwordPolicy_1.isValidPassword)(password) && password.length >= 12 && password.toLowerCase() !== 'admin';
exports.isValidPasswordReset = isValidPasswordReset;
const sendMail = async (to, subject, text, html) => {
    const config = getMailConfig();
    if (!config)
        throw new Error('Password reset email is not configured');
    const transporter = nodemailer_1.default.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        auth: { user: config.user, pass: config.password },
    });
    await transporter.sendMail({ from: config.from, to, subject, text, html });
};
const sendPasswordResetApprovalEmail = async (username, token) => {
    const config = getMailConfig();
    if (!config)
        throw new Error('Password reset email is not configured');
    const link = new URL('/password-reset/approval', config.baseUrl);
    link.hash = `token=${encodeURIComponent(token)}`;
    const safeUsername = escapeHtml(username);
    await sendMail(config.approverEmail, 'طلب موافقة لإعادة تعيين كلمة مرور AutoCare', `ورد طلب إعادة تعيين كلمة مرور المستخدم ${username}. راجع الطلب ووافق أو ارفض من الرابط التالي: ${link.toString()}`, `<div dir="rtl" style="font:16px Arial,sans-serif;color:#0f172a"><h2>طلب إعادة تعيين كلمة المرور</h2><p>طلب المستخدم <strong>${safeUsername}</strong> إعادة تعيين كلمة المرور.</p><p><a href="${escapeHtml(link.toString())}">مراجعة الطلب والموافقة أو الرفض</a></p><p>صلاحية الرابط 30 دقيقة، ولا يؤدي فتحه وحده إلى اعتماد الطلب.</p></div>`);
};
exports.sendPasswordResetApprovalEmail = sendPasswordResetApprovalEmail;
const sendPasswordResetLinkEmail = async (email, username, token) => {
    const config = getMailConfig();
    if (!config)
        throw new Error('Password reset email is not configured');
    const link = new URL('/password-reset', config.baseUrl);
    link.hash = `token=${encodeURIComponent(token)}`;
    const safeUsername = escapeHtml(username);
    await sendMail(email, 'رابط إعادة تعيين كلمة مرور AutoCare', `مرحباً ${username}، استخدم الرابط التالي لتعيين كلمة مرور جديدة. الرابط صالح لمدة 20 دقيقة ويستخدم مرة واحدة: ${link.toString()}`, `<div dir="rtl" style="font:16px Arial,sans-serif;color:#0f172a"><h2>إعادة تعيين كلمة المرور</h2><p>مرحباً ${safeUsername}، وافق مدير النظام على طلبك.</p><p><a href="${escapeHtml(link.toString())}">تعيين كلمة مرور جديدة</a></p><p>الرابط صالح لمدة 20 دقيقة ويستخدم مرة واحدة. إذا لم تطلب إعادة التعيين، تجاهل هذه الرسالة.</p></div>`);
};
exports.sendPasswordResetLinkEmail = sendPasswordResetLinkEmail;
const getPasswordResetApproverEmail = () => getMailConfig()?.approverEmail || null;
exports.getPasswordResetApproverEmail = getPasswordResetApproverEmail;
