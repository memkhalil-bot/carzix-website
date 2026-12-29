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
import { useMinuteRefresh } from '../lib/useMinuteRefresh';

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


function WebsiteActivitySection({ ar }: { ar: boolean }) {
  const [, navigate] = useLocation();
  const [counts, setCounts] = useState<{ messages: number; clients: number; requests: number } | null>(null);

  useMinuteRefresh(async () => {
    await Promise.all([
      supabase.from('contact_messages').select('id', { count: 'exact', head: true }),
      supabase.from('website_clients').select('id', { count: 'exact', head: true }),
      supabase.from('product_requests').select('id', { count: 'exact', head: true }).eq('status', 'new').eq('is_test',false),
    ]).then(([m, c, r]) => {
      if (m.error || c.error || r.error) return;
      setCounts({ messages: m.count ?? 0, clients: c.count ?? 0, requests: r.count ?? 0 });
    }).catch(() => {});
  });

  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          {ar ? 'نشاط الموقع' : 'Website Activity'}
        </h2>
        <a href="/admin" className="text-xs text-erp-primary hover:underline print-hide">
          {ar ? 'لوحة الموقع →' : 'Website Admin →'}
        </a>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard icon={MessageSquare} color="purple" title={ar ? 'رسائل الموقع' : 'Contact Messages'} value={counts ? String(counts.messages) : '—'} />
        <StatCard icon={Users} color="blue" title={ar ? 'عملاء الموقع' : 'Website Clients'} value={counts ? String(counts.clients) : '—'} />
        <button type="button" className="text-start w-full rounded-xl" onClick={() => navigate('/erp/requests/products')}>
          <StatCard icon={FileText} color={(counts?.requests ?? 0) > 0 ? 'orange' : 'green'} title={ar ? 'طلبات منتجات معلقة' : 'Pending Product Requests'} value={counts ? String(counts.requests) : '—'} />
        </button>
      </div>
    </section>
  );
}

