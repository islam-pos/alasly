import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, FileText, RotateCcw, ShoppingCart } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const invoiceShortcuts = [
  {
    title: 'فواتير البيع',
    description: 'عرض ومتابعة فواتير البيع والصيانة',
    to: '/sales',
    permission: 'manage_sales',
    icon: ArrowUpRight,
    color: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  {
    title: 'فواتير الشراء',
    description: 'عرض فواتير الموردين ومتابعة استلام المخزون',
    to: '/purchases',
    permission: 'manage_purchases',
    icon: ShoppingCart,
    color: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  },
  {
    title: 'مرتجع البيع',
    description: 'إنشاء ومراجعة مرتجعات فواتير البيع',
    to: '/sales?tab=returns',
    permission: 'manage_sales',
    icon: RotateCcw,
    color: 'border-rose-200 bg-rose-50 text-rose-800',
  },
  {
    title: 'مرتجع الشراء',
    description: 'إنشاء ومراجعة مرتجعات فواتير الموردين',
    to: '/purchases?tab=returns',
    permission: 'manage_purchases',
    icon: ArrowDownLeft,
    color: 'border-amber-200 bg-amber-50 text-amber-800',
  },
];

export const InvoiceHub: React.FC = () => {
  const { hasPermission } = useAuth();
  const visibleShortcuts = invoiceShortcuts.filter((shortcut) => hasPermission(shortcut.permission));

  return (
    <div className="space-y-6 pb-12">
      <header className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-brand-50 p-2 text-brand-700"><FileText className="h-5 w-5" /></span>
          <div>
            <h1 className="text-xl font-black text-slate-900">الفواتير</h1>
            <p className="mt-1 text-xs text-slate-500">اختر القسم المطلوب لإدارة الفواتير والمرتجعات.</p>
          </div>
        </div>
      </header>

      <section aria-label="اختصارات الفواتير" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {visibleShortcuts.map((shortcut) => {
          const Icon = shortcut.icon;
          return (
            <Link
              key={shortcut.title}
              to={shortcut.to}
              className={`group rounded-2xl border p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-md ${shortcut.color}`}
            >
              <span className="mb-4 inline-flex rounded-xl bg-white/80 p-2.5">
                <Icon className="h-5 w-5" />
              </span>
              <h2 className="font-black">{shortcut.title}</h2>
              <p className="mt-2 text-xs leading-5 opacity-80">{shortcut.description}</p>
            </Link>
          );
        })}
      </section>
    </div>
  );
};
