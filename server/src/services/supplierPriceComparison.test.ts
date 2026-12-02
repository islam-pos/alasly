import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareSupplierPriceOffers,
  normalizeSupplierPriceOffers,
  supplierItemKey,
} from './supplierPriceComparison';

test('normalizes bundle prices after discounts and groups Egyptian synonyms', () => {
  const offers = normalizeSupplierPriceOffers([
    { supplierName: 'المورد أ', itemName: 'طقم دبرياج', price: 600, discountPercent: 10, packQuantity: 2 },
    { supplierName: 'المورد ب', itemName: 'ديسك وأسطوانة', price: 500, discountPercent: 0, packQuantity: 2 },
  ]);
  const groups = compareSupplierPriceOffers(offers);

  assert.equal(offers[0].netUnitPrice, 270);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].cheapestSupplier, 'المورد ب');
  assert.equal(groups[0].savingsPercent, 7.41);
});

test('uses normalized part numbers as the strongest cross-supplier match', () => {
  assert.equal(supplierItemKey('قطعة أ', 'AB-12 34'), supplierItemKey('قطعة مختلفة', 'ab1234'));
});

test('matches synonym phrases when product names include vehicle details', () => {
  assert.equal(
    supplierItemKey('طقم دبرياج تويوتا كورولا'),
    supplierItemKey('ديسك وأسطوانة تويوتا كورولا'),
  );
});

test('rejects invalid discount and package quantity values explicitly', () => {
  assert.throws(
    () => normalizeSupplierPriceOffers([{ supplierName: 'مورد', itemName: 'قطعة', price: 10, discountPercent: 101 }]),
    /تحقق من اسم المورد/,
  );
  assert.throws(
    () => normalizeSupplierPriceOffers([{ supplierName: 'مورد', itemName: 'قطعة', price: 10, packQuantity: 0 }]),
    /تحقق من اسم المورد/,
  );
});
