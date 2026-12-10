import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Zap,
  Home,
  Search,
  ShoppingCart,
  Wrench,
  Receipt,
  FileSpreadsheet,
  PackageMinus,
  ArrowDownLeft,
  ArrowUpRight,
  UserPlus,
  PackagePlus,
  Warehouse,
  Car,
  MessageCircle,
  Send,
  Users,
  Building2,
} from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { GlobalSearchModal } from './GlobalSearchModal';

export const QuickSidebar: React.FC = () => {
  const location = useLocation();
  const { user, hasPermission } = useAuth();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [support, setSupport] = useState({
    supportTitle: 'الدعم الفني والخدمات',
    supportDescription: 'مركز صيانة متكامل 24/7 مع نظام فحص إلكتروني دقيق.',
    supportPhoneLabel: 'الرقم الموحد',
    supportPhone: '920000000',
  });

  useEffect(() => {
    const cachedCompany = localStorage.getItem('alasly-print-company');
    if (cachedCompany) {
      try {
        const company = JSON.parse(cachedCompany);
        setSupport({
          supportTitle: company.supportTitle || 'الدعم الفني والخدمات',
          supportDescription: company.supportDescription || 'مركز صيانة متكامل 24/7 مع نظام فحص إلكتروني دقيق.',
          supportPhoneLabel: company.supportPhoneLabel || 'الرقم الموحد',
          supportPhone: company.supportPhone || '920000000',
        });
      } catch (error) {
        console.error('Failed to read cached company support details:', error);
      }
    }

    const loadSupport = () => {
      api.master.getCompany()
        .then(({ data }) => {
          const details = {
            supportTitle: data.supportTitle || 'الدعم الفني والخدمات',
            supportDescription: data.supportDescription || 'مركز صيانة متكامل 24/7 مع نظام فحص إلكتروني دقيق.',
            supportPhoneLabel: data.supportPhoneLabel || 'الرقم الموحد',
            supportPhone: data.supportPhone || '920000000',
          };
          setSupport(details);
          localStorage.setItem('alasly-print-company', JSON.stringify(data));
        })
        .catch((error) => console.error('Failed to load company support details:', error));
    };
    loadSupport();
    window.addEventListener('alasly-company-updated', loadSupport);
    return () => window.removeEventListener('alasly-company-updated', loadSupport);
  }, []);

  const shortcuts = [
    { label: 'الفواتير', to: '/invoices', icon: Receipt, color: 'text-brand-600 bg-brand-50' },
    { label: 'فاتورة بيع (POS)', to: '/pos', icon: ShoppingCart, color: 'text-emerald-600 bg-emerald-50' },
    { label: 'كل أوامر الإصلاح', to: '/workshop/job-cards', icon: Wrench, color: 'text-amber-700 bg-amber-50' },
    { label: 'فتح أمر إصلاح', to: '/workshop/job-cards?action=new', icon: Wrench, color: 'text-amber-600 bg-amber-50' },
    { label: 'فاتورة صيانة', to: '/sales?type=MAINTENANCE', icon: Receipt, color: 'text-blue-600 bg-blue-50' },
    { label: 'فاتورة مشتريات', to: '/purchases?action=new', icon: FileSpreadsheet, color: 'text-indigo-600 bg-indigo-50' },
    { label: 'كشكول النواقص', to: '/purchases?tab=shortages', icon: PackageMinus, color: 'text-amber-600 bg-amber-50' },
    { label: 'صرف قطع للورشة', to: '/warehouses?action=issue', icon: PackageMinus, color: 'text-rose-600 bg-rose-50' },
    { label: 'سند قبض', to: '/financials?action=receipt', icon: ArrowDownLeft, color: 'text-teal-600 bg-teal-50' },
    { label: 'سند صرف', to: '/financials?action=payment', icon: ArrowUpRight, color: 'text-orange-600 bg-orange-50' },
    { label: 'حسابات العملاء', to: '/customers', icon: Users, color: 'text-cyan-600 bg-cyan-50' },
    { label: 'حسابات الموردين', to: '/suppliers', icon: Building2, color: 'text-purple-600 bg-purple-50' },
    { label: 'إضافة عميل', to: '/customers?action=new', icon: UserPlus, color: 'text-sky-600 bg-sky-50' },
    { label: 'إضافة صنف', to: '/items?action=new', icon: PackagePlus, color: 'text-violet-600 bg-violet-50' },
    { label: 'المخزون', to: '/warehouses', icon: Warehouse, color: 'text-slate-600 bg-slate-100' },
    { label: 'سيارات الورشة', to: '/workshop/job-cards?filter=in_shop', icon: Car, color: 'text-red-600 bg-red-50' },
  ];
  const visibleShortcuts = shortcuts.filter((shortcut) => {
    if (shortcut.to.startsWith('/invoices')) return ['manage_sales', 'manage_purchases'].some(hasPermission);
    if (shortcut.to.startsWith('/pos')) return hasPermission('pos_access');
    if (shortcut.to.startsWith('/workshop')) return hasPermission('manage_workshop');
    if (shortcut.to.startsWith('/sales')) return hasPermission('manage_sales');
    if (shortcut.to.startsWith('/purchases')) return hasPermission('manage_purchases');
    if (shortcut.to.startsWith('/warehouses')) return hasPermission('manage_inventory');
    if (shortcut.to.startsWith('/financials')) return hasPermission('manage_cashbox');
    if (shortcut.to.startsWith('/customers')) return ['manage_sales', 'manage_workshop', 'manage_purchases'].some(hasPermission);
    if (shortcut.to.startsWith('/suppliers')) return ['manage_purchases', 'manage_expenses'].some(hasPermission);
    if (shortcut.to.startsWith('/items')) return hasPermission('manage_items');
    return true;
  });

  return (
    <>
      <aside className="w-56 flex-shrink-0 hidden xl:block bg-white border-l border-slate-200 h-[calc(100vh-6.5rem)] sticky top-28 overflow-y-auto p-3 select-none">
      <Link
        to="/"
        className={`mb-2 flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition-all ${
          location.pathname === '/'
            ? 'border-brand-200 bg-brand-50 font-bold text-brand-700 shadow-sm'
            : 'border-transparent font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900'
        }`}
      >
        <span className="rounded-lg bg-brand-100 p-1.5 text-brand-700">
          <Home className="h-4 w-4" />
        </span>
        <span>الصفحة الرئيسية</span>
      </Link>

      <button
        type="button"
        onClick={() => setIsSearchOpen(true)}
        className="mb-4 flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-right text-xs text-slate-500 transition hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700"
      >
        <Search className="h-4 w-4 shrink-0" />
        <span className="truncate">بحث عام سريع...</span>
      </button>

      <div className="flex items-center gap-2 px-3 py-2 mb-2 text-xs font-bold text-slate-400 uppercase tracking-wider">
        <Zap className="w-3.5 h-3.5 text-amber-500" />
        اختصارات العمليات السريعة
      </div>

      <div className="space-y-1">
        {visibleShortcuts.map((sc, i) => {
          const Icon = sc.icon;
          const isActive = location.pathname === sc.to;

          return (
            <Link
              key={i}
              to={sc.to}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all group ${
                isActive
                  ? 'bg-brand-50 text-brand-700 font-bold border border-brand-200 shadow-sm'
                  : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
              }`}
            >
              <div className={`p-1.5 rounded-lg ${sc.color} group-hover:scale-110 transition-transform`}>
                <Icon className="w-4 h-4" />
              </div>
              <span className="truncate">{sc.label}</span>
            </Link>
          );
        })}
      </div>

      {user?.role === 'admin' && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="px-3 pb-2 text-[11px] font-bold text-slate-400">ربط التنبيهات والتقارير</div>
          <Link
            to="/settings?tab=integrations&provider=whatsapp"
            className="flex items-center gap-2.5 rounded-xl border border-transparent px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-100 hover:bg-emerald-50 hover:text-emerald-800"
          >
            <span className="rounded-lg bg-emerald-50 p-1.5 text-emerald-600"><MessageCircle className="h-4 w-4" /></span>
            <span>ربط WhatsApp</span>
          </Link>
          <Link
            to="/settings?tab=integrations&provider=telegram"
            className="flex items-center gap-2.5 rounded-xl border border-transparent px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-sky-100 hover:bg-sky-50 hover:text-sky-800"
          >
            <span className="rounded-lg bg-sky-50 p-1.5 text-sky-600"><Send className="h-4 w-4" /></span>
            <span>ربط Telegram</span>
          </Link>
        </div>
      )}

      <div className="mt-6 p-3 bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-2xl shadow-sm text-center">
        <div className="text-xs font-bold mb-1 text-slate-200">{support.supportTitle}</div>
        <div className="text-[11px] text-slate-400 leading-relaxed mb-2">
          {support.supportDescription}
        </div>
        <div className="text-[10px] text-amber-400 font-mono font-bold">{support.supportPhoneLabel}: {support.supportPhone}</div>
      </div>
      </aside>
      <GlobalSearchModal isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
    </>
  );
};
