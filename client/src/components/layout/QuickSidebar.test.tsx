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
  hasPermissionMock.mockReturnValue(true);
  vi.spyOn(api.master, 'getCompany').mockResolvedValue({ data: {} });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('QuickSidebar account shortcuts', () => {
  it('links account and shortage shortcuts to their existing pages', () => {
    render(<MemoryRouter><QuickSidebar /></MemoryRouter>);

    expect(screen.getByRole('link', { name: 'حسابات العملاء' }).getAttribute('href')).toBe('/customers');
    expect(screen.getByRole('link', { name: 'حسابات الموردين' }).getAttribute('href')).toBe('/suppliers');
    expect(screen.getByRole('link', { name: 'كشكول النواقص' }).getAttribute('href')).toBe('/purchases?tab=shortages');
    expect(screen.getByRole('link', { name: 'كل أوامر الإصلاح' }).getAttribute('href')).toBe('/workshop/job-cards');
  });

  it('shows account and shortage shortcuts only to users with matching permissions', () => {
    hasPermissionMock.mockImplementation((permission: string) => permission === 'manage_sales');
    render(<MemoryRouter><QuickSidebar /></MemoryRouter>);

    expect(screen.getByRole('link', { name: 'حسابات العملاء' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'حسابات الموردين' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'كشكول النواقص' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'كل أوامر الإصلاح' })).toBeNull();
  });
});