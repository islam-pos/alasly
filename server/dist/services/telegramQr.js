"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.startTelegramQrSessionIfPresent = exports.sendTelegramQrMessage = exports.disconnectTelegramQr = exports.submitTelegramQrPassword = exports.startTelegramQrPairing = exports.getTelegramQrStatus = void 0;
const crypto_1 = require("crypto");
const teleproto_1 = require("teleproto");
const sessions_1 = require("teleproto/sessions");
const qrcode_1 = __importDefault(require("qrcode"));
const prisma_1 = require("../lib/prisma");
const status = {
    connected: false,
    connecting: false,
    account: '',
    qrCode: null,
    passwordRequired: false,
    passwordHint: '',
    error: null,
    configured: false,
    setupHint: '',
};
let client = null;
let generation = 0;
let abortController = null;
let passwordResolver = null;
let initialConnectionStarted = false;
const encryptionKey = () => {
    const secret = process.env.JWT_SECRET;
    if (!secret || Buffer.byteLength(secret) < 32) {
        throw new Error('JWT_SECRET must contain at least 32 bytes to encrypt Telegram session data');
    }
    return (0, crypto_1.scryptSync)(secret, 'alasly-telegram-qr-session-v1', 32);
};
const encrypt = (value) => {
    const iv = (0, crypto_1.randomBytes)(12);
    const cipher = (0, crypto_1.createCipheriv)('aes-256-gcm', encryptionKey(), iv);
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${encrypted.toString('base64')}`;
};
const decrypt = (value) => {
    const [version, iv, tag, data] = value.split(':');
    if (version !== 'v1' || !iv || !tag || !data)
        throw new Error('Telegram session data has an unsupported format');
    const decipher = (0, crypto_1.createDecipheriv)('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([
        decipher.update(Buffer.from(data, 'base64')),
        decipher.final(),
    ]).toString('utf8');
};
const apiCredentials = () => {
    const apiId = Number(process.env.TELEGRAM_API_ID);
    const apiHash = process.env.TELEGRAM_API_HASH?.trim();
    if (!Number.isInteger(apiId) || apiId <= 0 || !apiHash) {
        throw new Error('أضف TELEGRAM_API_ID و TELEGRAM_API_HASH من my.telegram.org/apps إلى متغيرات الخادم ثم أعد المحاولة');
    }
    return { apiId, apiHash };
};
const telegramSetupStatus = () => {
    const apiId = Number(process.env.TELEGRAM_API_ID);
    const apiHash = process.env.TELEGRAM_API_HASH?.trim();
    const configured = Number.isInteger(apiId) && apiId > 0 && Boolean(apiHash);
    return {
        configured,
        setupHint: configured
            ? ''
            : 'أضف TELEGRAM_API_ID و TELEGRAM_API_HASH من my.telegram.org/apps إلى إعدادات خادم النظام ثم أعد تشغيل الخادم.',
    };
};
const saveSession = async (session) => {
    await prisma_1.prisma.telegramAuthSession.upsert({
        where: { id: 1 },
        create: { id: 1, encryptedSession: session ? encrypt(session) : null },
        update: { encryptedSession: session ? encrypt(session) : null },
    });
};
const accountName = async (telegramClient) => {
    const user = await telegramClient.getMe();
    return user.username
        ? `@${user.username}`
        : [user.firstName, user.lastName].filter(Boolean).join(' ') || String(user.id);
};
const clearPendingPassword = () => {
    passwordResolver = null;
    status.passwordRequired = false;
    status.passwordHint = '';
};
const handleLogin = async (telegramClient, currentGeneration) => {
    abortController = new AbortController();
    try {
        await telegramClient.signInUserWithQrCode(apiCredentials(), {
            abortSignal: abortController.signal,
            qrCode: async ({ token }) => {
                const uri = `tg://login?token=${token.toString('base64url')}`;
                const qrCode = await qrcode_1.default.toDataURL(uri, { errorCorrectionLevel: 'M', margin: 2 });
                if (currentGeneration === generation) {
                    status.qrCode = qrCode;
                    status.passwordRequired = false;
                    status.passwordHint = '';
                    status.error = null;
                }
            },
            password: async (hint) => {
                status.passwordRequired = true;
                status.passwordHint = hint || '';
                return new Promise((resolve, reject) => {
                    passwordResolver = resolve;
                    abortController?.signal.addEventListener('abort', () => {
                        if (passwordResolver === resolve)
                            passwordResolver = null;
                        reject(new Error('Telegram QR login was cancelled'));
                    }, { once: true });
                });
            },
            onError: async (error) => {
                if (currentGeneration === generation)
                    status.error = error.message;
                return true;
            },
        });
        if (currentGeneration !== generation)
            return;
        const savedSession = telegramClient.session.save();
        if (typeof savedSession !== 'string' || !savedSession) {
            throw new Error('Telegram did not return a session to save after login');
        }
        await saveSession(savedSession);
        status.connected = true;
        status.connecting = false;
        status.account = await accountName(telegramClient);
        status.qrCode = null;
        status.passwordRequired = false;
        status.passwordHint = '';
        status.error = null;
        abortController = null;
    }
    catch (error) {
        if (currentGeneration !== generation)
            return;
        status.connected = false;
        status.connecting = false;
        status.qrCode = null;
        status.passwordRequired = false;
        status.passwordHint = '';
        status.error = error instanceof Error ? error.message : 'Telegram QR login failed';
        passwordResolver = null;
        client = null;
        abortController = null;
        await telegramClient.disconnect().catch((disconnectError) => {
            console.error('Failed to disconnect Telegram client after QR login error:', disconnectError);
        });
    }
};
const getTelegramQrStatus = async () => ({ ...status, ...telegramSetupStatus() });
exports.getTelegramQrStatus = getTelegramQrStatus;
const startTelegramQrPairing = async () => {
    if (status.connected)
        return (0, exports.getTelegramQrStatus)();
    if (status.connecting)
        return (0, exports.getTelegramQrStatus)();
    const credentials = apiCredentials();
    status.connecting = true;
    status.error = null;
    status.qrCode = null;
    const currentGeneration = ++generation;
    try {
        const telegramClient = new teleproto_1.TelegramClient(new sessions_1.StringSession(''), credentials.apiId, credentials.apiHash, {
            connectionRetries: 5,
        });
        client = telegramClient;
        await telegramClient.connect();
        if (currentGeneration !== generation)
            return (0, exports.getTelegramQrStatus)();
        handleLogin(telegramClient, currentGeneration).catch((error) => {
            console.error('Telegram QR login failed unexpectedly:', error);
        });
        return (0, exports.getTelegramQrStatus)();
    }
    catch (error) {
        if (currentGeneration === generation) {
            status.connecting = false;
            status.error = error instanceof Error ? error.message : 'Failed to connect to Telegram';
            client = null;
        }
        throw error;
    }
};
exports.startTelegramQrPairing = startTelegramQrPairing;
const submitTelegramQrPassword = async (password) => {
    if (!status.passwordRequired || !passwordResolver)
        throw new Error('Telegram is not currently requesting a two-step verification password');
    if (!password.trim())
        throw new Error('Telegram two-step verification password is required');
    const resolve = passwordResolver;
    passwordResolver = null;
    status.passwordRequired = false;
    status.passwordHint = '';
    resolve(password);
    return (0, exports.getTelegramQrStatus)();
};
exports.submitTelegramQrPassword = submitTelegramQrPassword;
const disconnectTelegramQr = async () => {
    generation += 1;
    const currentClient = client;
    const wasConnected = status.connected;
    client = null;
    abortController?.abort();
    abortController = null;
    clearPendingPassword();
    status.connected = false;
    status.connecting = false;
    status.account = '';
    status.qrCode = null;
    status.passwordRequired = false;
    status.passwordHint = '';
    status.error = null;
    await saveSession(undefined);
    if (currentClient && wasConnected) {
        try {
            await currentClient.logOut();
        }
        catch (error) {
            status.error = 'Local Telegram session was removed, but Telegram did not confirm logout';
            console.error('Telegram logout failed after local session removal:', error);
        }
    }
    else if (currentClient) {
        await currentClient.disconnect().catch((error) => {
            status.error = 'Local Telegram session was removed, but the pending connection did not close cleanly';
            console.error('Failed to disconnect pending Telegram QR session:', error);
        });
    }
    return (0, exports.getTelegramQrStatus)();
};
exports.disconnectTelegramQr = disconnectTelegramQr;
const sendTelegramQrMessage = async (text) => {
    if (!status.connected || !client)
        throw new Error('Connect Telegram by scanning the QR code first');
    await client.sendMessage('me', { message: text.slice(0, 3900) });
};
exports.sendTelegramQrMessage = sendTelegramQrMessage;
const startTelegramQrSessionIfPresent = async () => {
    if (initialConnectionStarted)
        return;
    initialConnectionStarted = true;
    const row = await prisma_1.prisma.telegramAuthSession.findUnique({ where: { id: 1 } });
    if (!row?.encryptedSession)
        return;
    const currentGeneration = ++generation;
    status.connecting = true;
    try {
        const credentials = apiCredentials();
        const telegramClient = new teleproto_1.TelegramClient(new sessions_1.StringSession(decrypt(row.encryptedSession)), credentials.apiId, credentials.apiHash, { connectionRetries: 5 });
        client = telegramClient;
        await telegramClient.connect();
        if (!await telegramClient.checkAuthorization()) {
            throw new Error('The saved Telegram session has expired; scan a new QR code');
        }
        if (currentGeneration !== generation)
            return;
        status.account = await accountName(telegramClient);
        status.connected = true;
        status.connecting = false;
        status.error = null;
    }
    catch (error) {
        status.connected = false;
        status.connecting = false;
        status.qrCode = null;
        status.error = error instanceof Error ? error.message : 'Failed to restore Telegram session';
        client = null;
        console.error('Failed to restore Telegram QR session:', error);
    }
};
exports.startTelegramQrSessionIfPresent = startTelegramQrSessionIfPresent;