type SalesPeriod = 1 | 7 | 30;
type InvoiceMetric = {id:string; issue_date:string; total_amount:number; amount_paid:number};
type ProductMetric = {quantity:number; product_variants: {id:string; sku:string; size:string; products: {id:string; name:string; name_ar:string|null; image_url:string|null}|null}|null};
const qatarDay = (d:Date) => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Qatar',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
function PeriodSales({ar, showSensitive, refresh}:{ar:boolean;showSensitive:boolean;refresh:number}) {
  const [,navigate]=useLocation();
  const [period,setPeriod]=useState<SalesPeriod>(1);
  const [result,setResult]=useState<{invoices:InvoiceMetric[];items:ProductMetric[];days:string[]}|null>(null);
  const [error,setError]=useState(false);
  const label=(a:string,e:string)=>ar?a:e;
  useEffect(()=>{setResult(null);},[period]);
  useEffect(()=>{
    let active=true;
    setError(false);
    const days=Array.from({length:period},(_,i)=>qatarDay(new Date(Date.now()-(period-1-i)*86400000)));
    const read=async()=>{
      const invoices:InvoiceMetric[]=[],items:ProductMetric[]=[];
      for(let offset=0;;offset+=500){
        const {data,error}=await supabase.from('sales_invoices').select('id,issue_date,total_amount,amount_paid').eq('status','confirmed').eq('currency','QAR').eq('is_test',false).gte('issue_date',days[0]).lte('issue_date',days[days.length-1]).order('id').range(offset,offset+499);
        if(error)throw error;
        invoices.push(...((data??[]) as InvoiceMetric[]));if(!data||data.length<500)break;
      }
      for(let offset=0;;offset+=500){
        const {data,error}=await supabase.from('sales_invoice_items').select('id,quantity,product_variants!sales_invoice_items_variant_id_fkey(id,sku,size,products!product_variants_product_id_fkey(id,name,name_ar,image_url)),sales_invoices!sales_invoice_items_invoice_id_fkey!inner(issue_date,status,currency,is_test)').eq('sales_invoices.status','confirmed').eq('sales_invoices.currency','QAR').eq('sales_invoices.is_test',false).gte('sales_invoices.issue_date',days[0]).lte('sales_invoices.issue_date',days[days.length-1]).order('id').range(offset,offset+499);
        if(error)throw error;
        items.push(...((data??[]) as unknown as ProductMetric[]));if(!data||data.length<500)break;
      }
      if(active)setResult({invoices,items,days});
    };
    void read().catch(e=>{console.error('Period sales query failed',e);if(active)setError(true);});return()=>{active=false;};
  },[period,refresh]);
  const gross=result?.invoices.reduce((sum,r)=>sum+Number(r.total_amount),0);
  const paid=result?.invoices.reduce((sum,r)=>sum+Number(r.amount_paid),0);
  const chart=result?.days.map(d=>({day:d,value:result.invoices.filter(i=>i.issue_date===d).reduce((sum,i)=>sum+Number(i.total_amount),0)}))??[];
  const max=Math.max(1,...chart.map(d=>d.value));
  const top=new Map<string,{id:string;name:string;size:string;image:string|null;qty:number}>();
  for(const item of result?.items??[]){
    const v=item.product_variants,p=v?.products;if(!v||!p)continue;
    const entry=top.get(v.id)??{id:v.id,name:ar?(p.name_ar||p.name):p.name,size:v.size,image:p.image_url,qty:0};entry.qty+=Number(item.quantity);top.set(v.id,entry);
  }
  const ranked=[...top.values()].sort((a,b)=>b.qty-a.qty).slice(0,5);
  const money=(n:number|undefined)=>!showSensitive?'•••••':n==null?'—':fmtQAR(n);
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">{label('المبيعات بالفترة','Sales by period')}</h2>
      <div className="flex rounded-lg border border-erp-border p-1 print-hide" aria-label={label('فترة المبيعات','Sales period')}>
      {([1,7,30] as const).map(p=><button key={p} type="button" aria-pressed={period===p} onClick={()=>setPeriod(p)} className={`px-3 py-1.5 text-sm rounded-md ${period===p?'bg-erp-primary text-white':'text-erp-text'}`}>{p===1?label('اليوم','Today'):p===7?label('آخر 7 أيام','Last 7 days'):label('آخر 30 يومًا','Last 30 days')}</button>)}</div>
    </div>
    <p className="text-xs text-erp-muted">{label('الفواتير المؤكدة بالريال القطري، قبل المرتجعات. المبالغ المحصلة تخص هذه الفواتير.','Confirmed QAR invoices before returns. Paid amounts relate to these invoices.')}</p>
    {error?<p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{label('تعذر تحميل مؤشرات المبيعات. يرجى التحديث.','Unable to load sales metrics. Please refresh.')}</p>:<div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
      {[[label('إجمالي المبيعات','Gross sales'),money(gross),TrendingUp],[label('المبالغ المحصلة','Amount paid'),money(paid),DollarSign],[label('الفواتير المؤكدة','Confirmed invoices'),result?String(result.invoices.length):'—',FileText]].map(([title,value,Icon])=><button key={String(title)} type="button" onClick={()=>navigate('/erp/sales/invoices')} className="text-start rounded-xl"><StatCard title={String(title)} value={String(value)} icon={Icon as typeof TrendingUp} color="green"/></button>)}
    </div>}
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <div className="rounded-xl border border-erp-border bg-white dark:bg-gray-900 p-4">
        <h3 className="font-semibold mb-3">{label('اتجاه المبيعات','Sales trend')}</h3>
        {!result?<p className="text-sm text-erp-muted">{error?'—':label('جاري التحميل…','Loading…')}</p>:!showSensitive?<p className="text-sm text-erp-muted">{label('الأرقام مخفية','Figures hidden')}</p>:<><div className="flex gap-1 items-end h-40 border-b border-erp-border" dir="ltr">{chart.map(d=><div key={d.day} className="flex-1 h-full flex flex-col justify-end min-w-0" title={`${d.day}: ${fmtQAR(d.value)}`}><div className="bg-erp-primary rounded-t-sm" style={{height:`${d.value/max*100}%`}}/></div>)}</div><div dir="ltr" className="flex justify-between text-xs text-erp-muted mt-2"><span>{chart[0]?.day}</span><span>{chart[chart.length-1]?.day}</span></div></>}
      </div>
      <div className="rounded-xl border border-erp-border bg-white dark:bg-gray-900 p-4">
        <h3 className="font-semibold mb-3">{label('أكثر المنتجات مبيعًا (بالوحدات)','Top products by units sold')}</h3>
        {!result?<p className="text-sm text-erp-muted">{error?'—':label('جاري التحميل…','Loading…')}</p>:ranked.length===0?<p className="text-sm text-erp-muted">{label('لا توجد مبيعات في الفترة','No sales in this period')}</p>:<ul className="space-y-2">{ranked.map((p,i)=><li key={p.id}><button type="button" onClick={()=>navigate('/erp/products')} className="flex items-center gap-3 w-full text-start rounded-lg p-2 bg-gray-50 dark:bg-gray-800"><span className="text-xs text-erp-muted">{i+1}</span>{p.image?<img className="w-12 h-12 rounded-md object-contain bg-white" src={p.image} alt={p.name}/>:<Package size={28}/>}<span className="flex-1 min-w-0 text-sm font-medium truncate">{p.name} · {p.size}</span><strong className="text-sm">{showSensitive?p.qty:'•••'}</strong></button></li>)}</ul>}
      </div>
    </div>
  </section>;
}

