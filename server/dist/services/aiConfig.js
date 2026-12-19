"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getGeminiConfig = void 0;
const node_crypto_1 = require("node:crypto");
const prisma_1 = require("../lib/prisma");
const decryptKey = (encryptedKey) => {
    if (!encryptedKey)
        return undefined;
    try {
        const [ivValue, tagValue, encryptedValue] = encryptedKey.split('.');
        if (!ivValue || !tagValue || !encryptedValue)
            return undefined;
        const secret = (0, node_crypto_1.createHash)('sha256').update(process.env.JWT_SECRET || 'alasly-ai-settings').digest();
        const decipher = (0, node_crypto_1.createDecipheriv)('aes-256-gcm', secret, Buffer.from(ivValue, 'base64'));
        decipher.setAuthTag(Buffer.from(tagValue, 'base64'));
        return Buffer.concat([decipher.update(Buffer.from(encryptedValue, 'base64')), decipher.final()]).toString('utf8');
    }
    catch {
        return undefined;
    }
};
const getGeminiConfig = async () => {
    const setting = await prisma_1.prisma.aiSetting.findUnique({ where: { id: 1 } });
    return {
        apiKey: decryptKey(setting?.encryptedKey || null) || process.env.GEMINI_API_KEY,
        model: setting?.model?.trim() || process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
        enableSearch: setting?.enableSearch || process.env.GEMINI_SEARCH_ENABLED === 'true',
    };
};
exports.getGeminiConfig = getGeminiConfig;
