"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const costDataAccess_1 = require("./costDataAccess");
(0, node_test_1.default)('cost visibility is granted only to authorized financial and purchasing roles', () => {
    strict_1.default.equal((0, costDataAccess_1.canViewCostData)({ authenticatedRole: 'cashier', rolePermissions: ['pos_access'] }), false);
    strict_1.default.equal((0, costDataAccess_1.canViewCostData)({ authenticatedRole: 'stockkeeper', rolePermissions: ['manage_inventory'] }), false);
    strict_1.default.equal((0, costDataAccess_1.canViewCostData)({ authenticatedRole: 'buyer', rolePermissions: ['manage_purchases'] }), true);
    strict_1.default.equal((0, costDataAccess_1.canViewCostData)({ authenticatedRole: 'admin', rolePermissions: [] }), true);
});
(0, node_test_1.default)('hides item cost values while preserving public sale prices', () => {
    strict_1.default.deepEqual((0, costDataAccess_1.hideItemCostFields)({
        id: 'item-1',
        purchasePrice: 70,
        avgCost: 65,
        sellPrice: 100,
    }), {
        id: 'item-1',
        sellPrice: 100,
    });
});
(0, node_test_1.default)('hides invoice line costs and nested item costs without mutating the invoice', () => {
    const invoice = {
        invoiceNumber: 'POS-1',
        items: [{
                quantity: 1,
                unitPrice: 100,
                costPrice: 65,
                item: { id: 'item-1', avgCost: 65, purchasePrice: 70, sellPrice: 100 },
            }],
    };
    strict_1.default.deepEqual((0, costDataAccess_1.hideSalesInvoiceCostFields)(invoice), {
        invoiceNumber: 'POS-1',
        items: [{
                quantity: 1,
                unitPrice: 100,
                item: { id: 'item-1', sellPrice: 100 },
            }],
    });
    strict_1.default.equal(invoice.items[0].costPrice, 65);
});
