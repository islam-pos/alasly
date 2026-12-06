export type HeldKitLine = {
  itemId: string;
  kitId: string;
  kitQuantity: number;
  quantity: number;
};

export type CurrentKit = {
  id: string;
  code: string;
  name: string;
  availableQuantity: number;
  requirements: Array<{
    itemId: string;
    quantity: number;
    unitPrice: number;
  }>;
};

export const restoreHeldKit = (lines: HeldKitLine[], kit: CurrentKit | undefined) => {
  if (!kit || !lines.length || !Number.isSafeInteger(kit.availableQuantity)) return null;
  const expected = new Map(kit.requirements.map((requirement) => [requirement.itemId, requirement]));
  const restored = new Map<string, { itemId: string; quantity: number; unitPrice: number }>();
  let kitQuantity: number | null = null;

  for (const line of lines) {
    const requirement = expected.get(line.itemId);
    const expectedLineQuantity = requirement ? requirement.quantity * line.kitQuantity : 0;
    if (
      line.kitId !== kit.id
      || !requirement
      || restored.has(line.itemId)
      || !Number.isSafeInteger(line.kitQuantity) || line.kitQuantity < 1
      || !Number.isSafeInteger(line.quantity) || line.quantity < 1
      || !Number.isSafeInteger(expectedLineQuantity)
      || line.quantity !== expectedLineQuantity
      || !Number.isFinite(requirement.unitPrice) || requirement.unitPrice < 0
      || (kitQuantity !== null && kitQuantity !== line.kitQuantity)
    ) return null;
    kitQuantity = line.kitQuantity;
    restored.set(line.itemId, {
      itemId: line.itemId,
      quantity: requirement.quantity,
      unitPrice: requirement.unitPrice,
    });
  }

  if (
    !kitQuantity
    || kitQuantity > kit.availableQuantity
    || restored.size !== expected.size
    || [...expected.keys()].some((itemId) => !restored.has(itemId))
  ) return null;

  const kitRequirements = [...restored.values()];
  const unitPrice = kitRequirements.reduce((sum, requirement) =>
    sum + requirement.quantity * requirement.unitPrice, 0,
  );
  if (!Number.isFinite(unitPrice)) return null;
  return { kitQuantity, kitRequirements, unitPrice };
};
