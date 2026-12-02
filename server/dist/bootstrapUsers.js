"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const crypto_1 = require("crypto");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const prisma_1 = require("./lib/prisma");
const passwordPolicy_1 = require("./lib/passwordPolicy");
const initializeUserPasswords = async () => {
    const adminPassword = process.env.INITIAL_ADMIN_PASSWORD;
    if (!(0, passwordPolicy_1.isValidPassword)(adminPassword)) {
        throw new Error('INITIAL_ADMIN_PASSWORD must be 4-15 alphanumeric characters');
    }
    const users = await prisma_1.prisma.user.findMany({ select: { id: true, username: true } });
    const admin = users.find((user) => user.username === 'admin');
    if (!admin)
        throw new Error('The existing admin user was not found');
    const updates = await Promise.all(users.map(async (user) => ({
        where: { id: user.id },
        data: {
            passwordHash: await bcryptjs_1.default.hash(user.id === admin.id ? adminPassword : (0, crypto_1.randomBytes)(32).toString('base64url'), 12),
            ...(user.id === admin.id ? { mustChangePassword: true } : {}),
        },
    })));
    await prisma_1.prisma.$transaction(updates.map((update) => prisma_1.prisma.user.update(update)));
};
initializeUserPasswords()
    .catch((error) => {
    console.error('Initial account security setup failed:', error);
    process.exitCode = 1;
})
    .finally(() => prisma_1.prisma.$disconnect());
