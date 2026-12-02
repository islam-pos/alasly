export type CrossReferenceEntry = {
  id: string;
  partNumber: string | null;
  oemPartNumber: string | null;
  sizeSpec: string | null;
  amperage: number | null;
  viscosity: string | null;
  pinCount: number | null;
};

export type CrossReferenceQuery = {
  partNumber?: string;
  sizeSpec?: string;
  amperage?: number;
  viscosity?: string;
  pinCount?: number;
};

export const normalizeCrossReferenceCode = (value: string) => value
  .normalize('NFKC')
  .replace(/[^\p{L}\p{N}]/gu, '')
  .toLocaleUpperCase();

export const normalizeItemSpecification = (value: string) => value
  .normalize('NFKC')
  .replace(/[^\p{L}\p{N}]/gu, '')
  .toLocaleUpperCase();

export const findCrossReferenceItemIds = (
  catalog: readonly CrossReferenceEntry[],
  query: CrossReferenceQuery,
) => {
  const normalizedPartNumber = normalizeCrossReferenceCode(query.partNumber || '');
  const directMatches = normalizedPartNumber
    ? catalog.filter((item) =>
      normalizeCrossReferenceCode(item.partNumber || '') === normalizedPartNumber
      || normalizeCrossReferenceCode(item.oemPartNumber || '') === normalizedPartNumber,
    )
    : [];
  const oemReferences = new Set(directMatches
    .map((item) => normalizeCrossReferenceCode(item.oemPartNumber || ''))
    .filter(Boolean));
  const equivalentMatches = oemReferences.size
    ? catalog.filter((item) => oemReferences.has(normalizeCrossReferenceCode(item.oemPartNumber || '')))
    : [];
  const hasSpecifications = Boolean(query.sizeSpec || query.viscosity)
    || query.amperage !== undefined
    || query.pinCount !== undefined;
  const specMatches = hasSpecifications
    ? catalog.filter((item) =>
      (!query.sizeSpec || normalizeItemSpecification(item.sizeSpec || '') === normalizeItemSpecification(query.sizeSpec))
      && (!query.viscosity || normalizeItemSpecification(item.viscosity || '') === normalizeItemSpecification(query.viscosity))
      && (query.amperage === undefined || (item.amperage !== null && Math.abs(item.amperage - query.amperage) < 0.0001))
      && (query.pinCount === undefined || item.pinCount === query.pinCount),
    )
    : [];

  return [...new Set([
    ...directMatches.map((item) => item.id),
    ...equivalentMatches.map((item) => item.id),
    ...specMatches.map((item) => item.id),
  ])];
};
