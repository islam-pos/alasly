"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.prisma = void 0;
const prisma_client_1 = require("./prisma-client");
exports.prisma = new prisma_client_1.PrismaClient({
    log: ['error', 'warn'],
});
