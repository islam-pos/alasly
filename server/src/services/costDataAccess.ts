export type CostAccessContext = {
  authenticatedRole?: string;
  rolePermissions?: string[];
};

const COST_DATA_PERMISSIONS = [
  'manage_item_prices',
  'manage_purchases',
  'view_profits',
  'manage_accounting',
];

export const canViewCostData = (context: CostAccessContext) =>
  context.authenticatedRole === 'admin'
  || COST_DATA_PERMISSIONS.some((permission) => context.rolePermissions?.includes(permission));

export const hideItemCostFields = (item: any) => {
  if (!item || typeof item !== 'object') return item;
  const { purchasePrice, avgCost, ...safeItem } = item;
  return safeItem;
};

export const hideSalesInvoiceCostFields = (invoice: any) => {
  if (!invoice || typeof invoice !== 'object' || !Array.isArray(invoice.items)) return invoice;
  return {
    ...invoice,
    items: invoice.items.map((line: any) => {
      const { costPrice, costPriceIsEstimated, unitCost, totalCost, ...safeLine } = line;
      return {
        ...safeLine,
        ...(line.item ? { item: hideItemCostFields(line.item) } : {}),
      };
    }),
  };
};
