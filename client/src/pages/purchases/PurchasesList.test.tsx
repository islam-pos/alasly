import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { api } from '../../services/api';
import { PurchasesList } from './PurchasesList';

vi.mock('../../services/api', () => ({
  api: {
    getPurchaseInvoices: vi.fn(),
    getSuppliers: vi.fn(),
    getWarehouses: vi.fn(),
    getItems: vi.fn(),
    getPurchaseRequests: vi.fn(),
    getCategories: vi.fn(),
    getUnits: vi.fn(),
    createSupplier: vi.fn(),
    createItem: vi.fn(),
  },
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'admin' } }),
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

afterEach(cleanup);

const renderPurchaseForm = async (purchaseRequests: any[] = [], warehouses = [{ id: 'warehouse-1', name: 'المخزن الرئيسي' }]) => {
  vi.mocked(api.getPurchaseInvoices).mockResolvedValue({ data: [] });
  vi.mocked(api.getSuppliers).mockResolvedValue({ data: [] });
  vi.mocked(api.getWarehouses).mockResolvedValue({ data: warehouses });
  vi.mocked(api.getItems).mockResolvedValue({ data: [] });
  vi.mocked(api.getPurchaseRequests).mockResolvedValue({ data: purchaseRequests });
  vi.mocked(api.getCategories).mockResolvedValue({ data: [{ id: 'category-1' }] });
  vi.mocked(api.getUnits).mockResolvedValue({ data: [{ id: 'unit-1' }] });

  render(<MemoryRouter initialEntries={['/purchases?action=new']}><PurchasesList /></MemoryRouter>);
  return screen.findByPlaceholderText('اكتب أو اختر اسم المورد');
};

describe('PurchasesList invoice entry', () => {
  it('creates a typed supplier with the entered details from the invoice form', async () => {
    vi.mocked(api.createSupplier).mockResolvedValue({
      data: { id: 'supplier-1', name: 'مورد جديد' },
    });

    const supplierInput = await renderPurchaseForm();
    fireEvent.focus(supplierInput);
    fireEvent.change(supplierInput, { target: { value: 'مورد جديد' } });
    fireEvent.click(screen.getByRole('option', { name: 'إضافة «مورد جديد» كعنصر جديد' }));

    const supplierDetails = screen.getByRole('region', { name: 'بيانات المورد الجديد' });
    fireEvent.change(screen.getByLabelText('رقم الهاتف *'), { target: { value: '01012345678' } });
    fireEvent.change(screen.getByLabelText('الشركة التجارية'), { target: { value: 'شركة تجريبية' } });
    const emailInput = screen.getByLabelText('البريد الإلكتروني');
    fireEvent.change(emailInput, { target: { value: 'not-an-email' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ المورد واختياره' }));
    expect(api.createSupplier).not.toHaveBeenCalled();

    fireEvent.change(emailInput, { target: { value: 'supplier@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ المورد واختياره' }));

    await waitFor(() => expect(api.createSupplier).toHaveBeenCalledWith(expect.objectContaining({
      name: 'مورد جديد',
      phone: '01012345678',
      company: 'شركة تجريبية',
      email: 'supplier@example.com',
      paymentTermsDays: 30,
      creditLimit: 0,
    })));
    await waitFor(() => expect(supplierDetails.isConnected).toBe(false));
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

  it('shows an explicit empty warehouse option when no warehouses exist', async () => {
    await renderPurchaseForm([], []);

    expect(screen.getByRole('option', { name: 'لا توجد مستودعات مسجلة' })).toBeTruthy();
  });
});
