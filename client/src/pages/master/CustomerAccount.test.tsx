import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { api } from '../../services/api';
import { CustomerAccount } from './CustomerAccount';

vi.mock('../../services/api', () => ({
  api: {
    getCustomers: vi.fn(),
    getCustomerStatement: vi.fn(),
    getSupplierStatement: vi.fn(),
  },
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ hasPermission: () => true }),
}));

afterEach(cleanup);

describe('Customer account page', () => {
  it('combines linked sales and purchase invoices and opens an invoice for review', async () => {
    const customer = {
      id: 'customer-1',
      code: 'CUS-001',
      name: 'عميل ومورد',
      phone: '01000000000',
      currentBalance: 120,
      supplier: { id: 'supplier-1', name: 'المورد المرتبط' },
      salesInvoices: [{
        id: 'sale-1',
        invoiceNumber: 'SALE-001',
        date: '2026-01-03T00:00:00.000Z',
        grandTotal: 50,
        paidAmount: 20,
        remainingAmount: 30,
        status: 'PARTIALLY_PAID',
        items: [{ id: 'sale-line-1', item: { nameAr: 'فلتر زيت' }, quantity: 2, unitPrice: 25, total: 50 }],
      }],
    };
    vi.mocked(api.getCustomers).mockResolvedValue({ data: [customer] } as any);
    vi.mocked(api.getCustomerStatement).mockResolvedValue({
      customer,
      totalSpent: 50,
      currentBalance: 120,
    } as any);
    vi.mocked(api.getSupplierStatement).mockResolvedValue({
      supplier: { id: 'supplier-1', name: 'المورد المرتبط', currentBalance: 30 },
      totalPurchases: 80,
      totalRemaining: 30,
      purchaseInvoices: [{
        id: 'purchase-1',
        invoiceNumber: 'PUR-001',
        date: '2026-01-04T00:00:00.000Z',
        grandTotal: 80,
        paidAmount: 50,
        remainingAmount: 30,
        status: 'PARTIALLY_PAID',
        items: [{ id: 'purchase-line-1', item: { nameAr: 'زيت محرك' }, quantity: 4, unitPrice: 20, total: 80 }],
      }],
    } as any);

    render(
      <MemoryRouter initialEntries={['/customers/customer-1/account']}>
        <Routes>
          <Route path="/customers/:id/account" element={<CustomerAccount />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('SALE-001')).toBeTruthy();
    expect(screen.getByText('PUR-001')).toBeTruthy();
    expect(screen.getByText('صافي الفرق بين الرصيدين')).toBeTruthy();
    expect(screen.getByText(/٩٠/)).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: /مراجعة الفاتورة/ })[1]);
    expect(await screen.findByRole('dialog', { name: 'مراجعة الفاتورة SALE-001' })).toBeTruthy();
    expect(screen.getByText('فلتر زيت')).toBeTruthy();
    await waitFor(() => expect(api.getSupplierStatement).toHaveBeenCalledWith('supplier-1'));
  });
});
