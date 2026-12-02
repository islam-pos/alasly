import assert from 'node:assert/strict';
import test from 'node:test';
import { findCheapestSupplierOffer, matchesShortageItem } from './customerShortageRequests';

test('matches unlinked requests by normalized names and exact part numbers', () => {
  assert.equal(matchesShortageItem(
    { itemName: 'طقم دبرياج' },
    { id: 'item-1', itemName: 'ديسك وأسطوانة' },
  ), true);
  assert.equal(matchesShortageItem(
    { itemName: 'فلتر زيت', partNumber: 'A-100' },
    { id: 'item-2', itemName: 'فلتر زيت', partNumber: 'A100' },
  ), true);
  assert.equal(matchesShortageItem(
    { itemName: 'فلتر زيت', partNumber: 'A-100' },
    { id: 'item-2', itemName: 'فلتر زيت', partNumber: 'B-200' },
  ), false);
});

test('recommends the cheapest normalized offer without exposing unrelated part numbers', () => {
  const recommendation = findCheapestSupplierOffer(
    { itemName: 'طقم دبرياج', partNumber: 'A-100' },
    [
      { supplierName: 'مورد أغلى', itemName: 'ديسك واسطوانة', partNumber: 'A100', netUnitPrice: 900 },
      { supplierName: 'رقم مختلف', itemName: 'طقم دبرياج', partNumber: 'B200', netUnitPrice: 100 },
      { supplierName: 'أرخص مورد', itemName: 'طقم دبرياج', partNumber: 'A-100', netUnitPrice: 750 },
    ],
  );
  assert.equal(recommendation?.supplierName, 'أرخص مورد');
  assert.equal(recommendation?.netUnitPrice, 750);
});
