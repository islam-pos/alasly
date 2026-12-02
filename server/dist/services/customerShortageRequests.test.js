"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customerShortageRequests_1 = require("./customerShortageRequests");
(0, node_test_1.default)('matches unlinked requests by normalized names and exact part numbers', () => {
    strict_1.default.equal((0, customerShortageRequests_1.matchesShortageItem)({ itemName: 'طقم دبرياج' }, { id: 'item-1', itemName: 'ديسك وأسطوانة' }), true);
    strict_1.default.equal((0, customerShortageRequests_1.matchesShortageItem)({ itemName: 'فلتر زيت', partNumber: 'A-100' }, { id: 'item-2', itemName: 'فلتر زيت', partNumber: 'A100' }), true);
    strict_1.default.equal((0, customerShortageRequests_1.matchesShortageItem)({ itemName: 'فلتر زيت', partNumber: 'A-100' }, { id: 'item-2', itemName: 'فلتر زيت', partNumber: 'B-200' }), false);
});
(0, node_test_1.default)('recommends the cheapest normalized offer without exposing unrelated part numbers', () => {
    const recommendation = (0, customerShortageRequests_1.findCheapestSupplierOffer)({ itemName: 'طقم دبرياج', partNumber: 'A-100' }, [
        { supplierName: 'مورد أغلى', itemName: 'ديسك واسطوانة', partNumber: 'A100', netUnitPrice: 900 },
        { supplierName: 'رقم مختلف', itemName: 'طقم دبرياج', partNumber: 'B200', netUnitPrice: 100 },
        { supplierName: 'أرخص مورد', itemName: 'طقم دبرياج', partNumber: 'A-100', netUnitPrice: 750 },
    ]);
    strict_1.default.equal(recommendation?.supplierName, 'أرخص مورد');
    strict_1.default.equal(recommendation?.netUnitPrice, 750);
});
