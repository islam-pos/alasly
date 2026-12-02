"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateToken = exports.requirePermission = exports.loadUserPermissions = exports.authenticate = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const prisma_1 = require("../lib/prisma");
const getJwtSecret = () => {
    const secret = process.env.JWT_SECRET;
    if (!secret || Buffer.byteLength(secret) < 32) {
        throw new Error('JWT_SECRET must contain at least 32 bytes');
    }
    return secret;
};
const authenticate = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'غير مصرح لك بالدخول، يرجى تسجيل الدخول أولاً' });
    }
    try {
        const decoded = jsonwebtoken_1.default.verify(authHeader.slice('Bearer '.length), getJwtSecret());
        if (typeof decoded === 'string' ||
            typeof decoded.id !== 'string' ||
            typeof decoded.username !== 'string' ||
            typeof decoded.role !== 'string') {
            return res.status(401).json({ error: 'رمز الدخول غير صالح أو منتهي الصلاحية' });
        }
        let mustChangePassword = decoded.mustChangePassword === true;
        if (decoded.username === 'admin' && !mustChangePassword) {
            try {
                const account = await prisma_1.prisma.user.findUnique({
                    where: { id: decoded.id },
                    select: { active: true, mustChangePassword: true },
                });
                if (!account?.active) {
                    return res.status(401).json({ error: 'الحساب غير موجود أو غير نشط' });
                }
                mustChangePassword = account.mustChangePassword;
            }
            catch (error) {
                console.error('Could not verify temporary administrator access:', error);
                return res.status(500).json({ error: 'تعذر التحقق من حالة الحساب' });
            }
        }
        req.user = {
            id: decoded.id,
            username: decoded.username,
            role: decoded.role,
            ...(typeof decoded.branchId === 'string' ? { branchId: decoded.branchId } : {}),
            ...(mustChangePassword ? { mustChangePassword: true } : {}),
        };
        if (req.user.mustChangePassword
            && !((req.method === 'GET' && req.path === '/me')
                || (req.method === 'POST' && req.path === '/change-initial-password'))) {
            return res.status(403).json({ error: 'يجب تغيير كلمة المرور المؤقتة قبل استخدام النظام' });
        }
        return next();
    }
    catch {
        return res.status(401).json({ error: 'رمز الدخول غير صالح أو منتهي الصلاحية' });
    }
};
exports.authenticate = authenticate;
const loadUserPermissions = async (req, res, next) => {
    try {
        if (!req.user?.id) {
            return res.status(401).json({ error: 'غير مصرح لك بالدخول، يرجى تسجيل الدخول أولاً' });
        }
        const user = await prisma_1.prisma.user.findUnique({
            where: { id: req.user.id },
            include: { role: true },
        });
        if (!user || !user.active) {
            return res.status(401).json({ error: 'الحساب غير موجود أو غير نشط' });
        }
        req.authenticatedRole = user.role.name;
        req.rolePermissions = JSON.parse(user.permissionOverrides ?? user.role.permissions);
        next();
    }
    catch (error) {
        next(error);
    }
};
exports.loadUserPermissions = loadUserPermissions;
const requirePermission = (permission) => (req, res, next) => {
    if (req.authenticatedRole === 'admin' || req.rolePermissions?.includes(permission)) {
        return next();
    }
    return res.status(403).json({ error: 'ليس لديك صلاحية لتنفيذ هذا الإجراء' });
};
exports.requirePermission = requirePermission;
const generateToken = (payload) => {
    return jsonwebtoken_1.default.sign(payload, getJwtSecret(), { expiresIn: '7d' });
};
exports.generateToken = generateToken;
