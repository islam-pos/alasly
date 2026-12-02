import assert from 'node:assert/strict';
import test from 'node:test';
import { findCrossReferenceItemIds, normalizeCrossReferenceCode } from './itemCrossReference';

const catalog = [
  { id: 'oem', partNumber: '04465-33480', oemPartNumber: '04465-33480', sizeSpec: null, amperage: null, viscosity: null, pinCount: null },
  { id: 'oes', partNumber: 'ABC 123', oemPartNumber: '04465 33480', sizeSpec: null, amperage: null, viscosity: null, pinCount: null },
  { id: 'first-grade', partNumber: 'XY-9', oemPartNumber: null, sizeSpec: '205/55 R16', amperage: 60, viscosity: '5W-30', pinCount: 4 },
  { id: 'different-pins', partNumber: 'XY-10', oemPartNumber: null, sizeSpec: '205/55R16', amperage: 60, viscosity: '5W30', pinCount: 5 },
];

test('normalizes OEM codes regardless of separators and spaces', () => {
  assert.equal(normalizeCrossReferenceCode('04465-33480'), normalizeCrossReferenceCode('04465 33480'));
});

test('finds equivalents that share an OEM reference', () => {
  assert.deepEqual(findCrossReferenceItemIds(catalog, { partNumber: '0446533480' }), ['oem', 'oes']);
});

test('matches normalized specifications and enforces every supplied value', () => {
  assert.deepEqual(
    findCrossReferenceItemIds(catalog, { sizeSpec: '205 / 55 R16', amperage: 60, viscosity: '5W30', pinCount: 4 }),
    ['first-grade'],
  );
});
