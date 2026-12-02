import { describe, expect, it } from 'vitest';
import { getInventoryLookup } from './assistantInventorySearch';

describe('getInventoryLookup', () => {
  it('extracts an item name and ignores location wording', () => {
    expect(getInventoryLookup('هل قطعة فلتر الزيت موجودة في مخزن مدينة نصر؟')).toEqual({
      isLookup: true,
      query: 'فلتر الزيت',
    });
  });

  it('asks for an item when the stock request does not name one', () => {
    expect(getInventoryLookup('هل القطعة موجودة في المخزن؟')).toEqual({
      isLookup: true,
      query: null,
    });
  });

  it('does not treat navigation questions as stock searches', () => {
    expect(getInventoryLookup('فين التقارير؟')).toEqual({
      isLookup: false,
      query: null,
    });
    expect(getInventoryLookup('فين أمر إصلاح؟')).toEqual({
      isLookup: false,
      query: null,
    });
  });

  it('supports searching by a part name without an explicit item label', () => {
    expect(getInventoryLookup('فين فلتر زيت؟')).toEqual({
      isLookup: true,
      query: 'فلتر زيت',
    });
  });
});
