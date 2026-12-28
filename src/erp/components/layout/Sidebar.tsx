import { clsx } from 'clsx';
import {
  LayoutDashboard, Package, Warehouse, ShoppingCart, Truck,
  DollarSign, Users, MessageSquare, Settings, BarChart2, LogOut, X,
  ChevronDown, FileText, Receipt, CreditCard, FlaskConical,
  Tag, ArrowDownToLine, Boxes, Layers, Target, Globe,
  BookOpen, Building2, UserCog, PieChart, RotateCcw,
  TrendingUp, Scale, Waves, Clock, Landmark, TrendingDown,
  MapPin, Briefcase, Percent, CalendarCheck,
  Smartphone, ArrowLeftRight, Archive, CheckSquare,
  Trash2, ClipboardList, Bell, PiggyBank, Building,
  HeartPulse, Banknote,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useRoute, useLocation } from 'wouter';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { canAccessPath, roleLabel } from '../../lib/roleAccess';
import { t } from '../../i18n';

interface NavChild { labelKey: string; path: string; icon: React.ElementType; }
interface NavGroup {
  key: string;
  labelKey: string;
  icon: React.ElementType;
  path?: string;         // set for single-page items (no children)
  children?: NavChild[]; // set for expandable groups
}

const NAV: NavGroup[] = [
  { key: 'dashboard',   labelKey: 'nav.dashboard',   icon: LayoutDashboard, path: '/erp' },
  {
    key: 'products', labelKey: 'nav.products', icon: Package,
    children: [
      { labelKey: 'nav.websiteCatalog',  path: '/erp/website/catalog',   icon: Package },
      { labelKey: 'nav.productList',   path: '/erp/products',           icon: Package },
      { labelKey: 'nav.pricelist',     path: '/erp/products/prices',    icon: Tag },
      { labelKey: 'nav.dilution',      path: '/erp/products/dilution',  icon: FlaskConical },
    ],
  },
  {
    key: 'inventory', labelKey: 'nav.inventory', icon: Warehouse,
    children: [
      { labelKey: 'nav.inventoryList',       path: '/erp/inventory',                          icon: Warehouse },
      { labelKey: 'nav.warehouses',          path: '/erp/inventory/warehouses',               icon: Warehouse },
      { labelKey: 'nav.warehouseTransfers',  path: '/erp/inventory/warehouse-transfers',      icon: ArrowLeftRight },
      { labelKey: 'nav.stockAdjustments',   path: '/erp/inventory/stock-adjustments',         icon: Trash2 },
      { labelKey: 'nav.cycleCount',         path: '/erp/inventory/cycle-count',               icon: ClipboardList },
      { labelKey: 'nav.reorderAlerts',      path: '/erp/inventory/reorder-alerts',            icon: Bell },
    ],
  },
  { key: 'customers',  labelKey: 'nav.customers',  icon: Users,     path: '/erp/customers' },
  { key: 'suppliers',  labelKey: 'nav.suppliers',  icon: Building2, path: '/erp/suppliers' },
  {
    key: 'sales', labelKey: 'nav.sales', icon: ShoppingCart,
    children: [
      { labelKey: 'nav.quotations',    path: '/erp/sales/quotations',     icon: FileText },
      { labelKey: 'nav.discountPolicies', path: '/erp/sales/discount-policies', icon: Percent },
      { labelKey: 'nav.salesOrders',   path: '/erp/sales/orders',         icon: Layers },
      { labelKey: 'nav.salesInvoices', path: '/erp/sales/invoices',       icon: Receipt },
      { labelKey: 'nav.deliveryNotes', path: '/erp/sales/delivery-notes', icon: Boxes },
      { labelKey: 'nav.payments',      path: '/erp/sales/payments',       icon: CreditCard },
      { labelKey: 'nav.targets',          path: '/erp/sales/targets',           icon: Target },
      { labelKey: 'nav.returns',          path: '/erp/sales/returns',           icon: RotateCcw },
      { labelKey: 'nav.commissionRules',  path: '/erp/commission/rules',        icon: Percent },
      { labelKey: 'nav.commissionPeriods',path: '/erp/commission/periods',      icon: CalendarCheck },
    ],
  },
  {
    key: 'field_sales', labelKey: 'nav.fieldSales', icon: Briefcase,
    children: [
      { labelKey: 'nav.fieldSalesDashboard', path: '/erp/field-sales',              icon: LayoutDashboard },
      { labelKey: 'nav.salesReps',           path: '/erp/field-sales/reps',          icon: Users },
      { labelKey: 'nav.customerVisits',      path: '/erp/field-sales/visits',        icon: MapPin },
      { labelKey: 'nav.dailyClosing',        path: '/erp/field-sales/daily-closing', icon: CalendarCheck },
      { labelKey: 'nav.territories',         path: '/erp/field-sales/territories',   icon: MapPin },
      { labelKey: 'nav.commissionPolicies',   path: '/erp/field-sales/commissions',    icon: Percent },
      { labelKey: 'nav.myWorkspace',           path: '/erp/field-sales/my-workspace',  icon: Smartphone },
      { labelKey: 'nav.stockTransfers',        path: '/erp/field-sales/stock-transfers', icon: ArrowLeftRight },
      { labelKey: 'nav.myStock',               path: '/erp/field-sales/my-stock',      icon: Archive },
      { labelKey: 'nav.myInvoice',             path: '/erp/field-sales/my-invoice',    icon: Receipt },
    ],
  },
  {
    key: 'procurement', labelKey: 'nav.procurement', icon: Truck,
    children: [
      { labelKey: 'nav.shipments', path: '/erp/procurement/shipments', icon: Truck },
      { labelKey: 'nav.purchaseOrders',    path: '/erp/procurement/purchase-orders',   icon: FileText },
      { labelKey: 'nav.goodsReceipts',     path: '/erp/procurement/goods-receipts',    icon: ArrowDownToLine },
      { labelKey: 'nav.supplierInvoices',  path: '/erp/procurement/supplier-invoices', icon: Receipt },
      { labelKey: 'nav.landedCosts',       path: '/erp/procurement/landed-costs',      icon: Layers },
    ],
  },
  {
    key: 'finance', labelKey: 'nav.finance', icon: DollarSign,
    children: [
      { labelKey: 'nav.expenses',       path: '/erp/finance/expenses',         icon: Receipt },
      { labelKey: 'nav.creditNotes',    path: '/erp/finance/credit-notes',     icon: CreditCard },
      // nav.commissions: hidden until Sales Representatives module implements the commission engine
      { labelKey: 'nav.journals',       path: '/erp/finance/journals',         icon: BookOpen },
      { labelKey: 'nav.chartOfAccounts',path: '/erp/finance/chart-of-accounts',icon: PieChart },
    ],
  },
  {
    key: 'assets', labelKey: 'nav.assets', icon: Landmark,
    children: [
      { labelKey: 'nav.assetsDashboard',   path: '/erp/assets',               icon: LayoutDashboard },
      { labelKey: 'nav.assetsList',        path: '/erp/assets/list',           icon: Package },
      { labelKey: 'nav.assetsDepreciation',path: '/erp/assets/depreciation',   icon: TrendingDown },
      { labelKey: 'nav.assetsDisposals',   path: '/erp/assets/disposals',      icon: Archive },
    ],
  },
  {
    key: 'budgets', labelKey: 'nav.budgets', icon: PiggyBank,
    children: [
      { labelKey: 'nav.budgetDashboard', path: '/erp/budgets',               icon: LayoutDashboard },
      { labelKey: 'nav.budgetList',      path: '/erp/budgets/list',          icon: FileText },
      { labelKey: 'nav.budgetEditor',    path: '/erp/budgets/editor',        icon: PiggyBank },
      { labelKey: 'nav.costCenters',     path: '/erp/budgets/cost-centers',  icon: Building },
    ],
  },
  { key: 'approvals', labelKey: 'nav.approvals', icon: CheckSquare, path: '/erp/approvals' },
  {
    key: 'hr', labelKey: 'nav.hr', icon: HeartPulse,
    children: [
      { labelKey: 'nav.hrDashboard',  path: '/erp/hr',                 icon: LayoutDashboard },
      { labelKey: 'nav.hrEmployees',  path: '/erp/hr/employees',        icon: Users },
      { labelKey: 'nav.leaves',       path: '/erp/hr/leaves',           icon: CalendarCheck },
      { labelKey: 'nav.payroll',      path: '/erp/hr/payroll',          icon: Banknote },
    ],
  },
  {
    key: 'website', labelKey: 'nav.website', icon: Globe,
    children: [
      { labelKey: 'nav.websiteClients',  path: '/erp/website/clients',   icon: Users },
      { labelKey: 'nav.productRequests', path: '/erp/requests/products', icon: Boxes },
      { labelKey: 'nav.messages',        path: '/erp/requests/messages', icon: MessageSquare },
    ],
  },
  {
    key: 'reports', labelKey: 'nav.reports', icon: BarChart2,
    children: [
      { labelKey: 'nav.execDashboard',       path: '/erp/reports/executive',           icon: LayoutDashboard },
      { labelKey: 'nav.profitLoss',         path: '/erp/reports/profit-loss',        icon: TrendingUp },
      { labelKey: 'nav.balanceSheet',       path: '/erp/reports/balance-sheet',      icon: Scale },
      { labelKey: 'nav.cashFlow',           path: '/erp/reports/cash-flow',          icon: Waves },
      { labelKey: 'nav.trialBalance',       path: '/erp/reports/trial-balance',      icon: PieChart },
      { labelKey: 'nav.arAging',            path: '/erp/reports/ar-aging',           icon: Clock },
      { labelKey: 'nav.apAging',            path: '/erp/reports/ap-aging',           icon: Clock },
      { labelKey: 'nav.generalLedger',      path: '/erp/reports/general-ledger',     icon: BookOpen },
      { labelKey: 'nav.bankReconciliation', path: '/erp/reports/bank-reconciliation', icon: Landmark },
    ],
  },
  {
    key: 'settings', labelKey: 'nav.settings', icon: Settings,
    children: [
      { labelKey: 'nav.company',          path: '/erp/settings',                  icon: Building2 },
      { labelKey: 'nav.employees',        path: '/erp/employees',                 icon: Users },
      { labelKey: 'nav.permissions',      path: '/erp/settings/permissions',      icon: UserCog },
      { labelKey: 'nav.approvalLimits',   path: '/erp/settings/approval-limits',  icon: Globe },
    ],
  },
];

