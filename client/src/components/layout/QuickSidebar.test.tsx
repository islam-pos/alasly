import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { api } from '../../services/api';
import { QuickSidebar } from './QuickSidebar';

const { hasPermissionMock } = vi.hoisted(() => ({
  hasPermissionMock: vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: { role: 'staff' },
    hasPermission: hasPermissionMock,
  }),
}));

beforeEach(() => {
  vi.spyOn(api.master, 'getCompany').mockResolvedValue({ data: {} });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('QuickSidebar account shortcuts', () => {
  it('links customer and supplier accounts to their existing pages', () => {
    hasPermissionMock.mockReturnValue(true);
    render(<MemoryRouter><QuickSidebar /></MemoryRouter>);

    expect(screen.getByRole('link', { name: 'حسابات العملاء' }).getAttribute('href')).toBe('/customers');
    expect(screen.getByRole('link', { name: 'حسابات الموردين' }).getAttribute('href')).toBe('/suppliers');
  });

  it('shows account shortcuts only to users with the matching permissions', () => {
    hasPermissionMock.mockImplementation((permission: string) => permission === 'manage_sales');
    render(<MemoryRouter><QuickSidebar /></MemoryRouter>);

    expect(screen.getByRole('link', { name: 'حسابات العملاء' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'حسابات الموردين' })).toBeNull();
  });
});
