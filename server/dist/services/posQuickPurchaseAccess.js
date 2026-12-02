"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.canSeePosSupplierOffers = exports.canPayPosQuickPurchaseCash = exports.canUsePosQuickPurchase = void 0;
const QUICK_PURCHASE_PERMISSIONS = ['manage_purchases', 'manage_items', 'manage_item_prices'];
const canUsePosQuickPurchase = (role, permissions = []) => role === 'admin' || QUICK_PURCHASE_PERMISSIONS.every((permission) => permissions.includes(permission));
exports.canUsePosQuickPurchase = canUsePosQuickPurchase;
const canPayPosQuickPurchaseCash = (role, permissions = []) => role === 'admin' || permissions.includes('manage_cashbox');
exports.canPayPosQuickPurchaseCash = canPayPosQuickPurchaseCash;
const canSeePosSupplierOffers = (role, permissions = []) => role === 'admin' || (permissions.includes('manage_purchases')
    && permissions.includes('manage_item_prices'));
exports.canSeePosSupplierOffers = canSeePosSupplierOffers;
