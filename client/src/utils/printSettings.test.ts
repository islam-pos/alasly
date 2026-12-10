import { describe, expect, it } from 'vitest';
import { parsePrintSettings } from './printSettings';

describe('parsePrintSettings customer balance field', () => {
  it('shows customer balance by default', () => {
    expect(parsePrintSettings(null).invoiceFields.customerBalance).toBe(true);
  });

  it('preserves the option to hide customer balance', () => {
    expect(parsePrintSettings({
      invoiceFields: { customerBalance: false },
    }).invoiceFields.customerBalance).toBe(false);
  });
});
