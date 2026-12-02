"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hideSalesInvoiceCostFields = exports.hideItemCostFields = exports.canViewCostData = void 0;
const COST_DATA_PERMISSIONS = [
    'manage_item_prices',
    'manage_purchases',
    'view_profits',
    'manage_accounting',
];
const canViewCostData = (context) => context.authenticatedRole === 'admin'
    || COST_DATA_PERMISSIONS.some((permission) => context.rolePermissions?.includes(permission));
exports.canViewCostData = canViewCostData;
const hideItemCostFields = (item) => {
    if (!item || typeof item !== 'object')
        return item;
    const { purchasePrice, avgCost, ...safeItem } = item;
    return safeItem;
};
exports.hideItemCostFields = hideItemCostFields;
const hideSalesInvoiceCostFields = (invoice) => {
    if (!invoice || typeof invoice !== 'object' || !Array.isArray(invoice.items))
        return invoice;
    return {
        ...invoice,
        items: invoice.items.map((line) => {
            const { costPrice, costPriceIsEstimated, unitCost, totalCost, ...safeLine } = line;
            return {
                ...safeLine,
                ...(line.item ? { item: (0, exports.hideItemCostFields)(line.item) } : {}),
            };
        }),
    };
};
exports.hideSalesInvoiceCostFields = hideSalesInvoiceCostFields;
