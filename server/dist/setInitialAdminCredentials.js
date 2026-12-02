"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const prisma_1 = require("./lib/prisma");
const passwordPolicy_1 = require("./lib/passwordPolicy");
const setInitialAdminCredentials = async () => {
    const initialAdminPassword = process.env.INITIAL_ADMIN_PASSWORD;
    if (!(0, passwordPolicy_1.isValidPassword)(initialAdminPassword)) {
        throw new Error('INITIAL_ADMIN_PASSWORD must be 4-15 alphanumeric characters');
    }
    const admin = await prisma_1.prisma.user.findUnique({ where: { username: 'admin' } });
    if (!admin)
        throw new Error('The admin account was not found');
    await prisma_1.prisma.user.update({
        where: { id: admin.id },
        data: {
            passwordHash: await bcryptjs_1.default.hash(initialAdminPassword, 12),
            mustChangePassword: true,
            failedLoginAttempts: 0,
            loginLockedUntil: null,
        },
    });
};
setInitialAdminCredentials()
    .catch((error) => {
    console.error('Could not set the temporary admin credentials:', error);
    process.exitCode = 1;
})
    .finally(() => prisma_1.prisma.$disconnect());
