import { describe, expect, it } from 'vitest';
import { parseSupplierPriceRows } from './supplierPriceImport';

describe('supplier price sheet parsing', () => {
  it('maps Arabic columns, Arabic digits, discounts, pack sizes, and supplier names', () => {
    const offers = parseSupplierPriceRows([
      ['اسم المورد', 'اسم الصنف', 'رقم القطعة', 'السعر', 'نسبة الخصم', 'عدد في العبوة', 'نوع العبوة'],
      ['مورد النور', 'طقم دبرياج', 'AB-123', '١٬٢٥٠٫٥٠', '١٠٪', '٢', 'قطعة'],
    ], '', 'list.xlsx');

    expect(offers).toEqual([{
      supplierName: 'مورد النور',
      itemName: 'طقم دبرياج',
      partNumber: 'AB-123',
      price: 1250.5,
      discountPercent: 10,
      packQuantity: 2,
      packUnit: 'قطعة',
    }]);
  });

  it('uses the supplied supplier name when the sheet has no supplier column', () => {
    const offers = parseSupplierPriceRows([
      ['الصنف', 'سعر الوحدة'],
      ['فلتر زيت', '120,50'],
    ], 'مورد افتراضي', 'supplier.xls');

    expect(offers[0]).toMatchObject({
      supplierName: 'مورد افتراضي',
      itemName: 'فلتر زيت',
      price: 120.5,
    });
  });

  it('rejects sheets without recognizable item and price headers', () => {
    expect(() => parseSupplierPriceRows([
      ['اسم القطعة', 'المتاح'],
      ['فلتر زيت', '10'],
    ], 'مورد', 'list.xlsx')).toThrow('لم أتعرف على عمودي اسم الصنف والسعر');
  });
});
