import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { api } from '../../services/api';
import { InvoiceHub } from './InvoiceHub';
import { PurchaseReturnsList, SalesReturnsList } from './InvoiceReturns';

vi.mock('../../services/api', () => ({
  api: {
    getSalesReturns: vi.fn(),
    getSalesInvoices: vi.fn(),
    createSalesReturn: vi.fn(),
    getPurchaseReturns: vi.fn(),
    getPurchaseInvoices: vi.fn(),
    createPurchaseReturn: vi.fn(),
  },
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ hasPermission: () => true }),
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

afterEach(cleanup);

describe('Invoice shortcuts and returns', () => {
  it('shows four invoice and return shortcuts', () => {
    render(<MemoryRouter><InvoiceHub /></MemoryRouter>);

    const destinations = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(destinations).toEqual([
      '/sales',
      '/purchases',
      '/sales?tab=returns',
      '/purchases?tab=returns',
    ]);
  });

  it('creates a sales return with the selected partial quantity', async () => {
    vi.mocked(api.getSalesReturns).mockResolvedValue({ data: [] });
    vi.mocked(api.getSalesInvoices).mockResolvedValue({
      data: [{
        id: 'sales-invoice-1',
        invoiceNumber: 'POS-2026-001',
        invoiceType: 'POS',
        status: 'POSTED',
        customer: { name: 'عميل' },
        items: [{ id: 'line-1', itemId: 'item-1', itemType: 'PART', quantity: 2, unitPrice: 50, item: { nameAr: 'فلتر' } }],
      }],
    });
    vi.mocked(api.createSalesReturn).mockResolvedValue({ returnNumber: 'RET-2026-001' });

    render(<MemoryRouter><SalesReturnsList /></MemoryRouter>);
    await waitFor(() => expect(api.getSalesInvoices).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'مرتجع بيع جديد' }));
    fireEvent.change(screen.getByLabelText('الفاتورة الأصلية *'), { target: { value: 'sales-invoice-1' } });
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /اعتماد المرتجع/ }));

    await waitFor(() => expect(api.createSalesReturn).toHaveBeenCalledWith({
      salesInvoiceId: 'sales-invoice-1',
      items: [{ itemId: 'item-1', quantity: 1 }],
      reason: '',
    }));
  });

  it('creates a purchase return from the selected original purchase invoice', async () => {
    vi.mocked(api.getPurchaseReturns).mockResolvedValue({ data: [] });
    vi.mocked(api.getPurchaseInvoices).mockResolvedValue({
      data: [{
        id: 'purchase-invoice-1',
        invoiceNumber: 'PINV-2026-001',
        status: 'POSTED',
        supplier: { name: 'المورد' },
        items: [{ id: 'line-1', itemId: 'item-1', quantity: 3, unitPrice: 25, item: { nameAr: 'زيت' } }],
      }],
    });
    vi.mocked(api.createPurchaseReturn).mockResolvedValue({ returnNumber: 'PRET-2026-001' });

    render(<MemoryRouter><PurchaseReturnsList /></MemoryRouter>);
    await waitFor(() => expect(api.getPurchaseInvoices).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'مرتجع شراء جديد' }));
    fireEvent.change(screen.getByLabelText('الفاتورة الأصلية *'), { target: { value: 'purchase-invoice-1' } });
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /اعتماد المرتجع/ }));

    await waitFor(() => expect(api.createPurchaseReturn).toHaveBeenCalledWith({
      purchaseInvoiceId: 'purchase-invoice-1',
      items: [{ itemId: 'item-1', quantity: 2 }],
      reason: '',
      expectedResolutionDate: null,
    }));
  });
});
