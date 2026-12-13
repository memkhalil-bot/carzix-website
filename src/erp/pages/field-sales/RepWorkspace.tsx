import { useEffect, useState, useRef, useCallback } from 'react';
import { useLocation } from 'wouter';
import {
  Play, Square, MapPin, Clock, TrendingUp, Package, FileText,
  Users, Calendar, DollarSign, Target, Receipt, ArrowRightLeft,
  ChevronRight, AlertCircle, Loader2,
  ShoppingCart, Gift, BarChart2, Clipboard, RefreshCw,
  CalculatorIcon,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../contexts/LangContext';
import { fmtQAR } from '../../lib/format';
import { useAuth } from '../../contexts/AuthContext';

interface WorkSession {
  id: string;
  session_number: string;
  start_time: string;
  start_lat: number | null;
  start_lng: number | null;
  status: 'active' | 'closed' | 'abandoned';
}

interface DayStats {
  visits: number;
  invoices: number;
  sales: number;
  commission: number;
  new_customers: number;
  collections: number;
}

interface StockItem {
  variant_id: string;
  quantity_held: number;
  product_name: string;
  sku: string;
}

interface Target {
  id: string;
  target_amount: number;
  period_start: string;
  period_end: string;
}

type GPSState = 'idle' | 'requesting' | 'granted' | 'denied';

function elapsed(startTime: string): string {
  const ms = Date.now() - new Date(startTime).getTime();
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return `${h}h ${m}m`;
}

export function RepWorkspace() {
  const { lang } = useLang();
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const ar = lang === 'ar';

  const [session, setSession] = useState<WorkSession | null>(null);
  const [stats, setStats] = useState<DayStats>({ visits: 0, invoices: 0, sales: 0, commission: 0, new_customers: 0, collections: 0 });
  const [stock, setStock] = useState<StockItem[]>([]);
  const [target, setTarget] = useState<Target | null>(null);
  const [_employeeId, setEmployeeId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [msg, setMsg] = useState('');
  const [, setTick] = useState(0);
  const [gpsState, setGpsState] = useState<GPSState>('idle');
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Live clock tick for elapsed time display
  useEffect(() => {
    if (session?.status === 'active') {
      intervalRef.current = setInterval(() => setTick(t => t + 1), 60_000);
    }
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [session?.id, session?.status]);

  const captureGPS = useCallback((): Promise<{ lat: number; lng: number } | null> => {
    return new Promise(resolve => {
      if (!navigator.geolocation) { resolve(null); return; }
      setGpsState('requesting');
      navigator.geolocation.getCurrentPosition(
        pos => { setGpsState('granted'); resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }); },
        _err => { setGpsState('denied'); resolve(null); },
        { timeout: 10_000, enableHighAccuracy: true }
      );
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setMsg('');
    try {
      // Get the calling employee's ID
      const { data: empRow } = await supabase
        .from('employees')
        .select('id')
        .eq('auth_user_id', user?.id ?? '')
        .single();
      if (!empRow) return;
      setEmployeeId(empRow.id);

      const today = new Date().toISOString().slice(0, 10);

      const [sessRes, visitRes, invRes, commRes, stockRes, targetRes] = await Promise.all([
        // Active session today
        supabase
          .from('rep_work_sessions')
          .select('id,session_number,start_time,start_lat,start_lng,status')
          .eq('employee_id', empRow.id)
          .eq('status', 'active')
          .gte('start_time', today)
          .maybeSingle(),
        // Today's visits
        supabase
          .from('customer_visits')
          .select('id', { count: 'exact', head: true })
          .eq('employee_id', empRow.id)
          .eq('visit_date', today),
        // Today's invoices and sales
        supabase
          .from('sales_invoices')
          .select('id,total_amount,status')
          .eq('status', 'confirmed')
          .gte('issue_date', today),
        // Commission this month
        supabase
          .from('commission_records')
          .select('commission_amount')
          .eq('employee_id', empRow.id)
          .gte('period_month', today.slice(0, 7) + '-01'),
        // Rep stock custody
        supabase
          .from('rep_stock_custody')
          .select('variant_id,quantity_held,product_variants(sku_suffix,products(name,name_ar))')
          .eq('employee_id', empRow.id)
          .gt('quantity_held', 0)
          .limit(10),
        // Active target this period
        supabase
          .from('rep_sales_targets')
          .select('id,target_amount,period_start,period_end')
          .eq('employee_id', empRow.id)
          .lte('period_start', today)
          .gte('period_end', today)
          .order('period_start', { ascending: false })
          .limit(1),
      ]);

      if (sessRes.data) setSession(sessRes.data as WorkSession);
      else setSession(null);

      const totalSales = (invRes.data ?? []).reduce((s: number, r: any) => s + (r.total_amount ?? 0), 0);
      const totalComm = (commRes.data ?? []).reduce((s: number, r: any) => s + (r.commission_amount ?? 0), 0);

      setStats({
        visits: visitRes.count ?? 0,
        invoices: invRes.data?.length ?? 0,
        sales: totalSales,
        commission: totalComm,
        new_customers: 0,
        collections: 0,
      });

      const stockItems = (stockRes.data ?? []).map((r: any) => ({
        variant_id: r.variant_id,
        quantity_held: r.quantity_held,
        product_name: ar ? (r.product_variants?.products?.name_ar || r.product_variants?.products?.name || '') : (r.product_variants?.products?.name || ''),
        sku: r.product_variants?.sku_suffix ?? '',
      }));
      setStock(stockItems);

      if (targetRes.data?.[0]) setTarget(targetRes.data[0] as Target);
      else setTarget(null);
    } finally {
      setLoading(false);
    }
  }, [ar, user?.id]);

  useEffect(() => { load(); }, [load]);

  const handleStartWork = async () => {
    setWorking(true);
    setMsg('');
    try {
      const gps = await captureGPS();
      const { error } = await supabase.rpc('start_work_session', {
        p_lat: gps?.lat ?? null,
        p_lng: gps?.lng ?? null,
      });
      if (error) throw error;
      await load();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setWorking(false);
    }
  };

  const handleEndWork = async () => {
    if (!session) return;
    setWorking(true);
    setMsg('');
    try {
      const gps = await captureGPS();
      const { error } = await supabase.rpc('end_work_session', {
        p_session_id: session.id,
        p_lat: gps?.lat ?? null,
        p_lng: gps?.lng ?? null,
      });
      if (error) throw error;
      await load();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setWorking(false);
    }
  };

  // Target progress (sum of invoices this period / target_amount)
  const targetProgress = target ? Math.min(100, (stats.sales / target.target_amount) * 100) : 0;

  const quickActions = [
    { icon: FileText,         label: ar ? 'فاتورة جديدة'       : 'New Invoice',       href: '/erp/field-sales/my-invoice',   color: 'bg-erp-primary text-white' },
    { icon: MapPin,           label: ar ? 'زيارة جديدة'        : 'New Visit',         href: '/erp/field-sales/visits',        color: 'bg-green-600 text-white' },
    { icon: Package,          label: ar ? 'مخزوني'             : 'My Stock',          href: '/erp/field-sales/my-stock',      color: 'bg-orange-500 text-white' },
    { icon: Users,            label: ar ? 'عملائي'             : 'My Customers',      href: '/erp/sales/customers',           color: 'bg-purple-600 text-white' },
    { icon: Calendar,         label: ar ? 'خطة الزيارات'       : 'Visit Plan',        href: '/erp/field-sales/visits',        color: 'bg-sky-500 text-white' },
    { icon: DollarSign,       label: ar ? 'التحصيلات'          : 'Collections',       href: '/erp/field-sales/collections',   color: 'bg-teal-600 text-white' },
    { icon: Target,           label: ar ? 'أهدافي'             : 'My Targets',        href: '/erp/field-sales/my-targets',    color: 'bg-yellow-500 text-white' },
    { icon: TrendingUp,       label: ar ? 'عمولاتي'            : 'My Commissions',    href: '/erp/field-sales/my-commissions', color: 'bg-erp-gold text-white' },
    { icon: ArrowRightLeft,   label: ar ? 'طلب مخزون'          : 'Stock Request',     href: '/erp/field-sales/stock-request', color: 'bg-indigo-600 text-white' },
    { icon: Receipt,          label: ar ? 'المرتجعات'          : 'Returns',           href: '/erp/sales/returns',             color: 'bg-red-500 text-white' },
    { icon: Clipboard,        label: ar ? 'المصاريف'           : 'Expenses',          href: '/erp/field-sales/expenses',      color: 'bg-pink-500 text-white' },
    { icon: ShoppingCart,     label: ar ? 'عروض الأسعار'       : 'Quotations',        href: '/erp/sales/quotations',          color: 'bg-cyan-600 text-white' },
    { icon: Gift,             label: ar ? 'العينات'            : 'Samples',           href: '/erp/field-sales/samples',       color: 'bg-lime-600 text-white' },
    { icon: CalculatorIcon,   label: ar ? 'حاسبة التخفيف'      : 'Dilution Calc',     href: '/erp/field-sales/dilution',      color: 'bg-slate-600 text-white' },
    { icon: BarChart2,        label: ar ? 'الإغلاق اليومي'     : 'Daily Closing',     href: '/erp/field-sales/daily-closing', color: 'bg-erp-primary text-white' },
  ];

  if (loading) {
    return (
      <Shell title={ar ? 'مساحة عملي' : 'My Workspace'}>
        <div className="flex items-center justify-center min-h-[60vh]">
          <Loader2 className="w-8 h-8 animate-spin text-erp-primary" />
        </div>
      </Shell>
    );
  }

  return (
    <Shell title={ar ? 'مساحة عملي' : 'My Workspace'}>
      <div className="max-w-2xl mx-auto space-y-4 pb-8">
        {/* Error message */}
        {msg && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{msg}</span>
          </div>
        )}

        {/* Work session card */}
        <div className={`rounded-xl border p-5 ${session ? 'bg-green-50 border-green-200' : 'bg-white border-erp-border'}`}>
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              {session ? (
                <>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700 bg-green-100 px-2 py-0.5 rounded-full">
                      <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />
                      {ar ? 'قيد العمل' : 'Working'}
                    </span>
                    <span className="text-xs text-erp-muted">{session.session_number}</span>
                  </div>
                  <div className="flex items-center gap-3 text-sm text-erp-text">
                    <span className="flex items-center gap-1 text-erp-muted">
                      <Clock className="w-3.5 h-3.5" />
                      {/* elapsed() re-computes on tick */}
                      {elapsed(session.start_time)}
                    </span>
                    {(session.start_lat != null) && (
                      <span className="flex items-center gap-1 text-erp-muted">
                        <MapPin className="w-3.5 h-3.5" />
                        {ar ? 'تم تسجيل الموقع' : 'GPS recorded'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-erp-muted mt-1">
                    {ar ? 'بدأ في' : 'Started'}{' '}
                    {new Date(session.start_time).toLocaleTimeString(ar ? 'ar-QA' : 'en-QA', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </>
              ) : (
                <div>
                  <p className="font-semibold text-erp-text">{ar ? 'لم تبدأ العمل بعد' : 'Work not started'}</p>
                  <p className="text-sm text-erp-muted mt-0.5">
                    {ar ? 'ابدأ يوم العمل لتسجيل الزيارات والمبيعات'
                        : 'Start your work day to log visits and sales'}
                  </p>
                </div>
              )}
            </div>
            <button
              onClick={session ? handleEndWork : handleStartWork}
              disabled={working}
              className={`shrink-0 flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm transition-colors disabled:opacity-50 ${
                session
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'bg-erp-primary hover:bg-erp-primary-hover text-white'
              }`}
            >
              {working ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : session ? (
                <><Square className="w-4 h-4" /> {ar ? 'إنهاء العمل' : 'End Work'}</>
              ) : (
                <><Play className="w-4 h-4" /> {ar ? 'بدء العمل' : 'Start Work'}</>
              )}
            </button>
          </div>
          {gpsState === 'requesting' && (
            <p className="mt-2 text-xs text-erp-muted flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin" />
              {ar ? 'جاري تحديد الموقع...' : 'Getting location...'}
            </p>
          )}
          {gpsState === 'denied' && (
            <p className="mt-2 text-xs text-orange-600">
              {ar ? 'تعذّر الحصول على الموقع. يمكنك المتابعة بدون GPS.'
                  : 'Location unavailable. Continuing without GPS.'}
            </p>
          )}
        </div>

        {/* Today's stats */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: ar ? 'الزيارات' : 'Visits',     value: stats.visits,                 color: 'text-blue-600'  },
            { label: ar ? 'الفواتير'  : 'Invoices',   value: stats.invoices,               color: 'text-green-600' },
            { label: ar ? 'المبيعات'  : 'Sales',      value: fmtQAR(stats.sales), color: 'text-erp-primary', small: true },
          ].map(s => (
            <div key={s.label} className="bg-white rounded-xl border border-erp-border p-3 text-center">
              <p className={`font-bold text-lg ${s.color} ${s.small ? 'text-base' : ''}`}>{s.value}</p>
              <p className="text-xs text-erp-muted mt-0.5">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Commission and target row */}
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-white rounded-xl border border-erp-border p-4">
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp className="w-4 h-4 text-erp-gold" />
              <span className="text-xs text-erp-muted">{ar ? 'عمولة الشهر' : "Month's Commission"}</span>
            </div>
            <p className="font-bold text-erp-text">{fmtQAR(stats.commission)}</p>
            <p className="text-xs text-orange-600 mt-1">
              {ar ? 'قيد الحساب' : 'Calculated (pending approval)'}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-erp-border p-4">
            <div className="flex items-center gap-2 mb-1">
              <Target className="w-4 h-4 text-purple-600" />
              <span className="text-xs text-erp-muted">{ar ? 'الهدف الشهري' : 'Monthly Target'}</span>
            </div>
            {target ? (
              <>
                <div className="flex items-end gap-1">
                  <span className="font-bold text-erp-text text-sm">{Math.round(targetProgress)}%</span>
                  <span className="text-xs text-erp-muted mb-0.5">{ar ? 'مكتمل' : 'of target'}</span>
                </div>
                <div className="mt-2 h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-erp-primary rounded-full transition-all"
                    style={{ width: `${targetProgress}%` }}
                  />
                </div>
                <p className="text-xs text-erp-muted mt-1">{fmtQAR(target.target_amount)}</p>
              </>
            ) : (
              <p className="text-sm text-erp-muted">{ar ? 'لا يوجد هدف نشط' : 'No active target'}</p>
            )}
          </div>
        </div>

        {/* Stock summary */}
        {stock.length > 0 && (
          <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-erp-border">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-orange-500" />
                <span className="font-medium text-sm text-erp-text">{ar ? 'مخزون العهدة' : 'Custody Stock'}</span>
              </div>
              <button
                onClick={() => navigate('/erp/field-sales/my-stock')}
                className="text-xs text-erp-primary hover:underline flex items-center gap-1"
              >
                {ar ? 'عرض الكل' : 'View all'}
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
            {stock.slice(0, 3).map(item => (
              <div key={item.variant_id} className="flex items-center justify-between px-4 py-2.5 border-b border-erp-border last:border-0">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-erp-text truncate">{item.product_name}</p>
                  <p className="text-xs text-erp-muted">{item.sku}</p>
                </div>
                <span className={`font-semibold text-sm ${item.quantity_held < 5 ? 'text-orange-600' : 'text-green-600'}`}>
                  {item.quantity_held}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Quick actions grid */}
        <div className="bg-white rounded-xl border border-erp-border p-4">
          <h3 className="text-sm font-semibold text-erp-text mb-3">
            {ar ? 'الإجراءات السريعة' : 'Quick Actions'}
          </h3>
          <div className="grid grid-cols-5 gap-2">
            {quickActions.map(action => {
              const Icon = action.icon;
              return (
                <button
                  key={action.href + action.label}
                  onClick={() => navigate(action.href)}
                  className="flex flex-col items-center gap-1.5 p-2 rounded-xl hover:bg-gray-50 transition-colors min-h-[64px]"
                >
                  <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${action.color} shrink-0`}>
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="text-[9px] text-erp-muted text-center leading-tight line-clamp-2">
                    {action.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Refresh */}
        <button
          onClick={load}
          className="w-full flex items-center justify-center gap-2 py-2.5 text-sm text-erp-muted hover:text-erp-primary rounded-lg border border-erp-border hover:border-erp-primary transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
          {ar ? 'تحديث البيانات' : 'Refresh data'}
        </button>
      </div>
    </Shell>
  );
}
