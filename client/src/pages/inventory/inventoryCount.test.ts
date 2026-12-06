import { describe, expect, it } from 'vitest';
import { getSelectedBlindCountEntries, isBlindCountComplete } from './inventoryCount';

describe('blind stock count validation', () => {
  it('submits only selected items and keeps an explicitly selected zero quantity', () => {
    const selected = getSelectedBlindCountEntries([
      { itemId: 'item-1', physicalQty: '0', selected: true },
      { itemId: 'item-2', physicalQty: '8', selected: false },
    ]);

    expect(selected.map(({ itemId, physicalQty }) => ({ itemId, physicalQty }))).toEqual([
      { itemId: 'item-1', physicalQty: '0' },
    ]);
    expect(isBlindCountComplete(selected)).toBe(true);
  });

  it('requires a physical count for every item without accepting blank as zero', () => {
    expect(isBlindCountComplete([{ itemId: 'item-1', physicalQty: '' }])).toBe(false);
    expect(isBlindCountComplete([
      { itemId: 'item-1', physicalQty: '0' },
      { itemId: 'item-2', physicalQty: '5' },
    ])).toBe(true);
  });

  it('rejects invalid quantities and incomplete item identities', () => {
    expect(isBlindCountComplete([{ itemId: 'item-1', physicalQty: '-1' }])).toBe(false);
    expect(isBlindCountComplete([{ itemId: 'item-1', physicalQty: '1.5' }])).toBe(false);
    expect(isBlindCountComplete([{ itemId: 'item-1', physicalQty: '9007199254740992' }])).toBe(false);
    expect(isBlindCountComplete([{ itemId: '', physicalQty: '1' }])).toBe(false);
  });
});
