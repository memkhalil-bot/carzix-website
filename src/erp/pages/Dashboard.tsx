import { useEffect, useState } from 'react';
import {
  Package, AlertTriangle, FileText, DollarSign, TrendingDown,
  MessageSquare, TrendingUp, AlertCircle, RefreshCw,
  Briefcase, MapPin, Users, Clock, Eye, EyeOff, Printer,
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
  inventory_value_qar?: number;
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
  total_customers?: number;
  expenses_mtd?: number;
  field_active_reps?: number;
  field_visits_today?: number;
  field_sales_today?: number;
  field_new_customers_today?: number;
  field_pending_closings?: number;
  field_pending_commission?: number;
  field_collections_today?: number;
  field_pending_collections?: number;
  field_custody_value_qar?: number;
}

export function ErpDashboard() {
  const { lang } = useLang();
  const { hasPermission, employee } = useAuth();
  const isManagement = employee?.roles.some(r => r === 'owner' || r === 'admin') ?? false;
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
      if (d) {
        let overview = d as Overview;
        if (hasPermission('settings', 'view') && hasPermission('inventory', 'view')) {
          const { data: rateRow } = await supabase.from('company_settings').select('usd_to_qar_rate').single();
          const rate = Number(rateRow?.usd_to_qar_rate);
          if (Number.isFinite(rate) && rate > 0 && overview.inventory_value_usd != null) overview = { ...overview, inventory_value_qar: Number(overview.inventory_value_usd) * rate };
        }
        if (hasPermission('customers', 'view')) {
          const { count, error: customerError } = await supabase.from('customers').select('id', { count: 'exact', head: true });
          if (!customerError && count != null) overview = { ...overview, total_customers: count };
        }
        if (isManagement) {
          const { data: field, error: fieldError } = await supabase.rpc('erp_field_sales_summary');
          // Never show legacy placeholder values as verified field totals.
          overview = { ...overview, field_sales_today: undefined, field_pending_commission: undefined };
          if (!fieldError && field) {
            overview = { ...overview, field_sales_today: Number(field.today_sales), field_pending_commission: Number(field.month_commission),
              field_collections_today: Number(field.today_collections), field_pending_collections: Number(field.pending_collections),
              field_custody_value_qar: field.custody_value_qar == null ? undefined : Number(field.custody_value_qar),
              inventory_value_qar: field.inventory_value_qar == null ? undefined : Number(field.inventory_value_qar) };
          }
        }
        setData(overview);
      }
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
  const showFieldSales = isManagement && hasPermission('field_sales', 'view');
  const margin = data?.gross_margin_pct;
  const valueOf = (n: number | undefined, format: (n: number) => string = fmt) => loading || n == null ? '—' : format(Number(n));

  const operational = [
    { label: lang === 'ar' ? 'الأصناف' : 'SKUs', value: data?.total_skus, color: '#0F4C75' },
    { label: t('dashboard.lowStock', lang), value: data?.low_stock_count, color: '#D97706' },
    { label: t('dashboard.pendingRequests', lang), value: data?.pending_requests, color: '#7C3AED' },
    { label: t('dashboard.draftInvoices', lang), value: data?.draft_invoices, color: '#129B82' },
    { label: lang === 'ar' ? 'العملاء' : 'Customers', value: data?.total_customers, color: '#0284C7' },
  ];
  const maxCount = Math.max(1, ...operational.map(x => x.value ?? 0));
  return (
    <Shell title={t('dashboard.title', lang)}>
      <div className="erp-dashboard-print space-y-6">
        <style>{`@media print { body:has(.erp-dashboard-print) { background: white !important; color:#111827 !important; } .erp-shell:has(.erp-dashboard-print) { display: block !important; height: auto !important; overflow: visible !important; } .erp-shell:has(.erp-dashboard-print) aside, .erp-shell:has(.erp-dashboard-print) header { display: none !important; } .erp-shell:has(.erp-dashboard-print) main, .erp-shell:has(.erp-dashboard-print) > div { display:block !important; overflow:visible !important; height:auto !important; } .erp-dashboard-print .print-hide { display:none !important; } .erp-dashboard-print section { break-inside: avoid; } }`}</style>
        <h1 className="hidden print:block text-xl font-semibold">{t('dashboard.title', lang)} — CARZIX</h1>
        {msg && (
          <div className="p-3 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 rounded-lg text-sm">
            {msg}
          </div>
        )}

        <div className="print-hide flex items-center justify-end gap-3">
          <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 text-xs text-erp-primary"><Printer size={15} />{lang === 'ar' ? 'طباعة / PDF' : 'Print / PDF'}</button>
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
            <button type="button" className="text-start w-full rounded-xl focus-visible:outline-2 focus-visible:outline-erp-primary" onClick={() => navigate('/erp/inventory')} title={lang === 'ar' ? 'عرض المخزون' : 'View inventory'}>
              <StatCard title={t('dashboard.inventoryValue', lang)} value={mask(valueOf(data?.inventory_value_qar, fmtQAR))} subtitle={data?.field_custody_value_qar != null ? (lang === 'ar' ? 'المستودع + عهد المناديب' : 'Warehouse + rep custody') : (lang === 'ar' ? 'قيمة المستودع وفق سعر الصرف' : 'Warehouse at configured exchange rate')} icon={Package} color="blue" />
            </button>
            <button type="button" className="text-start w-full rounded-xl focus-visible:outline-2 focus-visible:outline-erp-primary" onClick={() => navigate('/erp/inventory')} title={lang === 'ar' ? 'عرض المخزون المنخفض' : 'View low stock'}>
              <StatCard title={t('dashboard.lowStock', lang)} value={valueOf(data?.low_stock_count)} subtitle={data?.total_skus == null || loading ? '' : (lang === 'ar' ? `من ${fmt(data.total_skus)} صنف` : `of ${fmt(data.total_skus)} SKUs`)} icon={AlertTriangle} color={(data?.low_stock_count ?? 0) > 0 ? 'orange' : 'green'} />
            </button>
            <button type="button" className="text-start w-full rounded-xl focus-visible:outline-2 focus-visible:outline-erp-primary" onClick={() => navigate('/erp/requests/products')} title={lang === 'ar' ? 'عرض الطلبات' : 'View requests'}>
              <StatCard title={t('dashboard.pendingRequests', lang)} value={valueOf(data?.pending_requests)} icon={MessageSquare} color="purple" />
            </button>
            <button type="button" className="text-start w-full rounded-xl focus-visible:outline-2 focus-visible:outline-erp-primary" onClick={() => navigate('/erp/sales/invoices')} title={lang === 'ar' ? 'عرض الفواتير' : 'View invoices'}>
              <StatCard title={t('dashboard.draftInvoices', lang)} value={valueOf(data?.draft_invoices)} icon={FileText} color="blue" />
            </button>
            {hasPermission('customers', 'view') && (
              <button type="button" className="text-start w-full rounded-xl focus-visible:outline-2 focus-visible:outline-erp-primary" onClick={() => navigate('/erp/customers')} title={lang === 'ar' ? 'عرض العملاء' : 'View customers'}>
                <StatCard icon={Users} color="green" title={lang === 'ar' ? 'إجمالي العملاء' : 'Total Customers'} value={valueOf(data?.total_customers)} />
              </button>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-erp-border bg-white dark:bg-gray-900 p-5 space-y-3">
          <h2 className="font-semibold text-sm">{lang === 'ar' ? 'مؤشرات التشغيل' : 'Operational indicators'}</h2>
          {operational.map((item) => <div key={item.label} className="grid grid-cols-[minmax(7rem,1fr)_2fr_3rem] gap-3 items-center text-sm">
            <span>{item.label}</span>
            <div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              {!loading && item.value != null && <div className="h-full rounded-full" style={{ width: Math.max(0, item.value / maxCount * 100) + '%', backgroundColor: item.color }} />}
            </div>
            <span className="text-end tabular-nums">{valueOf(item.value)}</span>
          </div>)}
        </section>

        {/* Financial KPIs — only for finance/reports/owner/admin */}
        {showFinance && (
          <>
            <section>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-3">
                {lang === 'ar' ? 'الإيرادات والربح' : 'Revenue & Profit'}
              </h2>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <button type="button" className="text-start w-full rounded-xl focus-visible:outline-2 focus-visible:outline-erp-primary" onClick={() => navigate('/erp/reports/profit-loss')} title={lang === 'ar' ? 'عرض التقارير' : 'View report'}>
                  <StatCard icon={TrendingUp} color="green" title={t('dashboard.revenueMTD', lang)} value={mask(valueOf(data?.revenue_mtd, fmtQAR))} />
                </button>
                <button type="button" className="text-start w-full rounded-xl focus-visible:outline-2 focus-visible:outline-erp-primary" onClick={() => navigate('/erp/reports/profit-loss')} title={lang === 'ar' ? 'عرض التقارير' : 'View report'}>
                  <StatCard icon={TrendingUp} color="blue" title={t('dashboard.revenueYTD', lang)} value={mask(valueOf(data?.revenue_ytd, fmtQAR))} />
                </button>
                <button type="button" className="text-start w-full rounded-xl focus-visible:outline-2 focus-visible:outline-erp-primary" onClick={() => navigate('/erp/reports/profit-loss')} title={lang === 'ar' ? 'عرض التقارير' : 'View report'}>
                  <StatCard icon={TrendingDown} color="orange" title={lang === 'ar' ? 'تكلفة البضاعة' : 'COGS YTD'} value={mask(valueOf(data?.cogs_ytd, fmtQAR))} />
                </button>
                <button type="button" className="text-start w-full rounded-xl focus-visible:outline-2 focus-visible:outline-erp-primary" onClick={() => navigate('/erp/reports/profit-loss')} title={lang === 'ar' ? 'عرض التقارير' : 'View report'}>
                  <StatCard icon={DollarSign} color={margin == null ? 'gray' : margin >= 40 ? 'green' : margin >= 20 ? 'blue' : 'red'} title={t('dashboard.grossMargin', lang)} value={showSensitive ? valueOf(margin, n => `${n.toFixed(1)}%`) : '•••'} subtitle={mask(valueOf(data?.gross_profit_ytd, fmtQAR))} />
                </button>
              </div>
            </section>

            <section>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-3">
                {lang === 'ar' ? 'الذمم المالية' : 'Receivables & Payables'}
              </h2>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <button type="button" className="text-start w-full rounded-xl focus-visible:outline-2 focus-visible:outline-erp-primary" onClick={() => navigate('/erp/sales/invoices')} title={lang === 'ar' ? 'عرض الفواتير' : 'View invoices'}>
                  <StatCard icon={TrendingUp} color="blue" title={t('dashboard.receivables', lang)} value={mask(valueOf(data?.outstanding_receivables, fmtQAR))} />
                </button>
                <button type="button" className="text-start w-full rounded-xl focus-visible:outline-2 focus-visible:outline-erp-primary" onClick={() => navigate('/erp/procurement/supplier-invoices')} title={lang === 'ar' ? 'عرض الفواتير' : 'View invoices'}>
                  <StatCard icon={TrendingDown} color="red" title={t('dashboard.payables', lang)} value={mask(valueOf(data?.outstanding_payables, fmtQAR))} />
                </button>
                <button type="button" className="text-start w-full rounded-xl focus-visible:outline-2 focus-visible:outline-erp-primary" onClick={() => navigate('/erp/sales/invoices')} title={lang === 'ar' ? 'عرض الفواتير المتأخرة' : 'View overdue invoices'}>
                  <StatCard icon={AlertCircle} color={(data?.overdue_invoices ?? 0) > 0 ? 'red' : 'green'} title={t('dashboard.overdueInvoices', lang)} value={valueOf(data?.overdue_invoices)} subtitle={data?.unpaid_invoices == null || loading ? '' : (lang === 'ar' ? `${fmt(data.unpaid_invoices)} غير مدفوعة` : `${fmt(data.unpaid_invoices)} unpaid`)} />
                </button>
                <button type="button" className="text-start w-full rounded-xl focus-visible:outline-2 focus-visible:outline-erp-primary" onClick={() => navigate('/erp/finance/expenses')} title={lang === 'ar' ? 'عرض المصروفات' : 'View expenses'}>
                  <StatCard icon={TrendingDown} color="gray" title={t('dashboard.expensesYTD', lang)} value={mask(valueOf(data?.expenses_ytd, fmtQAR))} subtitle={new Date().getFullYear().toString()} />
                </button>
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
                value={valueOf(data?.field_active_reps)}
              />
              <StatCard
                icon={MapPin}
                color="purple"
                title={lang === 'ar' ? 'الزيارات اليوم' : 'Visits Today'}
                value={valueOf(data?.field_visits_today)}
              />
              <StatCard
                icon={TrendingUp}
                color="green"
                title={lang === 'ar' ? 'مبيعات اليوم' : 'Sales Today'}
                value={mask(valueOf(data?.field_sales_today, fmtQAR))}
              />
              <StatCard
                icon={Users}
                color="blue"
                title={lang === 'ar' ? 'عملاء جدد' : 'New Customers'}
                value={valueOf(data?.field_new_customers_today)}
              />
              <StatCard
                icon={Clock}
                color={(data?.field_pending_closings ?? 0) > 0 ? 'orange' : 'green'}
                title={lang === 'ar' ? 'إغلاق معلق' : 'Pending Closings'}
                value={valueOf(data?.field_pending_closings)}
              />
              <StatCard
                icon={Briefcase}
                color="blue"
                title={lang === 'ar' ? 'عمولات الشهر المحسوبة' : 'Calculated monthly commission'}
                value={mask(valueOf(data?.field_pending_commission, fmtQAR))}
              />
              <button type="button" onClick={() => navigate('/erp/field-sales/commissions')} className="text-start w-full rounded-xl"><StatCard icon={DollarSign} color="green" title={lang === 'ar' ? 'تحصيل مؤكد اليوم' : 'Verified collections today'} value={mask(valueOf(data?.field_collections_today, fmtQAR))} /></button>
              <button type="button" onClick={() => navigate('/erp/field-sales/commissions')} className="text-start w-full rounded-xl"><StatCard icon={Clock} color="orange" title={lang === 'ar' ? 'تحصيلات بانتظار التحقق' : 'Collections pending verification'} value={mask(valueOf(data?.field_pending_collections, fmtQAR))} /></button>
              <button type="button" onClick={() => navigate('/erp/field-sales/stock-transfers')} className="text-start w-full rounded-xl"><StatCard icon={Package} color="blue" title={lang === 'ar' ? 'قيمة عهد المناديب' : 'Rep custody value'} value={mask(valueOf(data?.field_custody_value_qar, fmtQAR))} /></button>
            </div>
          </section>
        )}

      </div>
    </Shell>
  );
}
