import { useMinuteRefresh } from '../../lib/useMinuteRefresh';
import { useState } from 'react';
import { TrendingUp, TrendingDown, Package, Users, DollarSign, AlertCircle, RefreshCw, Printer } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StatCard } from '../../components/ui/StatCard';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { supabase } from '../../lib/supabase';
import { fetchCurrentUsdRate } from '../../api/settings';
import { fetchProfitLoss, fetchARAgeing, fetchAPAgeing } from '../../api/financials';
import { fmtQAR } from '../../lib/format';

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
  top_products: Array<{ name: string; total_sold: number; revenue_qar: number }>;
  low_stock_items: Array<{ name: string; size: string; qty_available: number }>;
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
  const [lastRefresh, setLastRefresh] = useState<Date|null>(null);

  const load = async () => {
    setMsg('');
    try {
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qatar', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
      const today = ['year','month','day'].map(type => parts.find(p=>p.type===type)?.value).join('-');
      const monthStart = today.slice(0,7) + '-01';
      const yearStart = today.slice(0,4) + '-01-01';
      const [operating, rate, month, year, ar, ap, lowStock] = await Promise.all([
        supabase.rpc('erp_executive_operating_metrics'),
        fetchCurrentUsdRate(),
        fetchProfitLoss(monthStart, today),
        fetchProfitLoss(yearStart, today),
        fetchARAgeing(today),
        fetchAPAgeing(today),
        supabase.from('inventory').select('product_variants(size, products(name)), quantity_on_hand, quantity_reserved, minimum_stock').lt('quantity_on_hand',10).limit(5),
      ]);
      if (operating.error || lowStock.error || !operating.data) throw operating.error ?? lowStock.error ?? new Error('Executive data unavailable');
      const op = operating.data;
      const revenue = (lines: typeof month) => lines.filter(r=>r.section==='revenue').reduce((sum,r)=>sum+Number(r.amount),0);
      const expenses = (lines: typeof month) => lines.filter(r=>r.section==='expense' && r.account_code!=='5000').reduce((sum,r)=>sum+Number(r.amount),0);
      const revenueYtd = revenue(year);
      const cogs = year.filter(r=>r.section==='expense' && r.account_code==='5000').reduce((sum,r)=>sum+Number(r.amount),0);
      const gross = revenueYtd-cogs;
      setData({
        revenue_mtd: revenue(month), revenue_ytd: revenueYtd, cogs_ytd: cogs, gross_profit_ytd: gross,
        gross_margin_pct: revenueYtd === 0 ? 0 : gross/revenueYtd*100,
        outstanding_receivables: ar.reduce((sum,r)=>sum+Number(r.total_due),0),
        outstanding_payables: ap.reduce((sum,r)=>sum+Number(r.total_due),0),
        inventory_value_usd: Number(op.inventory_value_usd),
        inventory_value_qar: Number(op.inventory_value_usd)*rate,
        total_customers: Number(op.total_customers), active_customers_30d: Number(op.active_customers_30d),
        pending_invoices: Number(op.pending_invoices), overdue_invoices: Number(op.overdue_invoices),
        top_products: op.top_products ?? [],
        low_stock_items: (lowStock.data || []).map((i: any) => ({
          name: i.product_variants?.products?.name || '—',
          size: i.product_variants?.size || '',
          qty_available: Math.max(0, Number(i.quantity_on_hand)-Number(i.quantity_reserved)),
        })),
        expenses_mtd: expenses(month), expenses_ytd: expenses(year),
      });
      setLastRefresh(new Date());
    } catch (e: any) { setMsg(e.message); }
    finally { setLoading(false); }
  };

  const refresh = useMinuteRefresh(load);

  if (loading) return <Shell title={t('reports.dashboard', lang)}><div className="flex items-center justify-center h-64 text-gray-500 text-sm">{t('common.loading', lang)}</div></Shell>;

  if (msg && !lastRefresh) return <Shell title={lang === 'ar' ? 'لوحة القيادة التنفيذية' : 'Executive Dashboard'}><div className="p-6 text-red-600" role="alert">{lang==='ar'?'تعذر تحميل المؤشرات المالية.':'Unable to load financial indicators.'} <button className="underline" onClick={refresh}>{lang==='ar'?'إعادة المحاولة':'Retry'}</button></div></Shell>;
  const margin = data.gross_margin_pct;

  return (
    <Shell title={lang === 'ar' ? 'لوحة القيادة التنفيذية' : 'Executive Dashboard'}>
      <div className="space-y-6 executive-print">
        <style>{`@media print { body:has(.executive-print){background:white!important;color:#111827!important} .erp-shell:has(.executive-print),.erp-shell:has(.executive-print) main,.erp-shell:has(.executive-print)>div{display:block!important;overflow:visible!important;height:auto!important} .erp-shell:has(.executive-print) aside,.erp-shell:has(.executive-print) header,.executive-print .print-hide{display:none!important} .executive-print section{break-inside:avoid} }`}</style>
        <h1 className="hidden print:block text-xl font-semibold">{lang==='ar'?'CARZIX — اللوحة التنفيذية':'CARZIX — Executive Dashboard'}</h1>
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}

        <div className="flex items-center justify-between">
          <p className="text-xs text-gray-500">{lang === 'ar' ? 'آخر تحديث:' : 'Last updated:'} {lastRefresh?.toLocaleTimeString(lang==='ar'?'ar-QA':'en-QA',{timeZone:'Asia/Qatar',hour:'2-digit',minute:'2-digit',second:'2-digit'}) ?? '—'} · {lang==='ar'?'تحديث تلقائي كل دقيقة':'Auto-refresh every minute'}</p>
          <div className="flex gap-4 print-hide"><button onClick={()=>window.print()} className="inline-flex items-center gap-1.5 text-xs text-erp-primary hover:underline"><Printer size={14}/>{lang==='ar'?'طباعة / PDF':'Print / PDF'}</button><button onClick={refresh} className="inline-flex items-center gap-1.5 text-xs text-erp-primary hover:underline"><RefreshCw size={12} />{lang === 'ar' ? 'تحديث' : 'Refresh'}</button></div>
        </div>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">{lang === 'ar' ? 'الإيرادات والربح' : 'Revenue & Profit'}</h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard icon={TrendingUp} color="green" title={lang === 'ar' ? 'إيرادات الشهر' : 'Revenue MTD'} value={fmtQAR(data.revenue_mtd)} />
            <StatCard icon={TrendingUp} color="blue" title={lang === 'ar' ? 'إيرادات السنة' : 'Revenue YTD'} value={fmtQAR(data.revenue_ytd)} />
            <StatCard icon={TrendingDown} color="orange" title={lang === 'ar' ? 'تكلفة البضاعة' : 'COGS YTD'} value={fmtQAR(data.cogs_ytd)} />
            <StatCard icon={DollarSign} color={margin >= 40 ? 'green' : margin >= 20 ? 'blue' : 'red'} title={lang === 'ar' ? 'هامش الربح الإجمالي' : 'Gross Margin'} value={data.revenue_ytd === 0 ? '—' : `${margin.toFixed(1)}%`} subtitle={fmtQAR(data.gross_profit_ytd)} />
          </div>
        </section>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">{lang === 'ar' ? 'الذمم والمديونيات' : 'Receivables & Payables'}</h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard icon={TrendingUp} color="blue" title={lang === 'ar' ? 'ذمم مدينة' : 'Outstanding Receivables'} value={fmtQAR(data.outstanding_receivables)} />
            <StatCard icon={TrendingDown} color="red" title={lang === 'ar' ? 'ذمم دائنة' : 'Outstanding Payables'} value={fmtQAR(data.outstanding_payables)} />
            <StatCard icon={AlertCircle} color={data.overdue_invoices > 0 ? 'red' : 'green'} title={lang === 'ar' ? 'فواتير متأخرة' : 'Overdue Invoices'} value={String(data.overdue_invoices)} subtitle={lang === 'ar' ? `${data.pending_invoices} معلقة` : `${data.pending_invoices} pending`} />
            <StatCard icon={DollarSign} color="orange" title={lang === 'ar' ? 'مصاريف السنة' : 'Expenses YTD'} value={fmtQAR(data.expenses_ytd)} subtitle={lang === 'ar' ? `الشهر: ${fmtQAR(data.expenses_mtd)}` : `MTD: ${fmtQAR(data.expenses_mtd)}`} />
          </div>
        </section>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">{lang === 'ar' ? 'المخزون والعملاء' : 'Inventory & Customers'}</h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">

            <StatCard icon={Package} color="blue" title={lang === 'ar' ? 'قيمة المخزون (ريال)' : 'Inventory (QAR)'} value={fmtQAR(data.inventory_value_qar)} />
            <StatCard icon={Users} color="green" title={lang === 'ar' ? 'إجمالي العملاء' : 'Total Customers'} value={String(data.total_customers)} subtitle={lang === 'ar' ? `${data.active_customers_30d} نشط (30 يوم)` : `${data.active_customers_30d} active (30d)`} />
          </div>
        </section>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {data.low_stock_items.length > 0 && (
            <div className="bg-white dark:bg-gray-900 rounded-xl border border-erp-border dark:border-gray-700 p-4">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
                <AlertCircle size={14} className="text-orange-500" />
                {lang === 'ar' ? 'مخزون منخفض' : 'Low Stock Alert'}
              </h3>
              <div className="space-y-2">
                {data.low_stock_items.map((item, i) => (
                  <div key={i} className="flex justify-between text-sm">
                    <span className="text-gray-700 dark:text-gray-300">{item.name} {item.size}</span>
                    <span className={`font-semibold tabular-nums ${item.qty_available <= 0 ? 'text-red-600' : 'text-orange-600'}`}>{item.qty_available}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {data.top_products.length > 0 && (
            <div className="bg-white dark:bg-gray-900 rounded-xl border border-erp-border dark:border-gray-700 p-4">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
                <TrendingUp size={14} className="text-green-500" />
                {lang === 'ar' ? 'أفضل المنتجات (90 يومًا)' : 'Top Products (90 days)'}
              </h3>
              <div className="space-y-2">
                {data.top_products.map((p, i) => (
                  <div key={i} className="flex justify-between text-sm">
                    <span className="text-gray-700 dark:text-gray-300">{p.name}</span>
                    <div className="text-end">
                      <span className="text-gray-900 dark:text-white font-medium">{fmtQAR(p.revenue_qar)}</span>
                      <span className="text-gray-400 text-xs ms-2">×{p.total_sold}</span>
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
