"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const posQuickPurchaseAccess_1 = require("./posQuickPurchaseAccess");
(0, node_test_1.default)('quick purchase is unavailable to POS-only cashiers', () => {
    strict_1.default.equal((0, posQuickPurchaseAccess_1.canUsePosQuickPurchase)('cashier', ['pos_access']), false);
    strict_1.default.equal((0, posQuickPurchaseAccess_1.canUsePosQuickPurchase)('buyer', ['manage_purchases', 'manage_items']), false);
    strict_1.default.equal((0, posQuickPurchaseAccess_1.canUsePosQuickPurchase)('buyer', ['manage_purchases', 'manage_items', 'manage_item_prices']), true);
});
(0, node_test_1.default)('cash payment requires cashbox access while administrators retain access', () => {
    strict_1.default.equal((0, posQuickPurchaseAccess_1.canPayPosQuickPurchaseCash)('buyer', ['manage_purchases']), false);
    strict_1.default.equal((0, posQuickPurchaseAccess_1.canPayPosQuickPurchaseCash)('cashier', ['manage_cashbox']), true);
    strict_1.default.equal((0, posQuickPurchaseAccess_1.canPayPosQuickPurchaseCash)('admin'), true);
    strict_1.default.equal((0, posQuickPurchaseAccess_1.canUsePosQuickPurchase)('admin'), true);
});
(0, node_test_1.default)('supplier prices stay hidden unless the user can manage purchases and item prices', () => {
    strict_1.default.equal((0, posQuickPurchaseAccess_1.canSeePosSupplierOffers)('cashier', ['pos_access', 'manage_item_prices']), false);
    strict_1.default.equal((0, posQuickPurchaseAccess_1.canSeePosSupplierOffers)('buyer', ['manage_purchases']), false);
    strict_1.default.equal((0, posQuickPurchaseAccess_1.canSeePosSupplierOffers)('buyer', ['manage_purchases', 'manage_item_prices']), true);
});
