"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const supplierPriceComparison_1 = require("./supplierPriceComparison");
(0, node_test_1.default)('normalizes bundle prices after discounts and groups Egyptian synonyms', () => {
    const offers = (0, supplierPriceComparison_1.normalizeSupplierPriceOffers)([
        { supplierName: 'المورد أ', itemName: 'طقم دبرياج', price: 600, discountPercent: 10, packQuantity: 2 },
        { supplierName: 'المورد ب', itemName: 'ديسك وأسطوانة', price: 500, discountPercent: 0, packQuantity: 2 },
    ]);
    const groups = (0, supplierPriceComparison_1.compareSupplierPriceOffers)(offers);
    strict_1.default.equal(offers[0].netUnitPrice, 270);
    strict_1.default.equal(groups.length, 1);
    strict_1.default.equal(groups[0].cheapestSupplier, 'المورد ب');
    strict_1.default.equal(groups[0].savingsPercent, 7.41);
});
(0, node_test_1.default)('uses normalized part numbers as the strongest cross-supplier match', () => {
    strict_1.default.equal((0, supplierPriceComparison_1.supplierItemKey)('قطعة أ', 'AB-12 34'), (0, supplierPriceComparison_1.supplierItemKey)('قطعة مختلفة', 'ab1234'));
});
(0, node_test_1.default)('matches synonym phrases when product names include vehicle details', () => {
    strict_1.default.equal((0, supplierPriceComparison_1.supplierItemKey)('طقم دبرياج تويوتا كورولا'), (0, supplierPriceComparison_1.supplierItemKey)('ديسك وأسطوانة تويوتا كورولا'));
});
(0, node_test_1.default)('rejects invalid discount and package quantity values explicitly', () => {
    strict_1.default.throws(() => (0, supplierPriceComparison_1.normalizeSupplierPriceOffers)([{ supplierName: 'مورد', itemName: 'قطعة', price: 10, discountPercent: 101 }]), /تحقق من اسم المورد/);
    strict_1.default.throws(() => (0, supplierPriceComparison_1.normalizeSupplierPriceOffers)([{ supplierName: 'مورد', itemName: 'قطعة', price: 10, packQuantity: 0 }]), /تحقق من اسم المورد/);
});
