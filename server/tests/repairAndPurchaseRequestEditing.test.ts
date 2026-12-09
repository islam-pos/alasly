import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizePurchaseRequestEditItems } from '../src/services/purchaseRequestEdits';
import { normalizeWorkshopPartRequestItems } from '../src/services/workshopPartRequests';

test('workshop part requests accept stock items and non-stock free lines', () => {
  assert.deepEqual(normalizeWorkshopPartRequestItems([
    { itemId: 'item-1', quantity: '2' },
    { description: '  مشبك خاص  ', quantity: 1 },
  ]), [
    { itemId: 'item-1', description: '', quantity: 2 },
    { itemId: null, description: 'مشبك خاص', quantity: 1 },
  ]);
});

test('workshop part requests reject missing lines, invalid quantities, and duplicates', () => {
  assert.throws(() => normalizeWorkshopPartRequestItems([]), /أضف/);
  assert.throws(() => normalizeWorkshopPartRequestItems([{ quantity: 1 }]), /حدد/);
  assert.throws(() => normalizeWorkshopPartRequestItems([{ description: 'فلتر', quantity: 0 }]), /كمية صحيحة/);
  assert.throws(() => normalizeWorkshopPartRequestItems([
    { itemId: 'item-1', quantity: 1 },
    { itemId: 'item-1', quantity: 2 },
  ]), /لا تكرر الصنف/);
  assert.throws(() => normalizeWorkshopPartRequestItems([
    { description: 'مشبك', quantity: 1 },
    { description: '  مشبك ', quantity: 3 },
  ]), /لا تكرر وصف/);
});

test('purchase request edits normalize item quantities and optional price data', () => {
  assert.deepEqual(normalizePurchaseRequestEditItems([
    { itemId: 'item-1', quantity: '3' },
    { itemId: 'item-2', quantity: 1, estimatedPrice: 12.5, notes: '  عاجل  ' },
  ]), [
    { itemId: 'item-1', quantity: 3, estimatedPrice: 0, notes: null },
    { itemId: 'item-2', quantity: 1, estimatedPrice: 12.5, notes: 'عاجل' },
  ]);
});

test('purchase request edits reject duplicate items and invalid quantities or prices', () => {
  assert.throws(() => normalizePurchaseRequestEditItems([{ itemId: 'item-1', quantity: 0 }]), /الكميات/);
  assert.throws(() => normalizePurchaseRequestEditItems([{ itemId: 'item-1', quantity: 1, estimatedPrice: -1 }]), /الكميات/);
  assert.throws(() => normalizePurchaseRequestEditItems([
    { itemId: 'item-1', quantity: 1 },
    { itemId: 'item-1', quantity: 2 },
  ]), /لا تكرر الصنف/);
});