export function ErpDashboard() {
  const { lang } = useLang();
  const { hasPermission, employee } = useAuth();
  const isManagement = employee?.roles.some(r => r === 'owner' || r === 'admin') ?? false;
  const [, navigate] = useLocation();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [salesRefresh,setSalesRefresh]=useState(0);
  const [lastRefresh,setLastRefresh]=useState<Date|null>(null);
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
    setSalesRefresh(n=>n+1);
    setMsg('');
    try {
      const { data: d, error } = await supabase.rpc('erp_dashboard_overview');
      if (error) throw error;
      if (d) {
        let overview = d as Overview;
        if (hasPermission('inventory', 'view')) {
          const { data: rateRow } = await supabase.rpc('erp_document_settings');
          const rate = Number(rateRow?.usd_to_qar_rate);
          if (Number.isFinite(rate) && rate > 0 && overview.inventory_value_usd != null) overview = { ...overview, inventory_value_qar: Number(overview.inventory_value_usd) * rate };
        }
        if (hasPermission('customers', 'view')) {
          const { count, error: customerError } = await supabase.from('customers').select('id', { count: 'exact', head: true });
          if (!customerError && count != null) overview = { ...overview, total_customers: count };
        }
        if (isManagement) {
          const [{ data: field, error: fieldError }, {data: incentives, error: incentiveError}] = await Promise.all([supabase.rpc('erp_field_sales_summary'),supabase.rpc('erp_incentive_progress',{p_own_only:false,p_employee_id:null})]);
          // Never show legacy placeholder values as verified field totals.
          overview = { ...overview, field_sales_today: undefined, field_pending_commission: undefined };
          if (!fieldError && field) {
            overview = { ...overview, field_sales_today: Number(field.today_sales), field_pending_commission: !incentiveError && incentives?.legacy_verified_commission_month!=null ? Number(incentives.legacy_verified_commission_month) : undefined,
              field_collections_today: Number(field.today_collections), field_pending_collections: Number(field.pending_collections),
              field_custody_value_qar: field.custody_value_qar == null ? undefined : Number(field.custody_value_qar),
              inventory_value_qar: field.inventory_value_qar == null ? undefined : Number(field.inventory_value_qar) };
          }
        }
        setData(overview);setLastRefresh(new Date());
      }
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  const refresh = useMinuteRefresh(load);

  const fmt = (n: number, dec = 0) =>
    new Intl.NumberFormat('en', { maximumFractionDigits: dec }).format(n ?? 0);

  const showFinance = hasPermission('finance', 'view') || hasPermission('reports', 'view');
  const showFieldSales = isManagement && hasPermission('field_sales', 'view');
  const margin = data?.gross_margin_pct;
  const valueOf = (n: number | undefined, format: (n: number) => string = fmt) => loading || n == null ? '—' : format(Number(n));

  return (
    <Shell title={lang === 'ar' ? 'لوحة العمليات' : 'Operations Dashboard'}>
      <div className="erp-dashboard-print space-y-6">
        <style>{`@media print { body:has(.erp-dashboard-print) { background: white !important; color:#111827 !important; } .erp-shell:has(.erp-dashboard-print) { display: block !important; height: auto !important; overflow: visible !important; } .erp-shell:has(.erp-dashboard-print) aside, .erp-shell:has(.erp-dashboard-print) header { display: none !important; } .erp-shell:has(.erp-dashboard-print) main, .erp-shell:has(.erp-dashboard-print) > div { display:block !important; overflow:visible !important; height:auto !important; } .erp-dashboard-print .print-hide { display:none !important; } .erp-dashboard-print section { break-inside: avoid; } }`}</style>
        <h1 className="hidden print:block text-xl font-semibold">{lang === 'ar' ? 'لوحة العمليات' : 'Operations Dashboard'} — CARZIX</h1>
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
          <span className="text-xs text-erp-muted">{lang==='ar'?'تحديث تلقائي كل دقيقة':'Auto-refresh every minute'}{lastRefresh ? ' · '+lastRefresh.toLocaleTimeString(lang==='ar'?'ar-QA':'en-QA',{timeZone:'Asia/Qatar',hour:'2-digit',minute:'2-digit',second:'2-digit'}) : ''}</span>
          <button onClick={refresh}
            className="inline-flex items-center gap-1.5 text-xs text-erp-primary hover:underline disabled:opacity-50"
            disabled={loading}>
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            {lang === 'ar' ? 'تحديث' : 'Refresh'}
          </button>
        </div>

        {hasPermission('sales','view') && <PeriodSales ar={lang==='ar'} showSensitive={showSensitive} refresh={salesRefresh}/>}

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

        {/* Website Activity — only for management */}
        {isManagement && <WebsiteActivitySection ar={lang === 'ar'} />}

        {/* Field Sales Summary — only for field_sales permission holders */}
        {showFieldSales && (
          <section>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-3">
              {lang === 'ar' ? 'متابعة تشغيل المناديب' : 'Representative operations'}
            </h2>
            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 gap-4">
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
              <button type="button" onClick={() => navigate('/erp/field-sales/commissions')} className="text-start w-full rounded-xl"><StatCard
                icon={Briefcase}
                color="blue"
                title={lang === 'ar' ? 'عمولات التحصيل المؤكدة هذا الشهر' : 'Verified collection commission this month'}
                value={mask(valueOf(data?.field_pending_commission, fmtQAR))}
              /></button>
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
