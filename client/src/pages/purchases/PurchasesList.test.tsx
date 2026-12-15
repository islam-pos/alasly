import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { api } from '../../services/api';
import { mergeDuplicatePurchaseRows, PurchasesList } from './PurchasesList';

const mockAuth = vi.hoisted(() => ({ user: { id: 'reviewer-1', role: 'admin' } }));

vi.mock('../../services/api', () => ({
  api: {
    getPurchaseInvoices: vi.fn(),
    approvePurchaseInvoice: vi.fn(),
    rejectPurchaseInvoice: vi.fn(),
    createPurchaseRequest: vi.fn(),
    getSuppliers: vi.fn(),
    getWarehouses: vi.fn(),
    getItems: vi.fn(),
    getPurchaseRequests: vi.fn(),
    updatePurchaseRequest: vi.fn(),
    cancelPurchaseRequest: vi.fn(),
    getCategories: vi.fn(),
    getUnits: vi.fn(),
    getSupplierPriceHistory: vi.fn(),
    createSupplier: vi.fn(),
    createWarehouse: vi.fn(),
    createItem: vi.fn(),
  },
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => mockAuth,
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  mockAuth.user = { id: 'reviewer-1', role: 'admin' };
});

const renderPurchaseForm = async (
  purchaseRequests: any[] = [],
  warehouses = [{ id: 'warehouse-1', name: 'المخزن الرئيسي' }],
  suppliers: any[] = [],
  items: any[] = [],
  initialEntry = '/purchases?action=new',
  invoices: any[] = [],
) => {
  vi.mocked(api.getPurchaseInvoices).mockResolvedValue({ data: invoices });
  vi.mocked(api.getSuppliers).mockResolvedValue({ data: suppliers });
  vi.mocked(api.getWarehouses).mockResolvedValue({ data: warehouses });
  vi.mocked(api.getItems).mockResolvedValue({ data: items });
  vi.mocked(api.getPurchaseRequests).mockResolvedValue({ data: purchaseRequests });
  vi.mocked(api.getCategories).mockResolvedValue({ data: [{ id: 'category-1' }] });
  vi.mocked(api.getUnits).mockResolvedValue({ data: [{ id: 'unit-1' }] });

  render(<MemoryRouter initialEntries={[initialEntry]}><PurchasesList /></MemoryRouter>);
  return initialEntry.includes('action=new')
    ? screen.findByPlaceholderText('اكتب للبحث ثم اختر المورد')
    : screen.findByText('رقم الفاتورة');
};

describe('PurchasesList invoice entry', () => {
  it('merges duplicate rows using their combined totals and removes expiry from invoice entry', () => {
    expect(mergeDuplicatePurchaseRows([
      { itemId: 'item-1', quantity: 1, unitPrice: 25, total: 25, expiresAt: '' },
      { itemId: 'item-1', quantity: 3, unitPrice: 25, total: 75, expiresAt: '' },
    ])).toEqual([
      { itemId: 'item-1', quantity: 4, total: 100, unitPrice: 25 },
    ]);
  });
  it('updates line total from quantity and unit price, and unit price from line total', async () => {
    await renderPurchaseForm([], [], [], [
      { id: 'item-1', nameAr: 'فلتر', purchasePrice: 25 },
    ]);

    const itemInput = screen.getByPlaceholderText('اكتب واقترح أو اختر الصنف');
    fireEvent.focus(itemInput);
    fireEvent.change(itemInput, { target: { value: 'فلتر' } });
    fireEvent.click(screen.getByRole('option', { name: 'فلتر' }));

    const quantityInput = screen.getAllByPlaceholderText('الكمية')[0];
    const totalInput = screen.getByRole('spinbutton', { name: 'إجمالي سعر الصنف 1' });
    const unitPriceInput = screen.getByRole('spinbutton', { name: 'سعر الوحدة 1' });
    fireEvent.change(quantityInput, { target: { value: '3' } });
    expect((totalInput as HTMLInputElement).value).toBe('75');

    fireEvent.change(totalInput, { target: { value: '100' } });
    expect(Number((unitPriceInput as HTMLInputElement).value)).toBeCloseTo(100 / 3, 5);
  });
  it('searches and selects an existing supplier without offering to register a new one', async () => {
    const supplierInput = await renderPurchaseForm([], [], [
      { id: 'supplier-1', name: 'مورد موجود' },
    ]);
    fireEvent.focus(supplierInput);
    fireEvent.change(supplierInput, { target: { value: 'مورد موجود' } });
    fireEvent.click(screen.getByRole('option', { name: 'مورد موجود' }));

    expect((supplierInput as HTMLInputElement).value).toBe('مورد موجود');
    expect(screen.queryByRole('region', { name: 'بيانات المورد الجديد' })).toBeNull();
    expect(screen.queryByRole('option', { name: /إضافة .* كعنصر جديد/ })).toBeNull();
    expect(api.createSupplier).not.toHaveBeenCalled();
  });

  it('resolves an exact typed supplier name without creating a supplier record', async () => {
    const supplierInput = await renderPurchaseForm([], [], [
      { id: 'supplier-1', name: 'مورد موجود' },
    ]);
    fireEvent.focus(supplierInput);
    fireEvent.change(supplierInput, { target: { value: 'مورد موجود' } });
    fireEvent.blur(supplierInput);

    await waitFor(() => {
      expect((supplierInput as HTMLInputElement).value).toBe('مورد موجود');
    });
    expect(api.createSupplier).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'بيانات المورد الجديد' })).toBeNull();
  });

  it('creates an item and focuses the automatically appended item row', async () => {
    vi.mocked(api.createItem).mockResolvedValue({
      data: { id: 'item-1', nameAr: 'فلتر جديد', purchasePrice: 125 },
    });

    await renderPurchaseForm();
    expect(screen.getAllByPlaceholderText('اكتب واقترح أو اختر الصنف')).toHaveLength(1);
    const itemInput = screen.getByPlaceholderText('اكتب واقترح أو اختر الصنف');
    fireEvent.focus(itemInput);
    fireEvent.change(itemInput, { target: { value: 'فلتر جديد' } });
    fireEvent.click(screen.getByRole('option', { name: 'إضافة «فلتر جديد» كعنصر جديد' }));

    await waitFor(() => expect(api.createItem).toHaveBeenCalled());
    await waitFor(() => {
      const itemInputs = screen.getAllByPlaceholderText('اكتب واقترح أو اختر الصنف');
      expect(itemInputs).toHaveLength(2);
      expect(document.activeElement).toBe(itemInputs[1]);
    });
  });

  it('groups shortage requests into supplier columns and excludes non-shortage requests', async () => {
    await renderPurchaseForm([
      {
        id: 'request-1',
        requestType: 'SHORTAGE',
        requestNumber: 'PR-001',
        supplier: { id: 'supplier-1', name: 'مورد قطع الغيار' },
        warehouse: { name: 'المخزن الرئيسي' },
        items: [{ id: 'item-1' }],
        createdAt: '2026-01-02T10:00:00.000Z',
        status: 'PENDING',
        supplierResponse: 'ACCEPTED',
      },
      {
        id: 'request-2',
        requestType: 'SHORTAGE',
        requestNumber: 'PR-002',
        supplier: { id: 'supplier-1', name: 'مورد قطع الغيار' },
        warehouse: { name: 'المخزن الرئيسي' },
        items: [{ id: 'item-2' }, { id: 'item-3' }],
        createdAt: '2026-01-03T10:00:00.000Z',
        status: 'PENDING',
        supplierResponse: null,
      },
      {
        id: 'request-3',
        requestType: 'PURCHASE',
        requestNumber: 'PO-001',
        supplier: { id: 'supplier-2', name: 'مورد آخر' },
        warehouse: { name: 'المخزن الرئيسي' },
        items: [],
        createdAt: '2026-01-04T10:00:00.000Z',
        status: 'PENDING',
      },
    ]);

    expect(screen.getByRole('heading', { name: 'مورد قطع الغيار' })).toBeTruthy();
    expect(screen.getByText('2 طلب')).toBeTruthy();
    expect(screen.getByText('PR-001')).toBeTruthy();
    expect(screen.getByText('PR-002')).toBeTruthy();
    expect(screen.queryByText('PO-001')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'مورد آخر' })).toBeNull();
  });

  it('lets users edit a pending shortage request and resend it to a different supplier', async () => {
    const request = {
      id: 'request-edit',
      requestType: 'SHORTAGE',
      requestNumber: 'PR-EDIT',
      supplierId: 'supplier-1',
      supplier: { id: 'supplier-1', name: 'المورد الأول' },
      warehouse: { name: 'المخزن الرئيسي' },
      items: [{ id: 'line-1', itemId: 'item-1', item: { id: 'item-1', nameAr: 'فلتر' }, quantity: 2, estimatedPrice: 40 }],
      createdAt: '2026-01-03T10:00:00.000Z',
      status: 'PENDING',
      supplierResponse: null,
    };
    vi.mocked(api.updatePurchaseRequest).mockResolvedValue({ whatsappNotification: { sent: true } });
    await renderPurchaseForm([request], [], [
      { id: 'supplier-1', name: 'المورد الأول' },
      { id: 'supplier-2', name: 'المورد الثاني' },
    ], [
      { id: 'item-1', nameAr: 'فلتر', sku: 'FLT-1', purchasePrice: 40 },
      { id: 'item-2', nameAr: 'زيت', sku: 'OIL-1', purchasePrice: 65 },
    ]);

    fireEvent.click(await screen.findByRole('button', { name: 'تعديل الطلب' }));
    expect(await screen.findByRole('heading', { name: /تعديل طلب النواقص PR-EDIT/ })).toBeTruthy();
    const supplierSelect = screen.getAllByRole('combobox').find((element) =>
      element.tagName === 'SELECT' && (element as HTMLSelectElement).value === 'supplier-1',
    );
    expect(supplierSelect).toBeTruthy();
    fireEvent.change(supplierSelect!, { target: { value: 'supplier-2' } });
    const itemInput = screen.getByRole('combobox', { name: 'الصنف 1' });
    fireEvent.focus(itemInput);
    fireEvent.change(itemInput, { target: { value: 'زيت' } });
    fireEvent.click(screen.getByRole('option', { name: 'زيت (OIL-1)' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'الكمية 1' }), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ وإرسال للمورد' }));

    await waitFor(() => {
      expect(api.updatePurchaseRequest).toHaveBeenCalledWith('request-edit', expect.objectContaining({
        supplierId: 'supplier-2',
        items: [expect.objectContaining({ itemId: 'item-2', quantity: 5, estimatedPrice: 65 })],
      }));
    });
  });

  it('hides edit and cancellation controls after the supplier responds', async () => {
    await renderPurchaseForm([{
      id: 'request-replied',
      requestType: 'SHORTAGE',
      requestNumber: 'PR-REPLIED',
      supplier: { id: 'supplier-1', name: 'مورد القطع' },
      warehouse: { name: 'المخزن الرئيسي' },
      items: [],
      createdAt: '2026-01-03T10:00:00.000Z',
      status: 'SUPPLIER_CONFIRMED',
      supplierResponse: 'ACCEPTED',
    }]);

    expect(screen.queryByRole('button', { name: 'تعديل الطلب' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'إلغاء الطلب' })).toBeNull();
  });

  it('cancels a pending shortage request only after confirmation', async () => {
    vi.mocked(api.cancelPurchaseRequest).mockResolvedValue({ success: true });
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await renderPurchaseForm([{
      id: 'request-cancel',
      requestType: 'SHORTAGE',
      requestNumber: 'PR-CANCEL',
      supplier: { id: 'supplier-1', name: 'مورد القطع' },
      warehouse: { name: 'المخزن الرئيسي' },
      items: [],
      createdAt: '2026-01-03T10:00:00.000Z',
      status: 'PENDING',
      supplierResponse: null,
    }]);

    fireEvent.click(await screen.findByRole('button', { name: 'إلغاء الطلب' }));
    await waitFor(() => expect(api.cancelPurchaseRequest).toHaveBeenCalledWith('request-cancel'));
    confirmSpy.mockRestore();
  });

  it('does not ask for a warehouse when entering a purchase invoice', async () => {
    await renderPurchaseForm([], []);

    expect(screen.queryByLabelText('المستودع المستلم *')).toBeNull();
    expect(screen.queryByText('لا توجد مستودعات مسجلة')).toBeNull();
  });

  it('opens invoice details for review before showing approval and rejection actions', async () => {
    await renderPurchaseForm([], [{ id: 'warehouse-1', name: 'المخزن الرئيسي' }], [], [], '/purchases', [{
      id: 'invoice-1',
      invoiceNumber: 'PINV-001',
      supplierInvoiceNumber: 'SUP-001',
      supplier: { name: 'مورد الاختبار' },
      warehouse: { name: 'المخزن الرئيسي' },
      grandTotal: 250,
      paidAmount: 0,
      remainingAmount: 250,
      paymentMethod: 'CREDIT',
      status: 'DRAFT',
      createdById: 'creator-1',
      date: '2026-12-10T00:00:00.000Z',
      items: [{
        id: 'line-1',
        item: { nameAr: 'فلتر زيت', sku: 'FLT-1' },
        quantity: 2,
        unitPrice: 125,
        total: 250,
      }],
    }]);

    expect(screen.queryByRole('button', { name: 'اعتماد الفاتورة وتحديث المخزون والمالية' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'عرض ومراجعة' }));

    expect(await screen.findByRole('region', { name: 'مراجعة فاتورة PINV-001' })).toBeTruthy();
    expect(screen.getByText('فلتر زيت')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'اعتماد الفاتورة وتحديث المخزون والمالية' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'رفض الفاتورة' })).toBeTruthy();
  });

  it('lets the manager review and approve an invoice they created', async () => {
    await renderPurchaseForm([], [{ id: 'warehouse-1', name: 'المخزن الرئيسي' }], [], [], '/purchases', [{
      id: 'invoice-self',
      invoiceNumber: 'PINV-SELF',
      supplier: { name: 'مورد الاختبار' },
      warehouse: { name: 'المخزن الرئيسي' },
      grandTotal: 100,
      paidAmount: 0,
      remainingAmount: 100,
      paymentMethod: 'CREDIT',
      status: 'DRAFT',
      createdById: 'reviewer-1',
      date: '2026-12-10T00:00:00.000Z',
      items: [],
    }]);

    fireEvent.click(screen.getByRole('button', { name: 'عرض ومراجعة' }));

    expect(await screen.findByRole('region', { name: 'مراجعة فاتورة PINV-SELF' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'اعتماد الفاتورة وتحديث المخزون والمالية' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'رفض الفاتورة' })).toBeTruthy();
  });

  it('shows review details to a non-manager but hides invoice approval and rejection', async () => {
    mockAuth.user = { id: 'employee-1', role: 'employee' };
    await renderPurchaseForm([], [{ id: 'warehouse-1', name: 'المخزن الرئيسي' }], [], [], '/purchases', [{
      id: 'invoice-non-manager',
      invoiceNumber: 'PINV-EMPLOYEE',
      supplier: { name: 'مورد الاختبار' },
      warehouse: { name: 'المخزن الرئيسي' },
      grandTotal: 100,
      paidAmount: 0,
      remainingAmount: 100,
      paymentMethod: 'CREDIT',
      status: 'DRAFT',
      createdById: 'another-user',
      date: '2026-12-10T00:00:00.000Z',
      items: [],
    }]);

    fireEvent.click(screen.getByRole('button', { name: 'عرض ومراجعة' }));

    expect(await screen.findByRole('region', { name: 'مراجعة فاتورة PINV-EMPLOYEE' })).toBeTruthy();
    expect(screen.getByText('اعتماد أو رفض فواتير المشتريات متاح للمدير فقط.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'اعتماد الفاتورة وتحديث المخزون والمالية' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'رفض الفاتورة' })).toBeNull();
  });

  it('starts shortage request quantities at zero for manual entry', async () => {
    await renderPurchaseForm([], [], [], [
      { id: 'item-1', nameAr: 'فلتر زيت', totalQuantity: 1, minStock: 5, isLowStock: true },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'طلب النواقص من مورد' }));
    const quantityInput = await screen.findByRole('spinbutton', { name: 'الكمية المطلوبة لـ فلتر زيت' });
    expect((quantityInput as HTMLInputElement).value).toBe('0');
    expect((quantityInput as HTMLInputElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('checkbox', { name: 'اختيار فلتر زيت' }));
    expect((quantityInput as HTMLInputElement).disabled).toBe(false);

    fireEvent.change(quantityInput, { target: { value: '12' } });
    expect((quantityInput as HTMLInputElement).value).toBe('12');
  });

  it('sends only selected shortage items with the quantities entered by the user', async () => {
    vi.mocked(api.createPurchaseRequest).mockResolvedValue({
      requestNumber: 'PR-001',
      whatsappNotification: { sent: true },
    });

    await renderPurchaseForm([], [{ id: 'warehouse-1', name: 'المخزن الرئيسي' }], [
      { id: 'supplier-1', name: 'المورد الأول' },
    ], [
      { id: 'item-1', nameAr: 'فلتر زيت', totalQuantity: 1, minStock: 5, purchasePrice: 40 },
      { id: 'item-2', nameAr: 'طقم قاعدة موتور', totalQuantity: 0, minStock: 3, purchasePrice: 80 },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'طلب النواقص من مورد' }));
    fireEvent.change(screen.getByLabelText('المورد'), { target: { value: 'supplier-1' } });
    fireEvent.change(screen.getByLabelText('المخزن'), { target: { value: 'warehouse-1' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'اختيار فلتر زيت' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'الكمية المطلوبة لـ فلتر زيت' }), {
      target: { value: '7' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'إنشاء وإرسال الطلب' }));

    await waitFor(() => {
      expect(api.createPurchaseRequest).toHaveBeenCalledWith(expect.objectContaining({
        supplierId: 'supplier-1',
        warehouseId: 'warehouse-1',
        items: [{ itemId: 'item-1', quantity: 7, estimatedPrice: 40 }],
      }));
    });
  });

  it('creates custom supplier and warehouse names for a shortage request', async () => {
    vi.mocked(api.createSupplier).mockResolvedValue({
      data: { id: 'supplier-custom', name: 'مورد حر' },
    });
    vi.mocked(api.createWarehouse).mockResolvedValue({
      data: { id: 'warehouse-custom', name: 'مخزن حر' },
    });
    vi.mocked(api.createPurchaseRequest).mockResolvedValue({
      requestNumber: 'PR-002',
      whatsappNotification: { sent: true },
    });
    await renderPurchaseForm([], [], [], [
      { id: 'item-1', nameAr: 'فلتر زيت', totalQuantity: 1, minStock: 5, purchasePrice: 40 },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'طلب النواقص من مورد' }));
    fireEvent.change(screen.getByLabelText('المورد'), { target: { value: 'مورد حر' } });
    fireEvent.change(screen.getByLabelText('المخزن'), { target: { value: 'مخزن حر' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'اختيار فلتر زيت' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'الكمية المطلوبة لـ فلتر زيت' }), {
      target: { value: '4' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'إنشاء وإرسال الطلب' }));

    await waitFor(() => {
      expect(api.createSupplier).toHaveBeenCalledWith({ name: 'مورد حر', active: true });
      expect(api.createWarehouse).toHaveBeenCalledWith(expect.objectContaining({
        name: 'مخزن حر',
        active: true,
      }));
      expect(api.createPurchaseRequest).toHaveBeenCalledWith(expect.objectContaining({
        supplierId: 'supplier-custom',
        warehouseId: 'warehouse-custom',
        items: [{ itemId: 'item-1', quantity: 4, estimatedPrice: 40 }],
      }));
    });
  });

  it('filters shortage items by name, SKU, barcode, or part number', async () => {
    await renderPurchaseForm([], [], [], [
      { id: 'item-1', nameAr: 'فلتر زيت', sku: 'FLT-1', totalQuantity: 1, minStock: 5 },
      { id: 'item-2', nameAr: 'طقم قاعدة موتور', sku: 'ENG-2', totalQuantity: 0, minStock: 3 },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'طلب النواقص من مورد' }));
    fireEvent.change(screen.getByLabelText('بحث عن قطعة'), { target: { value: 'ENG-2' } });

    expect(screen.queryByRole('checkbox', { name: 'اختيار فلتر زيت' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'اختيار طقم قاعدة موتور' })).toBeTruthy();
  });

  it('shows historical price summaries and supplier credit terms for a low-stock item', async () => {
    vi.mocked(api.getSupplierPriceHistory).mockResolvedValue({
      item: { id: 'item-1', nameAr: 'فلتر زيت', sku: 'FLT-1' },
      summary: {
        lastPrice: 120,
        minPrice: 100,
        maxPrice: 150,
        averagePrice: 125,
        lastSupplyDate: '2026-11-20T00:00:00.000Z',
        lastSupplier: { name: 'المورد الأخير', paymentTermsDays: 30 },
        observations: 8,
        spreadPercent: 50,
      },
      prices: [
        {
          supplier: { name: 'المورد الأخير' },
          invoiceNumber: 'PUR-8',
          date: '2026-11-20T00:00:00.000Z',
          quantity: 5,
          unitPrice: 120,
        },
        {
          supplier: { name: 'المورد السابق' },
          invoiceNumber: 'PUR-7',
          date: '2026-10-20T00:00:00.000Z',
          quantity: 5,
          unitPrice: 130,
        },
      ],
    } as any);

    await renderPurchaseForm([], [], [], [
      { id: 'item-1', nameAr: 'فلتر زيت', totalQuantity: 0, minStock: 2 },
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'طلب النواقص من مورد' }));
    fireEvent.click(screen.getByRole('button', { name: 'مقارنة الموردين' }));

    expect(await screen.findByText('متوسط السعر')).toBeTruthy();
    expect(screen.getByText('المورد الأخير')).toBeTruthy();
    expect(screen.getByText(/ائتمان المورد الحالي: 30 يوم/)).toBeTruthy();
    expect(screen.getByRole('img', { name: 'رسم اتجاه أسعار آخر التوريدات' })).toBeTruthy();
  });
});
