import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { api } from '../../services/api';
import { CustomersVehicles } from './CustomersVehicles';

vi.mock('../../services/api', () => ({
  api: {
    getCustomers: vi.fn(),
    getVehicles: vi.fn(),
    updateCustomer: vi.fn(),
  },
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ hasPermission: () => true }),
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

afterEach(cleanup);

describe('Customer records', () => {
  it('links to the customer account and saves edits to personal details', async () => {
    const customer = {
      id: 'customer-1',
      code: 'CUS-001',
      name: 'عميل تجريبي',
      phone: '01000000000',
      mobile: '01100000000',
      email: 'old@example.com',
      address: 'القاهرة',
      taxNumber: '123',
      customerType: 'INDIVIDUAL',
      creditLimit: 1000,
      currentBalance: 0,
      vehicles: [],
      _count: { repairOrders: 0 },
    };
    vi.mocked(api.getCustomers).mockResolvedValue({ data: [customer] } as any);
    vi.mocked(api.updateCustomer).mockResolvedValue({ data: { ...customer, name: 'عميل محدث' } } as any);

    render(<MemoryRouter initialEntries={['/customers']}><CustomersVehicles /></MemoryRouter>);

    expect((await screen.findByRole('link', { name: /عرض الحساب/ })).getAttribute('href')).toBe('/customers/customer-1/account');
    fireEvent.click(screen.getByRole('button', { name: 'تعديل بيانات العميل عميل تجريبي' }));
    fireEvent.change(screen.getByLabelText('اسم العميل'), { target: { value: 'عميل محدث' } });
    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), { target: { value: 'new@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ التعديلات' }));

    await waitFor(() => expect(api.updateCustomer).toHaveBeenCalledWith(
      'customer-1',
      expect.objectContaining({ name: 'عميل محدث', email: 'new@example.com', phone: '01000000000' }),
    ));
  });
});
