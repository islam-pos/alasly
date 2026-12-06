export type KitDefinition = {
  id: string;
  discountPercent: number;
  components: Array<{
    itemId: string | null;
    childKitId: string | null;
    quantity: number;
  }>;
};

export type KitRequirement = { itemId: string; quantity: number };

export const flattenKitRequirements = (
  kits: KitDefinition[],
  kitId: string,
  multiplier = 1,
  ancestors: string[] = [],
): KitRequirement[] => {
  if (!Number.isSafeInteger(multiplier) || multiplier < 1) throw new Error('كمية مكونات الطقم غير صالحة');
  if (ancestors.length >= 32) throw new Error('تم تجاوز الحد الأقصى لتداخل الأطقم');
  if (ancestors.includes(kitId)) throw new Error('تم رفض الطقم لوجود حلقة في الأطقم المتداخلة');
  const kit = kits.find((entry) => entry.id === kitId);
  if (!kit || !kit.components.length) throw new Error('الطقم غير موجود أو لا يحتوي على مكونات');
  const requirements = new Map<string, number>();
  for (const component of kit.components) {
    if (!Number.isSafeInteger(component.quantity) || component.quantity < 1) {
      throw new Error('كمية مكون الطقم يجب أن تكون عددًا صحيحًا موجبًا');
    }
    const quantity = component.quantity * multiplier;
    if (!Number.isSafeInteger(quantity)) throw new Error('إجمالي كمية مكونات الطقم أكبر من الحد المسموح');
    if (component.itemId && !component.childKitId) {
      const total = (requirements.get(component.itemId) || 0) + quantity;
      if (!Number.isSafeInteger(total)) throw new Error('إجمالي كمية مكونات الطقم أكبر من الحد المسموح');
      requirements.set(component.itemId, total);
    } else if (component.childKitId && !component.itemId) {
      for (const nested of flattenKitRequirements(kits, component.childKitId, quantity, [...ancestors, kitId])) {
        const total = (requirements.get(nested.itemId) || 0) + nested.quantity;
        if (!Number.isSafeInteger(total)) throw new Error('إجمالي كمية مكونات الطقم أكبر من الحد المسموح');
        requirements.set(nested.itemId, total);
      }
    } else {
      throw new Error('كل مكون يجب أن يشير إلى صنف أو طقم فرعي واحد فقط');
    }
    if (requirements.size > 500) throw new Error('الطقم يتجاوز الحد الأقصى لمكونات البيع');
  }
  return [...requirements].map(([itemId, quantity]) => ({ itemId, quantity }));
};

export const getKitAvailableQuantity = (
  requirements: KitRequirement[],
  availableByItemId: Map<string, number>,
) => {
  if (!requirements.length) return 0;
  return Math.min(...requirements.map(({ itemId, quantity }) => {
    const available = availableByItemId.get(itemId) || 0;
    return Math.max(0, Math.floor(available / quantity));
  }));
};

export const getKitBasePrice = (
  requirements: KitRequirement[],
  priceByItemId: Map<string, number>,
  discountPercent: number,
) => {
  if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100) {
    throw new Error('نسبة خصم الطقم يجب أن تكون بين 0 و100');
  }
  const subtotal = requirements.reduce((sum, requirement) => {
    const price = priceByItemId.get(requirement.itemId);
    if (!Number.isFinite(price) || (price as number) < 0) throw new Error('سعر أحد مكونات الطقم غير متاح');
    const discountedUnitPrice = Math.round((price as number) * (1 - discountPercent / 100) * 100) / 100;
    return sum + requirement.quantity * discountedUnitPrice;
  }, 0);
  return Math.round(subtotal * 100) / 100;
};

export type KitSaleLine = {
  itemId: string | null;
  quantity: number | string;
  unitPrice: number | string;
  kitId?: string;
  kitGroupId?: string;
  kitQuantity?: number | string;
  description?: string;
  itemType?: string;
};

export const normalizeKitSaleLines = (
  lines: KitSaleLine[],
  kits: KitDefinition[],
  priceByItemId: Map<string, number>,
) => {
  const groups = new Map<string, Array<{ line: KitSaleLine; index: number }>>();
  const normalized = lines.map((line) => ({ ...line }));
  lines.forEach((line, index) => {
    if (line.kitId === undefined && line.kitGroupId === undefined) return;
    if (
      typeof line.kitId !== 'string' || !line.kitId
      || typeof line.kitGroupId !== 'string' || !line.kitGroupId
      || !Number.isSafeInteger(Number(line.kitQuantity)) || Number(line.kitQuantity) < 1
      || typeof line.itemId !== 'string'
    ) throw new Error('بيانات مكونات الطقم المباع غير مكتملة');
    const group = groups.get(line.kitGroupId) || [];
    if (group.some(({ line: entry }) => entry.kitId !== line.kitId)) {
      throw new Error('مكونات مجموعة البيع لا تتبع طقمًا واحدًا');
    }
    group.push({ line, index });
    groups.set(line.kitGroupId, group);
  });

  for (const [groupId, group] of groups) {
    const kitId = group[0].line.kitId!;
    const kit = kits.find((entry) => entry.id === kitId);
    if (!kit || !Number.isFinite(kit.discountPercent) || kit.discountPercent < 0 || kit.discountPercent > 100) {
      throw new Error('الطقم غير موجود أو نسبة خصمه غير صالحة');
    }
    const requirements = flattenKitRequirements(kits, kitId);
    const expected = new Map(requirements.map(({ itemId, quantity }) => [itemId, quantity]));
    const actual = new Map<string, KitSaleLine>();
    let kitQuantity: number | null = null;
    for (const { line } of group) {
      const itemId = line.itemId as string;
      const requiredQuantity = expected.get(itemId);
      const lineQuantity = Number(line.quantity);
      if (!requiredQuantity || actual.has(itemId) || lineQuantity % requiredQuantity !== 0) {
        throw new Error('كميات مكونات الطقم المباع غير مطابقة للتعريف');
      }
      const lineKitQuantity = lineQuantity / requiredQuantity;
      if (lineKitQuantity !== Number(line.kitQuantity)) {
        throw new Error('كمية الطقم المرسلة لا تطابق مكوناته');
      }
      if (!Number.isSafeInteger(lineKitQuantity) || lineKitQuantity < 1
        || (kitQuantity !== null && kitQuantity !== lineKitQuantity)) {
        throw new Error('كميات مكونات الطقم المباع غير متطابقة');
      }
      kitQuantity = lineKitQuantity;
      actual.set(itemId, line);
    }
    if (actual.size !== expected.size || [...expected.keys()].some((itemId) => !actual.has(itemId))) {
      throw new Error('يجب بيع جميع مكونات الطقم معًا');
    }
    for (const { line, index } of group) {
      const price = priceByItemId.get(line.itemId as string);
      if (!Number.isFinite(price) || (price as number) < 0) throw new Error('سعر أحد مكونات الطقم غير متاح');
      const unitPrice = Math.round((price as number) * (1 - kit.discountPercent / 100) * 100) / 100;
      normalized[index] = { ...line, unitPrice };
    }
  }
  return normalized;
};
