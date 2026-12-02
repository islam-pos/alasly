"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const prisma_1 = require("./lib/prisma");
const passwordReset_1 = require("./services/passwordReset");
const resetAdminPassword = async () => {
    const password = process.env.ADMIN_RESET_PASSWORD;
    if (!(0, passwordReset_1.isValidPasswordReset)(password)) {
        throw new Error(`ADMIN_RESET_PASSWORD: ${passwordReset_1.PASSWORD_RESET_POLICY_MESSAGE}`);
    }
    const admin = await prisma_1.prisma.user.findUnique({
        where: { username: 'admin' },
        select: { id: true },
    });
    if (!admin)
        throw new Error('The admin account was not found');
    await prisma_1.prisma.user.update({
        where: { id: admin.id },
        data: {
            passwordHash: await bcryptjs_1.default.hash(password, 12),
            mustChangePassword: true,
            failedLoginAttempts: 0,
            loginLockedUntil: null,
        },
    });
    console.info('Administrator password reset completed. Sign in as admin and change it immediately.');
};
resetAdminPassword()
    .catch((error) => {
    console.error('Could not reset the administrator password:', error);
    process.exitCode = 1;
})
    .finally(() => prisma_1.prisma.$disconnect());
