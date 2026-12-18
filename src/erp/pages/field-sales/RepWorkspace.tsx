import { useEffect, useState, useRef, useCallback } from 'react';
import { useLocation } from 'wouter';
import {
  Play, Square, MapPin, Clock, TrendingUp, Package, FileText,
  Target, ChevronRight, AlertCircle, Loader2, BarChart2, RefreshCw,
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
  invoices: number | null;
  sales: number | null;
  commission: number | null;
  new_customers: number;
  collections: number | null;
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
  const [sessionActionsReady, setSessionActionsReady] = useState(false);
  const [, navigate] = useLocation();
  const ar = lang === 'ar';

  const [session, setSession] = useState<WorkSession | null>(null);
  const [stats, setStats] = useState<DayStats>({ visits: 0, invoices: null, sales: null, commission: null, new_customers: 0, collections: null });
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
    setSessionActionsReady(false);
    try {
      // Capabilities are issued by the backend after the security migration.
      const { data: readiness, error: readinessError } = await supabase.rpc('erp_field_sales_capabilities');
      setSessionActionsReady(!readinessError && readiness?.sessions === true);
      // Get the calling employee's ID
      const { data: empRow } = await supabase
        .from('employees')
        .select('id')
        .eq('auth_user_id', user?.id ?? '')
        .single();
      if (!empRow) return;
      setEmployeeId(empRow.id);

      const today = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Qatar',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());

      const [sessRes, visitRes, summaryRes, stockRes, targetRes] = await Promise.all([
        // Active session today
        supabase
          .from('rep_work_sessions')
          .select('id,session_number,start_time,start_lat,start_lng,status')
          .eq('employee_id', empRow.id)
          .eq('status', 'active')
          .maybeSingle(),
        // Today's visits
        supabase
          .from('customer_visits')
          .select('id', { count: 'exact', head: true })
          .eq('employee_id', empRow.id)
          .eq('visit_date', today),
        supabase.rpc('erp_field_sales_summary', { p_own_only: true }),
        // Rep stock custody
        supabase
          .from('rep_stock_custody')
          .select('variant_id,quantity_held,product_variants(sku,products(name,name_ar))')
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

      const error = sessRes.error ?? visitRes.error ?? stockRes.error ?? targetRes.error;
      if (error) { setMsg(error.message); return; }
      const sum = summaryRes.error ? null : summaryRes.data;

      setStats({
        visits: visitRes.count ?? 0,
        invoices: sum ? Number(sum.today_invoices) : null,
        sales: sum ? Number(sum.today_sales) : null,
        commission: sum ? Number(sum.month_commission) : null,
        new_customers: 0,
        collections: sum ? Number(sum.today_collections) : null,
      });

      const stockItems = (stockRes.data ?? []).map((r: any) => ({
        variant_id: r.variant_id,
        quantity_held: r.quantity_held,
        product_name: ar ? (r.product_variants?.products?.name_ar || r.product_variants?.products?.name || '') : (r.product_variants?.products?.name || ''),
        sku: r.product_variants?.sku ?? '',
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
    if (!sessionActionsReady) return;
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
    if (!sessionActionsReady) return;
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

  const quickActions = [
    { icon: FileText,         label: ar ? 'فاتورة جديدة'       : 'New Invoice',       href: '/erp/field-sales/my-invoice',   color: 'bg-erp-primary text-white' },
    { icon: MapPin,           label: ar ? 'زيارة جديدة'        : 'New Visit',         href: '/erp/field-sales/visits',        color: 'bg-green-600 text-white' },
    { icon: Package,          label: ar ? 'مخزوني'             : 'My Stock',          href: '/erp/field-sales/my-stock',      color: 'bg-orange-500 text-white' },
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
              disabled={working || !sessionActionsReady}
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

        {!sessionActionsReady && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 text-amber-900 p-3 text-sm">{ar ? 'جلسات العمل غير مفعّلة لهذا الحساب أو لم يتم تثبيت التحقق من الخادم بعد.' : 'Work sessions are unavailable for this account or the server safety migration is not installed.'}</p>}
        {/* Today's stats */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: ar ? 'الزيارات' : 'Visits',     value: stats.visits,                 color: 'text-erp-primary'  },
            { label: ar ? 'الفواتير'  : 'Invoices',   value: stats.invoices ?? '—', color: 'text-green-600' },
            { label: ar ? 'المبيعات'  : 'Sales',      value: stats.sales == null ? '—' : fmtQAR(stats.sales), color: 'text-erp-primary', small: true },
          ].map(s => (
            <div key={s.label} className="bg-white rounded-xl border border-erp-border p-3 text-center">
              <p className={`font-bold text-lg ${s.color} ${s.small ? 'text-base' : ''}`}>{s.value}</p>
              <p className="text-xs text-erp-muted mt-0.5">{s.label}</p>
            </div>
          ))}
        </div>

        <div className="bg-white border border-erp-border rounded-xl p-4 text-erp-text flex justify-between gap-3"><span>{ar ? 'تحصيلاتي المؤكدة اليوم' : 'Verified collections today'}</span><strong>{stats.collections == null ? '—' : fmtQAR(stats.collections)}</strong></div>
        {/* Commission and target row */}
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-white rounded-xl border border-erp-border p-4">
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp className="w-4 h-4 text-erp-gold" />
              <span className="text-xs text-erp-muted">{ar ? 'عمولة الشهر' : "Month's Commission"}</span>
            </div>
            <p className="font-bold text-erp-text">{stats.commission == null ? '—' : fmtQAR(stats.commission)}</p>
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
                <p className="font-bold text-erp-text">{fmtQAR(target.target_amount)}</p>
                <p className="text-xs text-erp-muted mt-1">{ar ? 'نسبة الإنجاز غير متاحة حتى ربط الفواتير بالمندوب' : 'Progress unavailable pending representative invoice linkage'}</p>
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
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
