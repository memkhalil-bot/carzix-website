import { useEffect, useState } from 'react';
import { Package, AlertTriangle, FileText, DollarSign, TrendingDown, MessageSquare } from 'lucide-react';
import { Shell } from '../components/layout/Shell';
import { StatCard } from '../components/ui/StatCard';
import { supabase } from '../lib/supabase';
import { useLang } from '../contexts/LangContext';
import { t } from '../i18n';

interface Overview {
  inventory_value_usd: number;
  low_stock_count: number;
  total_skus: number;
  pending_requests: number;
  draft_invoices: number;
  unpaid_invoices: number;
  expenses_ytd: number;
}

export function ErpDashboard() {
  const { lang } = useLang();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.rpc('erp_dashboard_overview').then(({ data: d }) => {
      if (d) setData(d as Overview);
      setLoading(false);
    });
  }, []);

  const fmt = (n: number, decimals = 0) =>
    new Intl.NumberFormat('en', { maximumFractionDigits: decimals }).format(n);

  return (
    <Shell title={t('dashboard.title', lang)}>
      <div className="space-y-6">
        {/* Stat cards */}
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          <StatCard
            title={t('dashboard.inventoryValue', lang)}
            value={loading ? '—' : `$${fmt(data?.inventory_value_usd ?? 0, 0)}`}
            subtitle={lang === 'ar' ? 'بالدولار الأمريكي' : 'USD cost basis'}
            icon={Package}
            color="blue"
          />
          <StatCard
            title={t('dashboard.lowStock', lang)}
            value={loading ? '—' : fmt(data?.low_stock_count ?? 0)}
            subtitle={lang === 'ar' ? `من ${fmt(data?.total_skus ?? 0)} صنف` : `of ${fmt(data?.total_skus ?? 0)} SKUs`}
            icon={AlertTriangle}
            color={data?.low_stock_count ? 'orange' : 'green'}
          />
          <StatCard
            title={t('dashboard.pendingRequests', lang)}
            value={loading ? '—' : fmt(data?.pending_requests ?? 0)}
            icon={MessageSquare}
            color="purple"
          />
          <StatCard
            title={t('dashboard.unpaidInvoices', lang)}
            value={loading ? '—' : `${fmt(data?.unpaid_invoices ?? 0)} QAR`}
            icon={DollarSign}
            color={data?.unpaid_invoices ? 'red' : 'green'}
          />
          <StatCard
            title={t('dashboard.expensesYTD', lang)}
            value={loading ? '—' : `${fmt(data?.expenses_ytd ?? 0)} QAR`}
            subtitle={new Date().getFullYear().toString()}
            icon={TrendingDown}
            color="gray"
          />
          <StatCard
            title={t('dashboard.draftInvoices', lang)}
            value={loading ? '—' : fmt(data?.draft_invoices ?? 0)}
            icon={FileText}
            color="blue"
          />
        </div>

        {/* Placeholder for charts — built in Phase 3 */}
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-6">
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">
              {lang === 'ar' ? 'المبيعات الشهرية' : 'Monthly Sales'}
            </h3>
            <div className="h-40 flex items-center justify-center text-sm text-gray-400">
              {lang === 'ar' ? 'الرسم البياني قريباً' : 'Chart coming in Phase 3'}
            </div>
          </div>
          <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-6">
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">
              {lang === 'ar' ? 'المصاريف حسب الفئة' : 'Expenses by Category'}
            </h3>
            <div className="h-40 flex items-center justify-center text-sm text-gray-400">
              {lang === 'ar' ? 'الرسم البياني قريباً' : 'Chart coming in Phase 3'}
            </div>
          </div>
        </div>
      </div>
    </Shell>
  );
}
