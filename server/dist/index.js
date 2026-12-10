"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
const fs_1 = require("fs");
const auth_1 = __importDefault(require("./routes/auth"));
const accounting_1 = __importDefault(require("./routes/accounting"));
const dashboard_1 = __importDefault(require("./routes/dashboard"));
const masterData_1 = __importDefault(require("./routes/masterData"));
const items_1 = __importDefault(require("./routes/items"));
const purchases_1 = __importDefault(require("./routes/purchases"));
const sales_1 = __importDefault(require("./routes/sales"));
const workshop_1 = __importDefault(require("./routes/workshop"));
const inventory_1 = __importDefault(require("./routes/inventory"));
const financials_1 = __importDefault(require("./routes/financials"));
const hr_1 = __importDefault(require("./routes/hr"));
const reports_1 = __importDefault(require("./routes/reports"));
const profits_1 = __importDefault(require("./routes/profits"));
const search_1 = __importDefault(require("./routes/search"));
const settings_1 = __importDefault(require("./routes/settings"));
const publicPurchaseRequests_1 = __importDefault(require("./routes/publicPurchaseRequests"));
const publicRepairApprovals_1 = __importDefault(require("./routes/publicRepairApprovals"));
const publicCustomerPortal_1 = __importDefault(require("./routes/publicCustomerPortal"));
const operational_1 = __importDefault(require("./routes/operational"));
const assistant_1 = __importDefault(require("./routes/assistant"));
const backups_1 = __importDefault(require("./routes/backups"));
const auth_2 = require("./middleware/auth");
const permissions_1 = require("./middleware/permissions");
const egyptianLocationDefaults_1 = require("./migrations/egyptianLocationDefaults");
const notifications_1 = require("./services/notifications");
const whatsappQr_1 = require("./services/whatsappQr");
const telegramQr_1 = require("./services/telegramQr");
const requestContext_1 = require("./middleware/requestContext");
const idempotency_1 = require("./middleware/idempotency");
const backups_2 = require("./services/backups");
dotenv_1.default.config();
if (!process.env.JWT_SECRET || Buffer.byteLength(process.env.JWT_SECRET) < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes before the server can start');
}
const app = (0, express_1.default)();
const PORT = process.env.PORT || 5000;
// Middleware
app.use((0, cors_1.default)());
app.use('/api/items/import', express_1.default.json({ limit: '10mb' }));
app.use('/api/workshop/job-cards', express_1.default.json({ limit: '5mb' }));
app.use('/api/financials/banks', express_1.default.json({ limit: '8mb' }));
app.use('/api/purchases/supplier-price-comparisons', express_1.default.json({ limit: '2mb' }));
app.use(express_1.default.json());
// Request logger for audit and debugging
app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
    next();
});
// Health check
app.get('/api/health', (req, res) => {
    if ((0, fs_1.existsSync)((0, backups_2.getRestoreMarkerPath)())) {
        return res.status(503).json({
            status: 'restore_pending',
            system: 'AutoCare ERP Server',
            message: 'A backup restore is pending; restart the service to apply it.',
            time: new Date().toISOString(),
        });
    }
    res.json({
        status: 'ok',
        system: 'AutoCare ERP Server',
        version: '1.0.0',
        time: new Date().toISOString(),
    });
});
app.use('/api', (req, res, next) => {
    if (!(0, fs_1.existsSync)((0, backups_2.getRestoreMarkerPath)()) || req.path.startsWith('/backups'))
        return next();
    return res.status(503).json({
        error: 'النظام في وضع الصيانة لاستعادة نسخة احتياطية؛ أعد تشغيل الخدمة لتطبيق الاستعادة.',
    });
});
app.use('/api/public/purchase-requests', publicPurchaseRequests_1.default);
app.use('/api/public/repair-approvals', publicRepairApprovals_1.default);
app.use('/api/public/customer-portal', publicCustomerPortal_1.default);
// API Routes
app.use('/api/auth', auth_1.default);
app.use('/api', auth_2.authenticate);
app.use('/api', permissions_1.authorizeApiPermission);
app.use('/api', requestContext_1.withRequestContext);
app.use('/api', idempotency_1.idempotencyMiddleware);
app.use('/api/backups', backups_1.default);
app.use('/api/accounting', accounting_1.default);
app.use('/api/dashboard', dashboard_1.default);
app.use('/api/master', masterData_1.default);
app.use('/api/items', items_1.default);
app.use('/api/purchases', purchases_1.default);
app.use('/api/sales', sales_1.default);
app.use('/api/workshop', workshop_1.default);
app.use('/api/inventory', inventory_1.default);
app.use('/api/financials', financials_1.default);
app.use('/api/hr', hr_1.default);
app.use('/api/reports', reports_1.default);
app.use('/api/profits', profits_1.default);
app.use('/api/search', search_1.default);
app.use('/api/settings', settings_1.default);
app.use('/api/operational', operational_1.default);
app.use('/api/assistant', assistant_1.default);
const clientDistPath = path_1.default.resolve(__dirname, '../../client/dist');
const isStaticAssetRequest = (reqPath) => {
    if (reqPath.startsWith('/api/'))
        return true;
    if (reqPath === '/sw.js' || reqPath === '/registerSW.js' || reqPath === '/manifest.webmanifest')
        return true;
    return ['.js', '.css', '.map', '.png', '.jpg', '.jpeg', '.svg', '.ico', '.webmanifest', '.woff', '.woff2', '.ttf', '.otf', '.json'].some((ext) => reqPath.endsWith(ext));
};
const setNoCacheHeaders = (res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
};
if ((0, fs_1.existsSync)(clientDistPath)) {
    app.use(express_1.default.static(clientDistPath, {
        setHeaders: (res, filePath) => {
            if (['sw.js', 'registerSW.js', 'index.html'].includes(path_1.default.basename(filePath))) {
                setNoCacheHeaders(res);
            }
        },
    }));
    app.get('*', (req, res, next) => {
        if (isStaticAssetRequest(req.path))
            return next();
        setNoCacheHeaders(res);
        res.sendFile(path_1.default.join(clientDistPath, 'index.html'));
    });
}
// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: `المسار ${req.originalUrl} غير موجود` });
});
// Global error handler
app.use((err, req, res, next) => {
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: err.message || 'حدث خطأ غير متوقع في الخادم' });
});
(0, egyptianLocationDefaults_1.migrateEgyptianLocationDefaults)()
    .then(() => {
    app.listen(PORT, () => {
        (0, notifications_1.startNotificationScheduler)();
        (0, backups_2.startBackupScheduler)();
        void (0, whatsappQr_1.startWhatsappQrSessionIfPresent)();
        void (0, telegramQr_1.startTelegramQrSessionIfPresent)();
        console.log(`====================================================`);
        console.log(`🚗 AutoCare ERP Backend Server running on port ${PORT}`);
        console.log(`🔗 http://localhost:${PORT}`);
        console.log(`====================================================`);
    });
})
    .catch((error) => {
    console.error('Failed to migrate legacy company and branch locations:', error);
    process.exitCode = 1;
});
