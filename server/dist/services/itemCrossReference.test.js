"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const itemCrossReference_1 = require("./itemCrossReference");
const catalog = [
    { id: 'oem', partNumber: '04465-33480', oemPartNumber: '04465-33480', sizeSpec: null, amperage: null, viscosity: null, pinCount: null },
    { id: 'oes', partNumber: 'ABC 123', oemPartNumber: '04465 33480', sizeSpec: null, amperage: null, viscosity: null, pinCount: null },
    { id: 'first-grade', partNumber: 'XY-9', oemPartNumber: null, sizeSpec: '205/55 R16', amperage: 60, viscosity: '5W-30', pinCount: 4 },
    { id: 'different-pins', partNumber: 'XY-10', oemPartNumber: null, sizeSpec: '205/55R16', amperage: 60, viscosity: '5W30', pinCount: 5 },
];
(0, node_test_1.default)('normalizes OEM codes regardless of separators and spaces', () => {
    strict_1.default.equal((0, itemCrossReference_1.normalizeCrossReferenceCode)('04465-33480'), (0, itemCrossReference_1.normalizeCrossReferenceCode)('04465 33480'));
});
(0, node_test_1.default)('finds equivalents that share an OEM reference', () => {
    strict_1.default.deepEqual((0, itemCrossReference_1.findCrossReferenceItemIds)(catalog, { partNumber: '0446533480' }), ['oem', 'oes']);
});
(0, node_test_1.default)('matches normalized specifications and enforces every supplied value', () => {
    strict_1.default.deepEqual((0, itemCrossReference_1.findCrossReferenceItemIds)(catalog, { sizeSpec: '205 / 55 R16', amperage: 60, viscosity: '5W30', pinCount: 4 }), ['first-grade']);
});
