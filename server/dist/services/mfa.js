"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.decryptMfaSecret = exports.encryptMfaSecret = exports.verifyMfaCode = void 0;
const crypto_1 = require("crypto");
const getSecret = () => {
    const secret = process.env.JWT_SECRET;
    if (!secret || Buffer.byteLength(secret) < 32)
        throw new Error('JWT_SECRET must contain at least 32 bytes');
    return secret;
};
const getEncryptionKey = () => {
    const configured = process.env.MFA_ENCRYPTION_KEY || getSecret();
    if (Buffer.byteLength(configured) < 32)
        throw new Error('MFA_ENCRYPTION_KEY must contain at least 32 bytes');
    return (0, crypto_1.createHash)('sha256').update(`alasly-admin-mfa:${configured}`).digest();
};
const fromBase32 = (input) => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bits = 0;
    let value = 0;
    const bytes = [];
    for (const character of input.replace(/=+$/g, '').toUpperCase()) {
        const index = alphabet.indexOf(character);
        if (index < 0)
            throw new Error('Authenticator secret is invalid');
        value = (value << 5) | index;
        bits += 5;
        if (bits >= 8) {
            bytes.push((value >>> (bits - 8)) & 255);
            bits -= 8;
        }
    }
    return Buffer.from(bytes);
};
const verifyMfaCode = (secret, code, now = Date.now()) => {
    if (typeof code !== 'string' || !/^\d{6}$/.test(code))
        return false;
    const key = fromBase32(secret);
    const candidate = Buffer.from(code);
    for (const windowOffset of [-1, 0, 1]) {
        const counter = Math.floor(now / 30_000) + windowOffset;
        const counterBuffer = Buffer.alloc(8);
        counterBuffer.writeBigUInt64BE(BigInt(counter));
        const digest = (0, crypto_1.createHmac)('sha1', key).update(counterBuffer).digest();
        const offset = digest[digest.length - 1] & 15;
        const binary = ((digest[offset] & 127) << 24)
            | ((digest[offset + 1] & 255) << 16)
            | ((digest[offset + 2] & 255) << 8)
            | (digest[offset + 3] & 255);
        const expected = Buffer.from(String(binary % 1_000_000).padStart(6, '0'));
        if (candidate.length === expected.length && (0, crypto_1.timingSafeEqual)(candidate, expected))
            return true;
    }
    return false;
};
exports.verifyMfaCode = verifyMfaCode;
const encryptMfaSecret = (secret) => {
    const iv = (0, crypto_1.randomBytes)(12);
    const cipher = (0, crypto_1.createCipheriv)('aes-256-gcm', getEncryptionKey(), iv);
    const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
};
exports.encryptMfaSecret = encryptMfaSecret;
const decryptMfaSecret = (encrypted) => {
    const data = Buffer.from(encrypted, 'base64');
    if (data.length < 29)
        throw new Error('Stored authenticator secret is invalid');
    const decipher = (0, crypto_1.createDecipheriv)('aes-256-gcm', getEncryptionKey(), data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
};
exports.decryptMfaSecret = decryptMfaSecret;
