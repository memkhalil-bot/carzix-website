import { useEffect, useState } from 'react';
import { TrendingUp, TrendingDown, Package, Users, ShoppingCart, DollarSign, AlertCircle, RefreshCw } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StatCard } from '../../components/ui/StatCard';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { supabase } from '../../lib/supabase';
import { fmtQAR, fmtDate } from '../../lib/format';

interface DashboardData {
  revenue_mtd: number;
  revenue_ytd: number;
  cogs_ytd: number;
  gross_profit_ytd: number;
  gross_margin_pct: number;
  outstanding_receivables: number;
  outstanding_payables: number;
  inventory_value_usd: number;
  inventory_value_qar: number;
  total_customers: number;
  active_customers_30d: number;
  pending_invoices: number;
  overdue_invoices: number;
  top_products: Array<{ name_en: string; total_sold: number; revenue_qar: number }>;
  low_stock_items: Array<{ name_en: string; size_ml: number; quantity_available: number }>;
  expenses_mtd: number;
  expenses_ytd: number;
}

const EMPTY: DashboardData = {
  revenue_mtd: 0, revenue_ytd: 0, cogs_ytd: 0, gross_profit_ytd: 0, gross_margin_pct: 0,
  outstanding_receivables: 0, outstanding_payables: 0,
  inventory_value_usd: 0, inventory_value_qar: 0,
  total_customers: 0, active_customers_30d: 0,
  pending_invoices: 0, overdue_invoices: 0,
  top_products: [], low_stock_items: [],
  expenses_mtd: 0, expenses_ytd: 0,
};

