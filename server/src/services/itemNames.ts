export const normalizeItemName = (value: string) => value
  .normalize('NFKC')
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[آأإ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/\s+/g, ' ')
  .trim()
  .toLocaleLowerCase();

export const findItemByNormalizedName = <T extends { nameAr: string }>(
  items: readonly T[],
  name: string,
) => {
  const normalizedName = normalizeItemName(name);
  return items.find((item) => normalizeItemName(item.nameAr) === normalizedName);
};
