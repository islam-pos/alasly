"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveImportReference = exports.findImportReference = exports.normalizeImportName = void 0;
const normalizeImportName = (value) => value
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
exports.normalizeImportName = normalizeImportName;
const findImportReference = (references, value) => {
    const normalizedValue = (0, exports.normalizeImportName)(value);
    return references.find((reference) => reference.id === value
        || [reference.name, ...(reference.aliases || [])]
            .some((name) => (0, exports.normalizeImportName)(name) === normalizedValue));
};
exports.findImportReference = findImportReference;
const resolveImportReference = async (references, value, createReference) => {
    const reference = (0, exports.findImportReference)(references, value);
    return reference
        ? { reference, created: false }
        : createReference(value);
};
exports.resolveImportReference = resolveImportReference;
