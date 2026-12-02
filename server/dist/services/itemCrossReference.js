"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findCrossReferenceItemIds = exports.normalizeItemSpecification = exports.normalizeCrossReferenceCode = void 0;
const normalizeCrossReferenceCode = (value) => value
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLocaleUpperCase();
exports.normalizeCrossReferenceCode = normalizeCrossReferenceCode;
const normalizeItemSpecification = (value) => value
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLocaleUpperCase();
exports.normalizeItemSpecification = normalizeItemSpecification;
const findCrossReferenceItemIds = (catalog, query) => {
    const normalizedPartNumber = (0, exports.normalizeCrossReferenceCode)(query.partNumber || '');
    const directMatches = normalizedPartNumber
        ? catalog.filter((item) => (0, exports.normalizeCrossReferenceCode)(item.partNumber || '') === normalizedPartNumber
            || (0, exports.normalizeCrossReferenceCode)(item.oemPartNumber || '') === normalizedPartNumber)
        : [];
    const oemReferences = new Set(directMatches
        .map((item) => (0, exports.normalizeCrossReferenceCode)(item.oemPartNumber || ''))
        .filter(Boolean));
    const equivalentMatches = oemReferences.size
        ? catalog.filter((item) => oemReferences.has((0, exports.normalizeCrossReferenceCode)(item.oemPartNumber || '')))
        : [];
    const hasSpecifications = Boolean(query.sizeSpec || query.viscosity)
        || query.amperage !== undefined
        || query.pinCount !== undefined;
    const specMatches = hasSpecifications
        ? catalog.filter((item) => (!query.sizeSpec || (0, exports.normalizeItemSpecification)(item.sizeSpec || '') === (0, exports.normalizeItemSpecification)(query.sizeSpec))
            && (!query.viscosity || (0, exports.normalizeItemSpecification)(item.viscosity || '') === (0, exports.normalizeItemSpecification)(query.viscosity))
            && (query.amperage === undefined || (item.amperage !== null && Math.abs(item.amperage - query.amperage) < 0.0001))
            && (query.pinCount === undefined || item.pinCount === query.pinCount))
        : [];
    return [...new Set([
            ...directMatches.map((item) => item.id),
            ...equivalentMatches.map((item) => item.id),
            ...specMatches.map((item) => item.id),
        ])];
};
exports.findCrossReferenceItemIds = findCrossReferenceItemIds;