function SubItem({ item, onClose }: { item: NavChild; onClose: () => void }) {
  const { lang } = useLang();
  const [active] = useRoute(item.path);
  const Icon = item.icon;
  return (
    <Link href={item.path} onClick={onClose}>
      <a className={clsx(
        'flex items-center gap-2.5 ps-9 pe-3 py-2 rounded-md text-sm transition-colors',
        active
          ? 'text-white bg-erp-primary font-medium'
          : 'text-white/55 hover:text-white hover:bg-white/10'
      )}>
        <Icon size={15} />
        <span>{t(item.labelKey, lang)}</span>
      </a>
    </Link>
  );
}

function NavSection({ group, onClose }: { group: NavGroup; onClose: () => void }) {
  const { lang } = useLang();
  const [location] = useLocation();
  const Icon = group.icon;

  // Single-page item (no children)
  if (!group.children) {
    const path = group.path!;
    const active = path === '/erp' ? location === '/erp' : location.startsWith(path);
    return (
      <Link href={path} onClick={onClose}>
        <a className={clsx(
          'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
          active
            ? 'bg-erp-primary text-white'
            : 'text-white/60 hover:bg-white/10 hover:text-white'
        )}>
          <Icon size={18} />
          <span>{t(group.labelKey, lang)}</span>
        </a>
      </Link>
    );
  }

  // Expandable group: auto-open if any child is active
  const anyChildActive = group.children.some(c => location.startsWith(c.path));
  const [open, setOpen] = useState(anyChildActive);

  return (
    <div>
      <button
        onClick={() => setOpen(o => !o)}
        className={clsx(
          'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
          anyChildActive
            ? 'text-white'
            : 'text-white/60 hover:bg-white/10 hover:text-white'
        )}
      >
        <Icon size={18} />
        <span className="flex-1 text-start">{t(group.labelKey, lang)}</span>
        <ChevronDown size={14} className={clsx('transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="mt-0.5 space-y-0.5">
          {group.children.map(c => <SubItem key={c.path} item={c} onClose={onClose} />)}
        </div>
      )}
    </div>
  );
}

