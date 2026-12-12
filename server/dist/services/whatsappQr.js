"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.startWhatsappQrSessionIfPresent = exports.sendWhatsappQrImage = exports.sendWhatsappQrDocument = exports.sendWhatsappQrMessage = exports.disconnectWhatsappQr = exports.startWhatsappQrPairing = exports.getWhatsappQrStatus = void 0;
const baileys_1 = __importStar(require("@whiskeysockets/baileys"));
const boom_1 = require("@hapi/boom");
const pino_1 = __importDefault(require("pino"));
const qrcode_1 = __importDefault(require("qrcode"));
const crypto_1 = require("crypto");
const prisma_1 = require("../lib/prisma");
const logger = (0, pino_1.default)({ level: 'warn' });
const status = { connected: false, connecting: false, phoneNumber: '', qrCode: null, error: null };
let socket = null;
let generation = 0;
let reconnectTimer = null;
let initialConnectionStarted = false;
const encryptionKey = () => {
    const secret = process.env.JWT_SECRET;
    if (!secret || Buffer.byteLength(secret) < 32) {
        throw new Error('JWT_SECRET must contain at least 32 bytes to encrypt WhatsApp session data');
    }
    return (0, crypto_1.scryptSync)(secret, 'alasly-whatsapp-qr-session-v1', 32);
};
const encrypt = (value) => {
    const iv = (0, crypto_1.randomBytes)(12);
    const cipher = (0, crypto_1.createCipheriv)('aes-256-gcm', encryptionKey(), iv);
    const plaintext = JSON.stringify(value, baileys_1.BufferJSON.replacer);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${encrypted.toString('base64')}`;
};
const decrypt = (value) => {
    const [version, iv, tag, data] = value.split(':');
    if (version !== 'v1' || !iv || !tag || !data)
        throw new Error('WhatsApp session data has an unsupported format');
    const decipher = (0, crypto_1.createDecipheriv)('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    const plaintext = Buffer.concat([
        decipher.update(Buffer.from(data, 'base64')),
        decipher.final(),
    ]).toString('utf8');
    return JSON.parse(plaintext, baileys_1.BufferJSON.reviver);
};
const readAuthData = async (key) => {
    const row = await prisma_1.prisma.whatsappAuthData.findUnique({ where: { key } });
    return row ? decrypt(row.encryptedValue) : null;
};
const saveAuthData = async (key, value) => {
    await prisma_1.prisma.whatsappAuthData.upsert({
        where: { key },
        create: { key, encryptedValue: encrypt(value) },
        update: { encryptedValue: encrypt(value) },
    });
};
const createAuthState = async () => {
    const creds = await readAuthData('creds') || (0, baileys_1.initAuthCreds)();
    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const values = await Promise.all(ids.map(async (id) => [
                        id,
                        await readAuthData(`key:${type}:${id}`),
                    ]));
                    const result = {};
                    for (const [id, value] of values) {
                        if (!value)
                            continue;
                        if (type === 'app-state-sync-key') {
                            result[id] = baileys_1.proto.Message.AppStateSyncKeyData.fromObject(value);
                        }
                        else {
                            result[id] = value;
                        }
                    }
                    return result;
                },
                set: async (data) => {
                    await prisma_1.prisma.$transaction(async (tx) => {
                        for (const [type, entries] of Object.entries(data)) {
                            for (const [id, value] of Object.entries(entries || {})) {
                                const key = `key:${type}:${id}`;
                                if (value) {
                                    await tx.whatsappAuthData.upsert({
                                        where: { key },
                                        create: { key, encryptedValue: encrypt(value) },
                                        update: { encryptedValue: encrypt(value) },
                                    });
                                }
                                else {
                                    await tx.whatsappAuthData.deleteMany({ where: { key } });
                                }
                            }
                        }
                    });
                },
                clear: async () => {
                    await prisma_1.prisma.whatsappAuthData.deleteMany({ where: { key: { not: 'creds' } } });
                },
            },
        },
        saveCreds: () => saveAuthData('creds', creds),
    };
};
const clearSession = async () => {
    await prisma_1.prisma.whatsappAuthData.deleteMany();
};
const connect = async () => {
    if (socket || status.connecting)
        return;
    status.connecting = true;
    const currentGeneration = ++generation;
    try {
        const auth = await createAuthState();
        if (currentGeneration !== generation)
            return;
        const latestVersion = await (0, baileys_1.fetchLatestBaileysVersion)({ timeout: 8000 });
        if (!latestVersion.isLatest) {
            console.warn('Could not fetch the latest WhatsApp Web protocol version; using Baileys bundled version:', latestVersion.error);
        }
        if (currentGeneration !== generation)
            return;
        const client = (0, baileys_1.default)({
            auth: auth.state,
            logger,
            version: latestVersion.version,
            printQRInTerminal: false,
            browser: baileys_1.Browsers.ubuntu('Chrome'),
            shouldSyncHistoryMessage: () => false,
            syncFullHistory: false,
        });
        socket = client;
        client.ev.on('creds.update', () => {
            void auth.saveCreds().catch((error) => {
                console.error('Failed to persist encrypted WhatsApp credentials:', error);
            });
        });
        client.ev.on('connection.update', (update) => {
            if (currentGeneration !== generation)
                return;
            if (update.qr) {
                status.qrCode = null;
                status.error = null;
                void qrcode_1.default.toDataURL(update.qr, { errorCorrectionLevel: 'M', margin: 2 })
                    .then((qrCode) => {
                    if (currentGeneration === generation)
                        status.qrCode = qrCode;
                })
                    .catch((error) => {
                    status.error = 'تعذر إنشاء رمز QR، أعد المحاولة';
                    console.error('Failed to generate WhatsApp pairing QR code:', error);
                });
            }
            if (update.connection === 'open') {
                status.connected = true;
                status.connecting = false;
                status.qrCode = null;
                status.error = null;
                status.phoneNumber = client.user?.jid?.split('@')[0]
                    || client.user?.id.split(':')[0].split('@')[0]
                    || '';
                return;
            }
            if (update.connection !== 'close')
                return;
            status.connected = false;
            status.connecting = false;
            status.qrCode = null;
            socket = null;
            const disconnectCode = update.lastDisconnect?.error
                ? new boom_1.Boom(update.lastDisconnect.error).output.statusCode
                : undefined;
            const disconnectError = update.lastDisconnect?.error;
            const disconnectMessage = disconnectError instanceof Error
                ? disconnectError.message
                : String(disconnectError || 'WhatsApp closed the connection without a reason');
            console.error('WhatsApp QR connection closed:', {
                code: disconnectCode,
                message: disconnectMessage.slice(0, 240),
            });
            if (disconnectCode === baileys_1.DisconnectReason.loggedOut) {
                status.phoneNumber = '';
                status.error = 'انتهى ربط WhatsApp؛ أعد إنشاء رمز QR لإعادة الربط';
                void clearSession().catch((error) => console.error('Failed to clear logged-out WhatsApp session:', error));
                return;
            }
            status.connecting = true;
            status.error = `انقطع اتصال WhatsApp (رمز ${disconnectCode ?? 'غير معروف'}): ${disconnectMessage.slice(0, 180)}`;
            if (!reconnectTimer) {
                reconnectTimer = setTimeout(() => {
                    reconnectTimer = null;
                    status.connecting = false;
                    void connect().catch((error) => console.error('Failed to reconnect WhatsApp session:', error));
                }, 3000);
            }
        });
    }
    catch (error) {
        if (currentGeneration !== generation)
            return;
        status.connecting = false;
        status.connected = false;
        status.error = 'تعذر بدء اتصال WhatsApp';
        throw error;
    }
};
const getWhatsappQrStatus = async () => ({
    ...status,
    recipientPhone: (await prisma_1.prisma.notificationIntegration.findUnique({
        where: { id: 1 },
        select: { whatsappPhone: true },
    }))?.whatsappPhone || '',
});
exports.getWhatsappQrStatus = getWhatsappQrStatus;
const startWhatsappQrPairing = async () => {
    await prisma_1.prisma.notificationIntegration.upsert({
        where: { id: 1 },
        create: { id: 1, whatsapp: null },
        update: { whatsapp: null },
    });
    if (status.connected)
        throw new Error('WhatsApp is already connected; disconnect before pairing another account');
    if (socket || status.connecting) {
        return (0, exports.getWhatsappQrStatus)();
    }
    status.error = null;
    await connect();
    return (0, exports.getWhatsappQrStatus)();
};
exports.startWhatsappQrPairing = startWhatsappQrPairing;
const disconnectWhatsappQr = async () => {
    generation += 1;
    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }
    const currentSocket = socket;
    socket = null;
    status.connected = false;
    status.connecting = false;
    status.phoneNumber = '';
    status.qrCode = null;
    status.error = null;
    await clearSession();
    if (currentSocket) {
        await currentSocket.logout().catch((error) => {
            console.error('WhatsApp logout failed after local session removal:', error);
        });
    }
    return (0, exports.getWhatsappQrStatus)();
};
exports.disconnectWhatsappQr = disconnectWhatsappQr;
const normalizeQrPhone = (phoneNumber) => {
    const digits = phoneNumber.replace(/\D/g, '');
    if (!/^\d{8,15}$/.test(digits))
        throw new Error('WhatsApp phone number must use international digits');
    return digits.startsWith('0') ? `20${digits.slice(1)}` : digits;
};
const sendWhatsappQrMessage = async (phoneNumber, text) => {
    if (!status.connected || !socket)
        throw new Error('WhatsApp QR account is not connected');
    const digits = normalizeQrPhone(phoneNumber);
    const target = digits === status.phoneNumber && socket.user?.lid
        ? socket.user.lid
        : `${digits}@s.whatsapp.net`;
    await socket.sendMessage(target, { text: text.slice(0, 3900) });
};
exports.sendWhatsappQrMessage = sendWhatsappQrMessage;
const sendWhatsappQrDocument = async (phoneNumber, fileName, content, caption) => {
    if (!status.connected || !socket)
        throw new Error('WhatsApp QR account is not connected');
    const digits = normalizeQrPhone(phoneNumber);
    await socket.sendMessage(`${digits}@s.whatsapp.net`, {
        document: content,
        mimetype: 'application/pdf',
        fileName,
        caption: caption.slice(0, 3900),
    });
};
exports.sendWhatsappQrDocument = sendWhatsappQrDocument;
const sendWhatsappQrImage = async (phoneNumber, content, mimeType, caption) => {
    if (!status.connected || !socket)
        throw new Error('WhatsApp QR account is not connected');
    const digits = normalizeQrPhone(phoneNumber);
    await socket.sendMessage(`${digits}@s.whatsapp.net`, {
        image: content,
        mimetype: mimeType,
        caption: caption.slice(0, 3900),
    });
};
exports.sendWhatsappQrImage = sendWhatsappQrImage;
const startWhatsappQrSessionIfPresent = async () => {
    if (initialConnectionStarted)
        return;
    initialConnectionStarted = true;
    const savedCreds = await prisma_1.prisma.whatsappAuthData.findUnique({ where: { key: 'creds' } });
    if (!savedCreds)
        return;
    try {
        await connect();
    }
    catch (error) {
        console.error('Failed to restore WhatsApp QR session:', error);
    }
};
exports.startWhatsappQrSessionIfPresent = startWhatsappQrSessionIfPresent;
