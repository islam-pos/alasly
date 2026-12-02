const QUICK_PURCHASE_PERMISSIONS = ['manage_purchases', 'manage_items', 'manage_item_prices'];

export const canUsePosQuickPurchase = (role: string | undefined, permissions: string[] = []) =>
  role === 'admin' || QUICK_PURCHASE_PERMISSIONS.every((permission) => permissions.includes(permission));

export const canPayPosQuickPurchaseCash = (role: string | undefined, permissions: string[] = []) =>
  role === 'admin' || permissions.includes('manage_cashbox');

export const canSeePosSupplierOffers = (role: string | undefined, permissions: string[] = []) =>
  role === 'admin' || (
    permissions.includes('manage_purchases')
    && permissions.includes('manage_item_prices')
  );
