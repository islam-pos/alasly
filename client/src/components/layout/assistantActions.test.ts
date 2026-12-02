import { describe, expect, it } from 'vitest';
import { isRepairOrderCreationRequest } from './assistantActions';

describe('isRepairOrderCreationRequest', () => {
  it('recognizes explicit create requests, including polite phrasing', () => {
    expect(isRepairOrderCreationRequest('افتح أمر إصلاح جديد')).toBe(true);
    expect(isRepairOrderCreationRequest('ممكن أعمل أمر صيانة')).toBe(true);
  });

  it('does not turn a how-to question into a write action', () => {
    expect(isRepairOrderCreationRequest('كيف أفتح أمر إصلاح؟')).toBe(false);
    expect(isRepairOrderCreationRequest('أين أجد أوامر الإصلاح؟')).toBe(false);
  });
});
