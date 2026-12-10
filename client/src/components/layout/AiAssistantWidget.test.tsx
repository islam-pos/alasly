import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { api } from '../../services/api';
import { AiAssistantWidget } from './AiAssistantWidget';

vi.mock('../../services/api', () => ({
  api: {
    assistantChat: vi.fn(),
    assistantConfirm: vi.fn(),
    assistantInventorySearch: vi.fn(),
    assistantSearchRepairCustomers: vi.fn(),
    assistantSearchRepairVehicles: vi.fn(),
    createJobCard: vi.fn(),
  },
}));

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
});

describe('AiAssistantWidget', () => {
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
    vi.mocked(api.assistantChat).mockReset();
    vi.mocked(api.assistantConfirm).mockReset();
    vi.mocked(api.assistantInventorySearch).mockReset();
    vi.mocked(api.assistantSearchRepairCustomers).mockReset();
    vi.mocked(api.assistantSearchRepairVehicles).mockReset();
    vi.mocked(api.createJobCard).mockReset();
    vi.mocked(api.assistantInventorySearch).mockResolvedValue({
      query: 'فلتر الزيت',
      items: [{
        sku: 'OIL-1',
        nameAr: 'فلتر الزيت',
        nameEn: null,
        partNumber: 'P-1',
        defaultLocation: 'رف A1',
        unit: { name: 'قطعة', symbol: null },
        totalQuantity: 12,
        availableQuantity: 9,
        warehouses: [{ name: 'المخزن الرئيسي', quantity: 12, availableQuantity: 9 }],
      }],
    });
    vi.mocked(api.assistantChat).mockResolvedValue({ reply: 'افتح الورشة.', mode: 'local' });
    vi.mocked(api.assistantConfirm).mockResolvedValue({ ok: true });
    vi.mocked(api.assistantSearchRepairCustomers).mockResolvedValue({
      customers: [{ id: 'customer-1', name: 'أحمد محمد', phone: '01000000000', mobile: null }],
    });
    vi.mocked(api.assistantSearchRepairVehicles).mockResolvedValue({
      vehicles: [{
        id: 'vehicle-1',
        customerId: 'customer-1',
        plateNumber: 'ABC-123',
        make: 'تويوتا',
        model: 'كورولا',
        year: 2022,
        currentOdometer: 45000,
      }],
    });
    vi.mocked(api.createJobCard).mockResolvedValue({ id: 'repair-1', orderNumber: 'JC-2026-001' });
  });

  it('keeps live inventory results out of AI chat requests', async () => {
    render(<MemoryRouter><AiAssistantWidget /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'فتح مساعد Alasly' }));

    fireEvent.click(screen.getByRole('button', { name: 'أين قطعة فلتر الزيت؟' }));
    fireEvent.click(screen.getByRole('button', { name: 'إرسال السؤال' }));

    expect(await screen.findByText(/نتائج البحث عن/)).toBeTruthy();
    expect(api.assistantInventorySearch).toHaveBeenCalledWith('فلتر الزيت');
    expect(api.assistantChat).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole('textbox', { name: 'اكتب سؤالك للمساعد' }), {
      target: { value: 'كيف أفتح أمر إصلاح؟' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'إرسال السؤال' }));

    await waitFor(() => expect(api.assistantChat).toHaveBeenCalledOnce());
    const sentMessages = vi.mocked(api.assistantChat).mock.calls[0][0];
    expect(sentMessages.some((message) => message.content.includes('فلتر الزيت'))).toBe(false);
    expect(sentMessages.some((message) => message.content.includes('المخزن الرئيسي'))).toBe(false);
    expect(sentMessages.some((message) => message.content.includes('12'))).toBe(false);
  });

  it('displays Gemini source citations as external links', async () => {
    vi.mocked(api.assistantChat).mockResolvedValue({
      reply: 'هذه إجابة عامة.',
      mode: 'ai',
      sources: [{ title: 'المصدر الرسمي', url: 'https://example.com/source' }],
    });

    render(<MemoryRouter><AiAssistantWidget /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'فتح مساعد Alasly' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'اكتب سؤالك للمساعد' }), {
      target: { value: 'سؤال عام' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'إرسال السؤال' }));

    const source = await screen.findByRole('link', { name: 'المصدر الرسمي' });
    expect(source.getAttribute('href')).toBe('https://example.com/source');
    expect(source.getAttribute('target')).toBe('_blank');
    expect(source.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('shows an editable confirmation card and confirms the proposed action', async () => {
    vi.mocked(api.assistantChat).mockResolvedValue({
      reply: 'أعددت تعديل المخزن.',
      mode: 'ai',
      actions: [{
        id: 'action-1',
        toolName: 'manage_inventory',
        title: 'تعديل رصيد المخزن',
        summary: 'خصم قطعتين',
        data: { action: 'adjust', itemId: 'item-1', warehouseId: 'warehouse-1', quantity: 2, direction: 'deduct' },
        requiresConfirmation: true,
        idempotencyKey: 'idem-1',
      }],
    });
    render(<MemoryRouter><AiAssistantWidget /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'فتح مساعد Alasly' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'اكتب سؤالك للمساعد' }), {
      target: { value: 'اعمل إجراء مؤقت' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'إرسال السؤال' }));

    const editBox = await screen.findByRole('textbox', { name: 'تعديل بيانات تعديل رصيد المخزن' });
    fireEvent.change(editBox, {
      target: { value: JSON.stringify({ action: 'adjust', itemId: 'item-1', warehouseId: 'warehouse-1', quantity: 3, direction: 'deduct' }) },
    });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد التنفيذ' }));

    await waitFor(() => expect(api.assistantConfirm).toHaveBeenCalledWith(expect.objectContaining({
      id: 'action-1',
      data: expect.objectContaining({ quantity: 3 }),
    })));
    expect(await screen.findByText('تم تنفيذ العملية: تعديل رصيد المخزن')).toBeTruthy();
  });

  it('creates a repair order only after displaying a review and receiving confirmation', async () => {
    render(<MemoryRouter><AiAssistantWidget /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'فتح مساعد Alasly' }));
    fireEvent.click(screen.getByRole('button', { name: 'افتح أمر إصلاح جديد' }));
    fireEvent.click(screen.getByRole('button', { name: 'إرسال السؤال' }));

    fireEvent.change(screen.getByRole('textbox', { name: 'ابحث عن العميل بالاسم أو الهاتف' }), {
      target: { value: 'أحمد محمد' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'بحث' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: /أحمد محمد/ }));

    fireEvent.change(screen.getByRole('textbox', { name: 'ابحث عن سيارة العميل' }), {
      target: { value: 'ABC-123' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'بحث' })[1]);
    fireEvent.click(await screen.findByRole('button', { name: /ABC-123/ }));
    fireEvent.change(screen.getByRole('textbox', { name: /شكوى العميل والأعطال/ }), {
      target: { value: 'صوت في المحرك عند التشغيل' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'مراجعة أمر الإصلاح' }));
    expect(await screen.findByText('لن يتم الحفظ إلا بعد ضغطك على «تأكيد إنشاء أمر الإصلاح».')).toBeTruthy();
    expect(api.createJobCard).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'تأكيد إنشاء أمر الإصلاح' }));
    await waitFor(() => expect(api.createJobCard).toHaveBeenCalledOnce());
    expect(api.createJobCard).toHaveBeenCalledWith(expect.objectContaining({
      customerId: 'customer-1',
      vehicleId: 'vehicle-1',
      currentOdometer: 45000,
      customerComplaint: 'صوت في المحرك عند التشغيل',
    }));
    expect(await screen.findByText('تم إنشاء أمر الإصلاح JC-2026-001 بنجاح.')).toBeTruthy();
  });
});
