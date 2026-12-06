"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const partKits_1 = require("./partKits");
const kits = [
    {
        id: 'parent',
        discountPercent: 10,
        components: [
            { itemId: 'item-a', childKitId: null, quantity: 2 },
            { itemId: null, childKitId: 'child', quantity: 1 },
        ],
    },
    {
        id: 'child',
        discountPercent: 0,
        components: [{ itemId: 'item-a', childKitId: null, quantity: 1 }],
    },
];
(0, node_test_1.default)('flattens nested kits and aggregates duplicate part requirements', () => {
    strict_1.default.deepEqual((0, partKits_1.flattenKitRequirements)(kits, 'parent'), [{ itemId: 'item-a', quantity: 3 }]);
});
(0, node_test_1.default)('rejects nested-kit cycles and calculates availability and discounted bundle price', () => {
    const cyclic = [
        { id: 'a', discountPercent: 0, components: [{ itemId: null, childKitId: 'b', quantity: 1 }] },
        { id: 'b', discountPercent: 0, components: [{ itemId: null, childKitId: 'a', quantity: 1 }] },
    ];
    strict_1.default.throws(() => (0, partKits_1.flattenKitRequirements)(cyclic, 'a'), /حلقة/);
    const requirements = (0, partKits_1.flattenKitRequirements)(kits, 'parent');
    strict_1.default.equal((0, partKits_1.getKitAvailableQuantity)(requirements, new Map([['item-a', 8]])), 2);
    strict_1.default.equal((0, partKits_1.getKitBasePrice)(requirements, new Map([['item-a', 100]]), 10), 270);
});
(0, node_test_1.default)('caps kit nesting depth to avoid unbounded recursive definitions', () => {
    const deepKits = Array.from({ length: 34 }, (_, index) => ({
        id: `kit-${index}`,
        discountPercent: 0,
        components: [{
                itemId: index === 33 ? 'item-a' : null,
                childKitId: index === 33 ? null : `kit-${index + 1}`,
                quantity: 1,
            }],
    }));
    strict_1.default.throws(() => (0, partKits_1.flattenKitRequirements)(deepKits, 'kit-0'), /الحد الأقصى لتداخل/);
});
(0, node_test_1.default)('normalizes kit sale line prices and rejects incomplete component groups', () => {
    const lines = [
        { itemId: 'item-a', quantity: 3, unitPrice: 1, kitId: 'parent', kitGroupId: 'sale-group', kitQuantity: 1 },
    ];
    strict_1.default.equal((0, partKits_1.normalizeKitSaleLines)(lines, kits, new Map([['item-a', 100]]))[0].unitPrice, 90);
    strict_1.default.throws(() => (0, partKits_1.normalizeKitSaleLines)([
        { itemId: 'item-a', quantity: 1, unitPrice: 90, kitId: 'parent', kitGroupId: 'sale-group', kitQuantity: 1 },
    ], kits, new Map([['item-a', 100]])), /كميات مكونات الطقم/);
});
