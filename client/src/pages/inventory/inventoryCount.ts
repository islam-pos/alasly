export type BlindCountEntry = {
  itemId: string;
  physicalQty: unknown;
  selected?: boolean;
};

export const getSelectedBlindCountEntries = (items: readonly BlindCountEntry[]): BlindCountEntry[] =>
  items.filter(({ selected }) => selected === true);

export const isBlindCountComplete = (items: readonly BlindCountEntry[]): boolean =>
  items.length > 0 && items.every(({ itemId, physicalQty }) =>
    typeof itemId === 'string'
    && itemId.length > 0
    && (typeof physicalQty === 'number'
      ? Number.isSafeInteger(physicalQty) && physicalQty >= 0
      : typeof physicalQty === 'string'
        && /^\d+$/.test(physicalQty)
        && Number.isSafeInteger(Number(physicalQty))),
  );
