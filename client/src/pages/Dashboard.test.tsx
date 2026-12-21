import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { api } from '../services/api';
import { Dashboard } from './Dashboard';

vi.mock('recharts', () => {
  const Chart = ({ children }: { children?: ReactNode }) => children ?? null;
  return {
    ResponsiveContainer: Chart,
    AreaChart: Chart,
    Area: Chart,
    BarChart: Chart,
    Bar: Chart,
    XAxis: Chart,
    YAxis: Chart,
    Tooltip: Chart,
    CartesianGrid: Chart,
    PieChart: Chart,
    Pie: Chart,
    Cell: Chart,
    Legend: Chart,
  };
});

vi.mock('../services/api', () => ({
  api: {
    getDashboardStats: vi.fn(),
    getDashboardCharts: vi.fn(),
    getDashboardAlerts: vi.fn(),
  },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ hasPermission: () => true }),
}));

afterEach(cleanup);

describe('Dashboard stat cards', () => {
  it('links each visible metric card to its related screen', async () => {
    vi.mocked(api.getDashboardStats).mockResolvedValue({});
    vi.mocked(api.getDashboardCharts).mockResolvedValue({ last7Days: [] });
    vi.mocked(api.getDashboardAlerts).mockResolvedValue([]);

    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    const expectedRoutes: Record<string, string> = {
      'فتح المبيعات - مبيعات اليوم': '/sales',
      'فتح التقارير - مبيعات الشهر': '/reports',
      'فتح أوامر الإصلاح - إيرادات الصيانة': '/workshop/job-cards',
      'فتح الأرباح - تكلفة قطع الغيار': '/profits',
      'فتح المصروفات الشهرية': '/financials?tab=expenses',
      'فتح أوامر الإصلاح - السيارات داخل الورشة': '/workshop/job-cards',
      'فتح أوامر الإصلاح المفتوحة': '/workshop/job-cards',
      'فتح فواتير اليوم': '/sales',
      'فتح العملاء - المستحقات': '/customers',
      'فتح الموردين - المستحقات': '/suppliers',
    };

    for (const [label, route] of Object.entries(expectedRoutes)) {
      expect((await screen.findByRole('link', { name: label })).getAttribute('href')).toBe(route);
    }

    expect(screen.queryByText('صافي الأرباح')).toBeNull();
    expect(screen.queryByText('قيمة المخزون الحالي')).toBeNull();
  });
});
