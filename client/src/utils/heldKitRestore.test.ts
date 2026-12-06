import { describe, expect, it } from 'vitest';
import { restoreHeldKit, type CurrentKit, type HeldKitLine } from './heldKitRestore';

const currentKit: CurrentKit = {
  id: 'kit-1',
  code: 'BRAKE-SET',
  name: 'طقم فرامل',
  availableQuantity: 4,
  requirements: [
    { itemId: 'pad', quantity: 2, unitPrice: 45 },
    { itemId: 'disc', quantity: 1, unitPrice: 90 },
  ],
};

const heldLines: HeldKitLine[] = [
  { itemId: 'pad', kitId: 'kit-1', kitQuantity: 1, quantity: 2 },
  { itemId: 'disc', kitId: 'kit-1', kitQuantity: 1, quantity: 1 },
];

describe('restoreHeldKit', () => {
  it('restores with current component prices instead of stale held prices', () => {
    expect(restoreHeldKit(heldLines, currentKit)).toEqual({
      kitQuantity: 1,
      kitRequirements: [
        { itemId: 'pad', quantity: 2, unitPrice: 45 },
        { itemId: 'disc', quantity: 1, unitPrice: 90 },
      ],
      unitPrice: 180,
    });
  });

  it('rejects held quantities when the kit definition has changed', () => {
    const changedKit = {
      ...currentKit,
      requirements: [{ itemId: 'pad', quantity: 3, unitPrice: 45 }, currentKit.requirements[1]],
    };
    expect(restoreHeldKit(heldLines, changedKit)).toBeNull();
  });

  it('rejects held lines whose saved kit quantity no longer matches their component quantities', () => {
    const invalidHeldLines = heldLines.map((line) =>
      line.itemId === 'pad' ? { ...line, kitQuantity: 2 } : line,
    );
    expect(restoreHeldKit(invalidHeldLines, currentKit)).toBeNull();
  });
});
