"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const permissions_1 = require("./permissions");
(0, node_test_1.default)('workshop employee lookup requires workshop access and does not expose the full HR endpoint', () => {
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/master/workshop-employees', 'GET'), ['manage_workshop']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/master/employees', 'GET'), ['manage_employees']);
});
(0, node_test_1.default)('assistant chat needs no data permission while inventory search requires inventory access', () => {
    strict_1.default.equal((0, permissions_1.getRequiredPermissions)('/assistant/chat', 'POST'), null);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/assistant/inventory-search', 'POST'), ['manage_inventory']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/assistant/repair-customers', 'GET'), ['manage_workshop']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/assistant/repair-vehicles', 'GET'), ['manage_workshop']);
});
(0, node_test_1.default)('mechanic trial issues are limited to point-of-sale access', () => {
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/sales/pos/trial-issues', 'POST'), ['pos_access', 'manage_sales']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/sales/pos/payment-banks', 'GET'), ['pos_access', 'manage_sales']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/financials/cheques', 'GET'), ['manage_banks']);
});
(0, node_test_1.default)('zakat and partner accounting require accounting permission', () => {
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/accounting/zakat', 'GET'), ['manage_accounting']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/accounting/partners/distributions', 'POST'), ['manage_accounting']);
});
(0, node_test_1.default)('payroll adjustments and payroll employee lookup require payroll access', () => {
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/hr/salary-adjustments', 'GET'), ['manage_payroll']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/hr/salary-adjustments', 'POST'), ['manage_payroll']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/hr/payroll/employees', 'GET'), ['manage_payroll']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/hr/advances', 'GET'), ['manage_payroll']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/hr/advances/advance-id/repay', 'POST'), ['manage_payroll']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/hr/custody', 'GET'), ['manage_employees']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/hr/custody/custody-id/return', 'POST'), ['manage_employees']);
});
(0, node_test_1.default)('credit limit edits inherit customer and supplier master-data permissions', () => {
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/master/customers/customer-id/credit-limit', 'PATCH'), ['manage_sales', 'manage_workshop', 'manage_purchases']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/master/suppliers/supplier-id/credit-limit', 'PATCH'), ['manage_purchases', 'manage_expenses']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/inventory/items/item-id/prices', 'PUT'), ['manage_inventory']);
});
(0, node_test_1.default)('manual WhatsApp document sends require the matching business permission', () => {
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/settings/integrations/documents/salesInvoice/invoice-id/send', 'POST'), ['manage_sales']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/settings/integrations/documents/repairOrder/order-id/send', 'POST'), ['manage_workshop', 'manage_jobcards']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/settings/integrations/documents/purchaseReturn/return-id/send', 'POST'), ['manage_purchases']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/settings/integrations/documents/queue', 'GET'), ['manage_settings']);
});
(0, node_test_1.default)('repair part deletion requires workshop management access', () => {
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/workshop/job-cards/order-id/parts/part-id', 'DELETE'), ['manage_workshop', 'manage_jobcards']);
});
(0, node_test_1.default)('commission management requires payroll access', () => {
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/hr/commissions', 'GET'), ['manage_payroll']);
    strict_1.default.deepEqual((0, permissions_1.getRequiredPermissions)('/hr/commissions/commission-id', 'PUT'), ['manage_payroll']);
});
