import { useEffect, useState } from 'react';
import {
  Package, AlertTriangle, FileText, DollarSign, TrendingDown,
  MessageSquare, TrendingUp, AlertCircle, RefreshCw,
  Briefcase, MapPin, Users, Clock, Eye, EyeOff,
} from 'lucide-react';
import { useLocation } from 'wouter';
import { Shell } from '../components/layout/Shell';
import { StatCard } from '../components/ui/StatCard';
import { supabase } from '../lib/supabase';
import { useLang } from '../contexts/LangContext';
import { useAuth } from '../contexts/AuthContext';
import { t } from '../i18n';
import { fmtQAR } from '../lib/format';

interface Overview {
  inventory_value_usd: number;
  low_stock_count: number;
  total_skus: number;
  pending_requests: number;
  draft_invoices: number;
  unpaid_invoices: number;
  expenses_ytd: number;
  // Executive metrics — returned by erp_dashboard_overview if schema supports them
  revenue_mtd?: number;
  revenue_ytd?: number;
  cogs_ytd?: number;
  gross_profit_ytd?: number;
  gross_margin_pct?: number;
  outstanding_receivables?: number;
  outstanding_payables?: number;
  overdue_invoices?: number;
  // Field sales metrics — from migration 031
  field_active_reps?: number;
  field_visits_today?: number;
  field_sales_today?: number;
  field_new_customers_today?: number;
  field_pending_closings?: number;
  field_pending_commission?: number;
}