interface Props { open: boolean; onClose: () => void; }

export function Sidebar({ open, onClose }: Props) {
  const { lang, isAr } = useLang();
  const { employee, signOut, hasPermission } = useAuth();
  const roles = employee?.roles ?? [];
  const nav = NAV.flatMap(group => {
    if (group.children) {
      const children = group.children.filter(item => canAccessPath(item.path,roles,hasPermission));
      return children.length ? [{...group,children}] : [];
    }
    return group.path && canAccessPath(group.path,roles,hasPermission) ? [group] : [];
  });

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-20 bg-black/40 lg:hidden" onClick={onClose} />
      )}

      <aside className={clsx(
        'fixed inset-y-0 z-30 flex flex-col w-64 bg-erp-sidebar transition-transform duration-200',
        isAr ? 'right-0 border-l' : 'left-0 border-r',
        open ? 'translate-x-0' : isAr ? 'translate-x-full' : '-translate-x-full',
        'lg:translate-x-0 lg:static lg:z-auto lg:flex'
      )}>
        {/* Logo */}
        <div className="flex items-center justify-between h-16 px-4 border-b border-white/10 flex-shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold text-white">CARZIX</span>
            <span className="text-xs bg-erp-primary/40 text-white/80 px-1.5 py-0.5 rounded font-mono">ERP</span>
          </div>
          <button onClick={onClose} className="lg:hidden text-white/40 hover:text-white">
            <X size={20} />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          {nav.map(group => <NavSection key={group.key} group={group} onClose={onClose} />)}
        </nav>

        {/* User / Sign out */}
        {employee && (
          <div className="border-t border-white/10 px-3 py-3 flex-shrink-0">
            <div className="flex items-center gap-3 px-2 py-2">
              <div className="w-8 h-8 rounded-full bg-erp-primary flex items-center justify-center text-white text-sm font-semibold flex-shrink-0">
                {employee.full_name[0].toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-white truncate">
                  {isAr ? (employee.full_name_ar || employee.full_name) : employee.full_name}
                </p>
                <p className="text-xs text-white/50 truncate">{employee.roles.map(r => roleLabel(r,isAr)).join('، ') || '—'}</p>
              </div>
            </div>
            <button
              onClick={signOut}
              className="w-full flex items-center gap-2 px-3 py-2 mt-1 text-sm text-white/50 hover:text-red-300 hover:bg-red-900/30 rounded-lg transition-colors"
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
