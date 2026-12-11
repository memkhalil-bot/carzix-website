import { clsx } from 'clsx';
import {
  LayoutDashboard, Package, Warehouse, ShoppingCart, Truck,
  DollarSign, Users, MessageSquare, Settings, BarChart2, LogOut, X,
} from 'lucide-react';
import { Link, useRoute } from 'wouter';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { t } from '../../i18n';

const NAV = [
  { key: 'dashboard',   path: '/erp',              icon: LayoutDashboard },
  { key: 'products',    path: '/erp/products',      icon: Package },
  { key: 'inventory',   path: '/erp/inventory',     icon: Warehouse },
  { key: 'sales',       path: '/erp/sales',         icon: ShoppingCart },
  { key: 'procurement', path: '/erp/procurement',   icon: Truck },
  { key: 'finance',     path: '/erp/finance',       icon: DollarSign },
  { key: 'customers',   path: '/erp/customers',     icon: Users },
  { key: 'requests',    path: '/erp/requests',      icon: MessageSquare },
  { key: 'reports',     path: '/erp/reports',       icon: BarChart2 },
  { key: 'employees',   path: '/erp/employees',     icon: Users },
  { key: 'settings',    path: '/erp/settings',      icon: Settings },
];

interface Props {
  open: boolean;
  onClose: () => void;
}

function NavItem({ navKey, path, icon: Icon, onClose }: {
  navKey: string; path: string; icon: typeof LayoutDashboard; onClose: () => void;
}) {
  const { lang } = useLang();
  const [active] = useRoute(path === '/erp' ? '/erp' : `${path}*`);

  return (
    <Link href={path} onClick={onClose}>
      <a className={clsx(
        'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
        active
          ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
          : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-100'
      )}>
        <Icon size={18} />
        <span>{t(`nav.${navKey}`, lang)}</span>
      </a>
    </Link>
  );
}

export function Sidebar({ open, onClose }: Props) {
  const { lang, isAr } = useLang();
  const { employee, signOut } = useAuth();

  return (
    <>
      {/* Mobile overlay */}
      {open && (
        <div
          className="fixed inset-0 z-20 bg-black/40 lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar panel */}
      <aside className={clsx(
        'fixed inset-y-0 z-30 flex flex-col w-64 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700/50 transition-transform duration-200',
        isAr ? 'right-0 border-l' : 'left-0 border-r',
        open ? 'translate-x-0' : isAr ? 'translate-x-full' : '-translate-x-full',
        'lg:translate-x-0 lg:static lg:z-auto lg:flex'
      )}>
        {/* Logo */}
        <div className="flex items-center justify-between h-16 px-4 border-b border-gray-100 dark:border-gray-700/50">
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold text-blue-600 dark:text-blue-400">CARZIX</span>
            <span className="text-xs bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 px-1.5 py-0.5 rounded font-mono">ERP</span>
          </div>
          <button
            onClick={onClose}
            className="lg:hidden text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
          >
            <X size={20} />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV.map(item => (
            <NavItem key={item.key} navKey={item.key} path={item.path} icon={item.icon} onClose={onClose} />
          ))}
        </nav>

        {/* User / Sign out */}
        {employee && (
          <div className="border-t border-gray-100 dark:border-gray-700/50 px-3 py-3">
            <div className="flex items-center gap-3 px-2 py-2">
              <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center text-blue-700 dark:text-blue-300 text-sm font-semibold flex-shrink-0">
                {employee.full_name[0].toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                  {isAr ? (employee.full_name_ar || employee.full_name) : employee.full_name}
                </p>
                <p className="text-xs text-gray-400 truncate">{employee.roles[0] ?? '—'}</p>
              </div>
            </div>
            <button
              onClick={signOut}
              className="w-full flex items-center gap-2 px-3 py-2 mt-1 text-sm text-gray-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
            >
              <LogOut size={16} />
              {t('auth.signOut', lang)}
            </button>
          </div>
        )}
      </aside>
    </>
  );
}