export function ErpDashboard() {
  const { lang } = useLang();
  const { hasPermission } = useAuth();
  const [, navigate] = useLocation();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [showSensitive, setShowSensitive] = useState(() => {
    try { return localStorage.getItem('erp-dashboard-sensitive') !== 'hidden'; } catch { return true; }
  });

  const toggleSensitive = () => {
    setShowSensitive(v => {
      const next = !v;
      try { localStorage.setItem('erp-dashboard-sensitive', next ? 'visible' : 'hidden'); } catch { /* noop */ }
      return next;
    });
  };

  const mask = (val: string) => showSensitive ? val : '•••••';

  const load = async () => {
    setLoading(true);
    setMsg('');
    try {
      const { data: d, error } = await supabase.rpc('erp_dashboard_overview');
      if (error) throw error;
      if (d) setData(d as Overview);
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const fmt = (n: number, dec = 0) =>
    new Intl.NumberFormat('en', { maximumFractionDigits: dec }).format(n ?? 0);

  const showFinance = hasPermission('finance', 'view') || hasPermission('reports', 'view');
  const showFieldSales = hasPermission('field_sales', 'view');
  const margin = data?.gross_margin_pct ?? 0;

  return (
    <Shell title={t('dashboard.title', lang)}>
      <div className="space-y-6">
        {msg && (
          <div className="p-3 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 rounded-lg text-sm">
            {msg}
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          <button onClick={toggleSensitive}
            className="inline-flex items-center gap-1.5 text-xs text-erp-muted hover:text-erp-text transition-colors"
            title={showSensitive ? (lang === 'ar' ? 'إخفاء الأرقام الحساسة' : 'Hide sensitive figures') : (lang === 'ar' ? 'إظهار الأرقام الحساسة' : 'Show sensitive figures')}>
            {showSensitive ? <Eye size={13} /> : <EyeOff size={13} />}
            <span>{showSensitive ? (lang === 'ar' ? 'إخفاء' : 'Hide') : (lang === 'ar' ? 'إظهار' : 'Show')}</span>
          </button>
          <button onClick={load}
            className="inline-flex items-center gap-1.5 text-xs text-erp-primary hover:underline disabled:opacity-50"
            disabled={loading}>
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            {lang === 'ar' ? 'تحديث' : 'Refresh'}
          </button>
        </div>

        {/* Operations overview — visible to all roles */}
        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-3">
            {lang === 'ar' ? 'نظرة عامة' : 'Operations Overview'}
          </h2>
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            <div className="cursor-pointer" onClick={() => navigate('/erp/inventory/stock')} title={lang === 'ar' ? 'عرض المخزون' : 'View inventory'}>
              <StatCard title={t('dashboard.inventoryValue', lang)} value={loading ? '—' : mask(`$${fmt(data?.inventory_value_usd ?? 0, 0)}`)} subtitle={lang === 'ar' ? 'بالدولار الأمريكي' : 'USD cost basis'} icon={Package} color="blue" />
            </div>
            <div className="cursor-pointer" onClick={() => navigate('/erp/inventory/stock')} title={lang === 'ar' ? 'عرض المخزون المنخفض' : 'View low stock'}>
              <StatCard title={t('dashboard.lowStock', lang)} value={loading ? '—' : fmt(data?.low_stock_count ?? 0)} subtitle={loading ? '' : (lang === 'ar' ? `من ${fmt(data?.total_skus ?? 0)} صنف` : `of ${fmt(data?.total_skus ?? 0)} SKUs`)} icon={AlertTriangle} color={(data?.low_stock_count ?? 0) > 0 ? 'orange' : 'green'} />
            </div>
            <div className="cursor-pointer" onClick={() => navigate('/erp/website/requests')} title={lang === 'ar' ? 'عرض الطلبات' : 'View requests'}>
              <StatCard title={t('dashboard.pendingRequests', lang)} value={loading ? '—' : fmt(data?.pending_requests ?? 0)} icon={MessageSquare} color="purple" />
            </div>
            <div className="cursor-pointer" onClick={() => navigate('/erp/sales/invoices')} title={lang === 'ar' ? 'عرض الفواتير' : 'View invoices'}>
              <StatCard title={t('dashboard.draftInvoices', lang)} value={loading ? '—' : fmt(data?.draft_invoices ?? 0)} icon={FileText} color="blue" />
            </div>
          </div>
        </section>

        {/* Financial KPIs — only for finance/reports/owner/admin */}
        {showFinance && (
          <>
            <section>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-3">
                {lang === 'ar' ? 'الإيرادات والربح' : 'Revenue & Profit'}
              </h2>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="cursor-pointer" onClick={() => navigate('/erp/reports/income-statement')} title={lang === 'ar' ? 'عرض التقارير' : 'View report'}>
                  <StatCard icon={TrendingUp} color="green" title={t('dashboard.revenueMTD', lang)} value={loading ? '—' : mask(fmtQAR(data?.revenue_mtd ?? 0))} />
                </div>
                <div className="cursor-pointer" onClick={() => navigate('/erp/reports/income-statement')} title={lang === 'ar' ? 'عرض التقارير' : 'View report'}>
                  <StatCard icon={TrendingUp} color="blue" title={t('dashboard.revenueYTD', lang)} value={loading ? '—' : mask(fmtQAR(data?.revenue_ytd ?? 0))} />
                </div>
                <div className="cursor-pointer" onClick={() => navigate('/erp/reports/income-statement')} title={lang === 'ar' ? 'عرض التقارير' : 'View report'}>
                  <StatCard icon={TrendingDown} color="orange" title={lang === 'ar' ? 'تكلفة البضاعة' : 'COGS YTD'} value={loading ? '—' : mask(fmtQAR(data?.cogs_ytd ?? 0))} />
                </div>
                <div className="cursor-pointer" onClick={() => navigate('/erp/reports/income-statement')} title={lang === 'ar' ? 'عرض التقارير' : 'View report'}>
                  <StatCard icon={DollarSign} color={margin >= 40 ? 'green' : margin >= 20 ? 'blue' : 'red'} title={t('dashboard.grossMargin', lang)} value={loading ? '—' : (showSensitive ? `${margin.toFixed(1)}%` : '•••')} subtitle={loading ? '' : mask(fmtQAR(data?.gross_profit_ytd ?? 0))} />
                </div>
              </div>
            </section>

            <section>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-3">
                {lang === 'ar' ? 'الذمم المالية' : 'Receivables & Payables'}
              </h2>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="cursor-pointer" onClick={() => navigate('/erp/sales/invoices')} title={lang === 'ar' ? 'عرض الفواتير' : 'View invoices'}>
                  <StatCard icon={TrendingUp} color="blue" title={t('dashboard.receivables', lang)} value={loading ? '—' : mask(fmtQAR(data?.outstanding_receivables ?? 0))} />
                </div>
                <div className="cursor-pointer" onClick={() => navigate('/erp/purchases/invoices')} title={lang === 'ar' ? 'عرض الفواتير' : 'View invoices'}>
                  <StatCard icon={TrendingDown} color="red" title={t('dashboard.payables', lang)} value={loading ? '—' : mask(fmtQAR(data?.outstanding_payables ?? 0))} />
                </div>
                <div className="cursor-pointer" onClick={() => navigate('/erp/sales/invoices')} title={lang === 'ar' ? 'عرض الفواتير المتأخرة' : 'View overdue invoices'}>
                  <StatCard icon={AlertCircle} color={(data?.overdue_invoices ?? 0) > 0 ? 'red' : 'green'} title={t('dashboard.overdueInvoices', lang)} value={loading ? '—' : fmt(data?.overdue_invoices ?? 0)} subtitle={loading ? '' : (lang === 'ar' ? `${fmt(data?.unpaid_invoices ?? 0)} غير مدفوعة` : `${fmt(data?.unpaid_invoices ?? 0)} unpaid`)} />
                </div>
                <div className="cursor-pointer" onClick={() => navigate('/erp/finance/expenses')} title={lang === 'ar' ? 'عرض المصروفات' : 'View expenses'}>
                  <StatCard icon={TrendingDown} color="gray" title={t('dashboard.expensesYTD', lang)} value={loading ? '—' : mask(fmtQAR(data?.expenses_ytd ?? 0))} subtitle={new Date().getFullYear().toString()} />
                </div>
              </div>
            </section>
          </>
        )}

        {/* Field Sales Summary — only for field_sales permission holders */}
        {showFieldSales && (
          <section>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-3">
              {lang === 'ar' ? 'المبيعات الميدانية — اليوم' : 'Field Sales — Today'}
            </h2>
            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
              <StatCard
                icon={Users}
                color="blue"
                title={lang === 'ar' ? 'مندوبون نشطون' : 'Active Reps'}
                value={loading ? '—' : fmt(data?.field_active_reps ?? 0)}
              />
              <StatCard
                icon={MapPin}
                color="purple"
                title={lang === 'ar' ? 'الزيارات اليوم' : 'Visits Today'}
                value={loading ? '—' : fmt(data?.field_visits_today ?? 0)}
              />
              <StatCard
                icon={TrendingUp}
                color="green"
                title={lang === 'ar' ? 'مبيعات اليوم' : 'Sales Today'}
                value={loading ? '—' : fmtQAR(data?.field_sales_today ?? 0)}
              />
              <StatCard
                icon={Users}
                color="blue"
                title={lang === 'ar' ? 'عملاء جدد' : 'New Customers'}
                value={loading ? '—' : fmt(data?.field_new_customers_today ?? 0)}
              />
              <StatCard
                icon={Clock}
                color={(data?.field_pending_closings ?? 0) > 0 ? 'orange' : 'green'}
                title={lang === 'ar' ? 'إغلاق معلق' : 'Pending Closings'}
                value={loading ? '—' : fmt(data?.field_pending_closings ?? 0)}
              />
              <StatCard
                icon={Briefcase}
                color="blue"
                title={lang === 'ar' ? 'عمولات معلقة' : 'Pending Commission'}
                value={loading ? '—' : fmtQAR(data?.field_pending_commission ?? 0)}
              />
            </div>
          </section>
        )}

        {/* Chart placeholders — built in P3 */}
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-erp-border dark:border-gray-700 bg-white dark:bg-gray-900 p-6">
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">
              {lang === 'ar' ? 'المبيعات الشهرية' : 'Monthly Sales'}
            </h3>
            <div className="h-40 flex items-center justify-center text-sm text-gray-400">
              {lang === 'ar' ? 'الرسم البياني قريباً — المرحلة 3' : 'Chart coming in Phase 3'}
            </div>
          </div>
          <div className="rounded-xl border border-erp-border dark:border-gray-700 bg-white dark:bg-gray-900 p-6">
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">
              {lang === 'ar' ? 'المصاريف حسب الفئة' : 'Expenses by Category'}
            </h3>
            <div className="h-40 flex items-center justify-center text-sm text-gray-400">
              {lang === 'ar' ? 'الرسم البياني قريباً — المرحلة 3' : 'Chart coming in Phase 3'}
            </div>
          </div>
        </div>
      </div>
    </Shell>
  );
}
