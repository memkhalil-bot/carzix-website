import { useEffect, useState } from 'react';
import { Users, MapPin, TrendingUp, FileText, Award, Activity } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StatCard } from '../../components/ui/StatCard';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { useLang } from '../../contexts/LangContext';
import { supabase } from '../../lib/supabase';
import { fmtQAR } from '../../lib/format';

interface RepSummary {
  id: string;
  name: string;
  status: string;
  today_visits: number;
}

interface RecentVisit {
  id: string;
  visit_number: string;
  rep_name: string;
  customer_name: string;
  visit_date: string;
  outcome: string | null;
  purpose: string;
}

export function FieldSalesDashboard() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [reps, setReps]           = useState<RepSummary[]>([]);
  const [visits, setVisits]       = useState<RecentVisit[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading]     = useState(true);
  const [stats, setStats]         = useState({ activeReps: 0, todayVisits: 0, todaySales: null as number | null, pendingClosings: 0 });

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);

    const fetchData = async () => {
      setLoading(true);
      setError('');
      try {
        const [empRes, visitRes, closingRes] = await Promise.all([
          supabase
            .from('employees')
            .select('id, full_name, full_name_ar, status, employee_roles!employee_roles_employee_id_fkey!inner(roles!inner(name))')
            .eq('employee_roles.roles.name', 'sales_rep')
            .eq('status', 'active')
            .limit(50),
          supabase
            .from('customer_visits')
            .select('id, visit_number, employee_id, customer_name, visit_date, outcome, purpose, employees(full_name, full_name_ar)')
            .eq('visit_date', today)
            .order('visit_time', { ascending: false })
            .limit(20),
          supabase
            .from('daily_closings')
            .select('id', { count: 'exact', head: true })
            .eq('closing_date', today)
            .eq('status', 'draft'),
        ]);

        const failure = empRes.error ?? visitRes.error ?? closingRes.error;
        if (failure) { setError(failure.message); return; }
        const employees = empRes.data ?? [];
        const todayVisits = visitRes.data ?? [];

        const repMap: Record<string, RepSummary> = {};
        for (const emp of employees) {
          repMap[emp.id] = {
            id: emp.id,
            name: ar ? (emp.full_name_ar || emp.full_name) : emp.full_name,
            status: emp.status,
            today_visits: 0,
          };
        }
        for (const v of todayVisits) {
          if (repMap[v.employee_id]) repMap[v.employee_id].today_visits++;
        }

        const visitRows: RecentVisit[] = todayVisits.map((v: any) => ({
          id: v.id,
          visit_number: v.visit_number,
          rep_name: ar ? (v.employees?.full_name_ar || v.employees?.full_name) : v.employees?.full_name ?? '—',
          customer_name: v.customer_name,
          visit_date: v.visit_date,
          outcome: v.outcome,
          purpose: v.purpose,
        }));

        setReps(Object.values(repMap));
        setVisits(visitRows);
        setStats({
          activeReps: employees.length,
          todayVisits: todayVisits.length,
          todaySales: null,
          pendingClosings: closingRes.count ?? 0,
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [ar]);

  const repColumns: Column<RepSummary>[] = [
    { key: 'name', header: ar ? 'المندوب' : 'Representative' },
    {
      key: 'today_visits',
      header: ar ? 'زيارات اليوم' : 'Today Visits',
      align: 'end',
      render: r => <span className="tabular-nums font-medium">{r.today_visits}</span>,
    },
    {
      key: 'status',
      header: ar ? 'الحالة' : 'Status',
      render: r => <StatusPill status={r.status} />,
    },
  ];

  const visitColumns: Column<RecentVisit>[] = [
    { key: 'visit_number', header: ar ? 'رقم الزيارة' : 'Visit #', render: r => <span className="font-mono text-xs">{r.visit_number}</span> },
    { key: 'rep_name', header: ar ? 'المندوب' : 'Rep' },
    { key: 'customer_name', header: ar ? 'العميل' : 'Customer' },
    { key: 'purpose', header: ar ? 'الغرض' : 'Purpose', render: r => <span className="capitalize text-xs">{r.purpose}</span> },
    {
      key: 'outcome',
      header: ar ? 'النتيجة' : 'Outcome',
      render: r => r.outcome
        ? <StatusPill status={r.outcome === 'order_placed' ? 'active' : 'pending'} />
        : <span className="text-erp-muted text-xs">—</span>,
    },
  ];

  return (
    <Shell title={ar ? 'لوحة تحكم المبيعات الميدانية' : 'Field Sales Dashboard'}>
      <div className="p-6 space-y-6">
        {error && <p role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-700 p-3 text-sm">{error}</p>}
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-erp-text">
            {ar ? 'لوحة المبيعات الميدانية' : 'Field Sales Dashboard'}
          </h1>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard title={ar ? 'المندوبون النشطون' : 'Active Reps'} value={stats.activeReps} icon={Users} color="blue" />
          <StatCard title={ar ? 'زيارات اليوم' : "Today's Visits"} value={stats.todayVisits} icon={MapPin} color="green" />
          <StatCard title={ar ? 'مبيعات اليوم' : "Today's Sales"} value={stats.todaySales == null ? '—' : fmtQAR(stats.todaySales)} icon={TrendingUp} color="orange" />
          <StatCard title={ar ? 'إغلاقات معلقة' : 'Pending Closings'} value={stats.pendingClosings} icon={FileText} color={stats.pendingClosings > 0 ? 'red' : 'gray'} />
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-erp-border">
            <div className="px-6 py-4 border-b border-erp-border flex items-center gap-2">
              <Award size={18} className="text-erp-primary" />
              <h2 className="font-semibold text-erp-text">{ar ? 'المندوبون' : 'Representatives'}</h2>
            </div>
            <DataTable keyField="id" columns={repColumns} data={reps} loading={loading} emptyMessage={ar ? 'لا يوجد مندوبون' : 'No representatives'} />
          </div>

          <div className="bg-white rounded-xl border border-erp-border">
            <div className="px-6 py-4 border-b border-erp-border flex items-center gap-2">
              <Activity size={18} className="text-erp-primary" />
              <h2 className="font-semibold text-erp-text">{ar ? 'زيارات اليوم' : "Today's Visits"}</h2>
            </div>
            <DataTable keyField="id" columns={visitColumns} data={visits} loading={loading} emptyMessage={ar ? 'لا توجد زيارات اليوم' : 'No visits today'} />
          </div>
        </div>
      </div>
    </Shell>
  );
}