export function ExecutiveDashboard() {
  const { lang } = useLang();
  const [data, setData] = useState<DashboardData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());

  const load = async () => {
    setLoading(true);
    setMsg('');
    try {
      const { data: overview, error } = await supabase.rpc('erp_dashboard_overview');
      if (error) throw error;

      const [
        { data: invData },
        { data: custData },
        { data: invStatus },
        { data: topProds },
        { data: lowStock },
        { data: expData },
      ] = await Promise.all([
        supabase.from('inventory').select('quantity_on_hand, avg_cost_usd').eq('is_active', true),
        supabase.from('customers').select('id, last_purchase_date'),
        supabase.from('sales_invoices').select('status, total_qar, amount_due_qar, due_date').eq('status', 'confirmed'),
        (async () => { try { return await supabase.rpc('erp_top_products', { p_limit: 5 }); } catch { return { data: null }; } })(),
        supabase.from('inventory').select('product_variants(size_ml, products(name_en)), quantity_available').lt('quantity_available', 10).limit(5),
        supabase.from('expenses').select('amount_qar, expense_date'),
      ]);

      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      const yearStart = new Date(now.getFullYear(), 0, 1).toISOString();

      const confirmedInvoices = invStatus || [];
      const overdueInvoices = confirmedInvoices.filter(i => i.due_date && new Date(i.due_date) < now && i.amount_due_qar > 0);

      const expenses = expData || [];
      const expMtd = expenses.filter(e => e.expense_date >= monthStart).reduce((s: number, e: any) => s + e.amount_qar, 0);
      const expYtd = expenses.filter(e => e.expense_date >= yearStart).reduce((s: number, e: any) => s + e.amount_qar, 0);

      const inv = invData || [];
      const invValueUSD = inv.reduce((s: number, i: any) => s + i.quantity_on_hand * i.avg_cost_usd, 0);

      const customers = custData || [];
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const activeCust = customers.filter((c: any) => c.last_purchase_date && c.last_purchase_date >= thirtyDaysAgo).length;

      setData({
        revenue_mtd: overview?.revenue_mtd || 0,
        revenue_ytd: overview?.revenue_ytd || 0,
        cogs_ytd: overview?.cogs_ytd || 0,
        gross_profit_ytd: overview?.gross_profit_ytd || 0,
        gross_margin_pct: overview?.gross_margin_pct || 0,
        outstanding_receivables: overview?.outstanding_receivables || 0,
        outstanding_payables: overview?.outstanding_payables || 0,
        inventory_value_usd: invValueUSD,
        inventory_value_qar: invValueUSD * 3.64,
        total_customers: customers.length,
        active_customers_30d: activeCust,
        pending_invoices: confirmedInvoices.filter((i: any) => i.amount_due_qar > 0).length,
        overdue_invoices: overdueInvoices.length,
        top_products: topProds || [],
        low_stock_items: (lowStock || []).map((i: any) => ({ name_en: i.product_variants?.products?.name_en || '—', size_ml: i.product_variants?.size_ml || 0, quantity_available: i.quantity_available })),
        expenses_mtd: expMtd,
        expenses_ytd: expYtd,
      });
      setLastRefresh(new Date());
    } catch (e: any) { setMsg(e.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  if (loading) return <Shell title={t('reports.dashboard', lang)}><div className="flex items-center justify-center h-64 text-gray-500 text-sm">{t('common.loading', lang)}</div></Shell>;

  const margin = data.gross_margin_pct;

  return (
    <Shell title={lang === 'ar' ? 'لوحة القيادة التنفيذية' : 'Executive Dashboard'}>
      <div className="space-y-6">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}

        <div className="flex items-center justify-between">
          <p className="text-xs text-gray-500">{lang === 'ar' ? 'آخر تحديث:' : 'Last updated:'} {fmtDate(lastRefresh.toISOString())}</p>
          <button onClick={load} className="inline-flex items-center gap-1.5 text-xs text-blue-600 hover:underline"><RefreshCw size={12} />{lang === 'ar' ? 'تحديث' : 'Refresh'}</button>
        </div>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">{lang === 'ar' ? 'الإيرادات والربح' : 'Revenue & Profit'}</h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard icon={TrendingUp} color="green" label={lang === 'ar' ? 'إيرادات الشهر' : 'Revenue MTD'} value={fmtQAR(data.revenue_mtd)} />
            <StatCard icon={TrendingUp} color="blue" label={lang === 'ar' ? 'إيرادات السنة' : 'Revenue YTD'} value={fmtQAR(data.revenue_ytd)} />
            <StatCard icon={TrendingDown} color="orange" label={lang === 'ar' ? 'تكلفة البضاعة' : 'COGS YTD'} value={fmtQAR(data.cogs_ytd)} />
            <StatCard icon={DollarSign} color={margin >= 40 ? 'green' : margin >= 20 ? 'blue' : 'red'} label={lang === 'ar' ? 'هامش الربح الإجمالي' : 'Gross Margin'} value={`${margin.toFixed(1)}%`} subtitle={fmtQAR(data.gross_profit_ytd)} />
          </div>
        </section>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">{lang === 'ar' ? 'الذمم والمديونيات' : 'Receivables & Payables'}</h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard icon={TrendingUp} color="blue" label={lang === 'ar' ? 'ذمم مدينة' : 'Outstanding Receivables'} value={fmtQAR(data.outstanding_receivables)} />
            <StatCard icon={TrendingDown} color="red" label={lang === 'ar' ? 'ذمم دائنة' : 'Outstanding Payables'} value={fmtQAR(data.outstanding_payables)} />
            <StatCard icon={AlertCircle} color={data.overdue_invoices > 0 ? 'red' : 'green'} label={lang === 'ar' ? 'فواتير متأخرة' : 'Overdue Invoices'} value={String(data.overdue_invoices)} subtitle={lang === 'ar' ? `${data.pending_invoices} معلقة` : `${data.pending_invoices} pending`} />
            <StatCard icon={DollarSign} color="orange" label={lang === 'ar' ? 'مصاريف السنة' : 'Expenses YTD'} value={fmtQAR(data.expenses_ytd)} subtitle={lang === 'ar' ? `الشهر: ${fmtQAR(data.expenses_mtd)}` : `MTD: ${fmtQAR(data.expenses_mtd)}`} />
          </div>
        </section>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">{lang === 'ar' ? 'المخزون والعملاء' : 'Inventory & Customers'}</h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard icon={Package} color="blue" label={lang === 'ar' ? 'قيمة المخزون (دولار)' : 'Inventory (USD)'} value={`$ ${data.inventory_value_usd.toLocaleString('en', { maximumFractionDigits: 0 })}`} />
            <StatCard icon={Package} color="blue" label={lang === 'ar' ? 'قيمة المخزون (ريال)' : 'Inventory (QAR)'} value={fmtQAR(data.inventory_value_qar)} />
            <StatCard icon={Users} color="green" label={lang === 'ar' ? 'إجمالي العملاء' : 'Total Customers'} value={String(data.total_customers)} subtitle={lang === 'ar' ? `${data.active_customers_30d} نشط (30 يوم)` : `${data.active_customers_30d} active (30d)`} />
          </div>
        </section>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {data.low_stock_items.length > 0 && (
            <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
                <AlertCircle size={14} className="text-orange-500" />
                {lang === 'ar' ? 'مخزون منخفض' : 'Low Stock Alert'}
              </h3>
              <div className="space-y-2">
                {data.low_stock_items.map((item, i) => (
                  <div key={i} className="flex justify-between text-sm">
                    <span className="text-gray-700 dark:text-gray-300">{item.name_en} {item.size_ml}mL</span>
                    <span className={`font-semibold tabular-nums ${item.quantity_available <= 0 ? 'text-red-600' : 'text-orange-600'}`}>{item.quantity_available}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {data.top_products.length > 0 && (
            <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 p-4">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
                <TrendingUp size={14} className="text-green-500" />
                {lang === 'ar' ? 'أفضل المنتجات' : 'Top Products'}
              </h3>
              <div className="space-y-2">
                {data.top_products.map((p, i) => (
                  <div key={i} className="flex justify-between text-sm">
                    <span className="text-gray-700 dark:text-gray-300">{p.name_en}</span>
                    <div className="text-right">
                      <span className="text-gray-900 dark:text-white font-medium">{fmtQAR(p.revenue_qar)}</span>
                      <span className="text-gray-400 text-xs ml-2">×{p.total_sold}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </Shell>
  );
}
