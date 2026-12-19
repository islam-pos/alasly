import { createDecipheriv, createHash } from 'node:crypto';
import { prisma } from '../lib/prisma';

const decryptKey = (encryptedKey: string | null): string | undefined => {
  if (!encryptedKey) return undefined;
  try {
    const [ivValue, tagValue, encryptedValue] = encryptedKey.split('.');
    if (!ivValue || !tagValue || !encryptedValue) return undefined;
    const secret = createHash('sha256').update(process.env.JWT_SECRET || 'alasly-ai-settings').digest();
    const decipher = createDecipheriv('aes-256-gcm', secret, Buffer.from(ivValue, 'base64'));
    decipher.setAuthTag(Buffer.from(tagValue, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(encryptedValue, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return undefined;
  }
};

export const getGeminiConfig = async () => {
  const setting = await prisma.aiSetting.findUnique({ where: { id: 1 } });
  return {
    apiKey: decryptKey(setting?.encryptedKey || null) || process.env.GEMINI_API_KEY,
    model: setting?.model?.trim() || process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
    enableSearch: setting?.enableSearch || process.env.GEMINI_SEARCH_ENABLED === 'true',
  };
};
