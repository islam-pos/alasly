import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../services/api';
import { Suppliers } from './Suppliers';

vi.mock('../../services/api', () => ({
  api: {
    getSuppliers: vi.fn(),
    getAllSupplierStatements: vi.fn(),
    getSupplierStatement: vi.fn(),
    updateSupplier: vi.fn(),
    getCustomerSupplierClearingEligibility: vi.fn(),
    createCustomerSupplierClearing: vi.fn(),
  },
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ hasPermission: (permission: string) => permission === 'manage_accounting' }),
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

afterEach(cleanup);

describe('Supplier customer clearing', () => {
  it('updates supplier name and contact details from the suppliers list', async () => {
    const supplier = {
      id: 'supplier-1',
      code: 'SUP-01',
      name: 'مورد قطع الغيار',
      company: 'شركة قطع الغيار',
      phone: '01000000000',
      mobile: '01100000000',
      email: 'old@example.com',
      address: 'القاهرة',
      currentBalance: 80,
      paymentTermsDays: 30,
      _count: { purchaseInvoices: 2, purchaseOrders: 0 },
    };
    vi.mocked(api.getSuppliers).mockResolvedValue({ data: [supplier] } as any);
    vi.mocked(api.updateSupplier).mockResolvedValue({ data: { ...supplier, name: 'مورد محدث' } } as any);

    render(<Suppliers />);
    fireEvent.click(await screen.findByRole('button', { name: 'تعديل بيانات المورد مورد قطع الغيار' }));
    fireEvent.change(screen.getByLabelText('اسم المورد'), { target: { value: 'مورد محدث' } });
    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), { target: { value: 'new@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ التعديلات' }));

    await waitFor(() => expect(api.updateSupplier).toHaveBeenCalledWith(
      'supplier-1',
      expect.objectContaining({ name: 'مورد محدث', email: 'new@example.com', phone: '01000000000' }),
    ));
  });

  it('limits clearing to the linked balances and submits against the linked customer', async () => {
    vi.mocked(api.getSuppliers).mockResolvedValue({
      data: [{
        id: 'supplier-1',
        code: 'SUP-01',
        name: 'مورد قطع الغيار',
        phone: '01000000000',
        currentBalance: 80,
        paymentTermsDays: 30,
        customer: { id: 'customer-1', name: 'عميل الشركة', currentBalance: 100 },
        _count: { purchaseInvoices: 2, purchaseOrders: 0 },
      }],
    } as any);
    vi.mocked(api.getCustomerSupplierClearingEligibility).mockResolvedValue({
      customer: { id: 'customer-1', name: 'عميل الشركة', currentBalance: 100 },
      supplier: { id: 'supplier-1', name: 'مورد قطع الغيار', currentBalance: 80 },
    } as any);
    vi.mocked(api.createCustomerSupplierClearing).mockResolvedValue({
      referenceNumber: 'CLR-2026-123456789012',
      amount: 40,
    } as any);

    render(<Suppliers />);
    fireEvent.click(await screen.findByRole('button', { name: /مقاصة/ }));
    expect(await screen.findByText(/الحد الأقصى القابل للمقاصة: 80/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('مبلغ المقاصة'), { target: { value: '40' } });
    fireEvent.change(screen.getByLabelText('ملاحظات'), { target: { value: 'تسوية شهرية' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد المقاصة' }));

    await waitFor(() => {
      expect(api.createCustomerSupplierClearing).toHaveBeenCalledWith({
        customerId: 'customer-1',
        amount: 40,
        notes: 'تسوية شهرية',
      });
    });
    await waitFor(() => expect(screen.queryByText('مقاصة العميل والمورد')).toBeNull());
  });
});
