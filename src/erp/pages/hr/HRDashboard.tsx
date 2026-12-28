import { useEffect, useState } from 'react';
import { Users, CalendarCheck, DollarSign, AlertTriangle } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StatCard } from '../../components/ui/StatCard';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { useLang } from '../../contexts/LangContext';
import { supabase } from '../../lib/supabase';
import { fmtDate } from '../../lib/format';

interface Alert { id: string; name: string; field: string; expiry: string; daysLeft: number; }

export function HRDashboard() {
  const { lang, isAr } = useLang();
  const ar = isAr;

  const [headcount, setHeadcount] = useState(0);
  const [pendingLeaves, setPendingLeaves] = useState(0);
  const [lastPayroll, setLastPayroll] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    setError(false);
    const in60 = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    Promise.all([
      supabase.from('employees').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      supabase.from('leave_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('payroll_runs').select('period,status').order('period', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('employees').select('id,full_name,iqama_expiry,passport_expiry').eq('status', 'active').or(`iqama_expiry.lte.${in60},passport_expiry.lte.${in60}`),
    ]).then(([hc, lv, pr, docs]) => {
      if ([hc, lv, pr, docs].some(r => r.error)) throw new Error("HR_DATA_UNAVAILABLE");
      setHeadcount(hc.count ?? 0);
      setPendingLeaves(lv.count ?? 0);
      setLastPayroll((pr.data as any)?.period ?? null);

      const a: Alert[] = [];
      for (const emp of ((docs.data ?? []) as any[])) {
        if (emp.iqama_expiry && emp.iqama_expiry <= in60) {
          const days = Math.ceil((new Date(emp.iqama_expiry).getTime() - Date.now()) / 86400000);
          a.push({ id: emp.id + '-iqama', name: emp.full_name, field: ar ? 'تأشيرة الإقامة' : 'Iqama', expiry: emp.iqama_expiry, daysLeft: days });
        }
        if (emp.passport_expiry && emp.passport_expiry <= in60) {
          const days = Math.ceil((new Date(emp.passport_expiry).getTime() - Date.now()) / 86400000);
          a.push({ id: emp.id + '-pass', name: emp.full_name, field: ar ? 'جواز السفر' : 'Passport', expiry: emp.passport_expiry, daysLeft: days });
        }
      }
      a.sort((x, y) => x.daysLeft - y.daysLeft);
      setAlerts(a);
    }).catch(() => setError(true)).finally(() => setLoading(false));
  }, [ar, reload]);

  if (error) return <Shell title={ar ? 'الموارد البشرية' : 'Human Resources'}><div role="alert" className="p-6 text-red-600">{ar ? 'تعذر تحميل بيانات الموارد البشرية.' : 'HR data could not be loaded.'} <button onClick={() => setReload(x => x + 1)} className="underline">{ar ? 'إعادة المحاولة' : 'Retry'}</button></div></Shell>;
  const alertCols: Column<Alert>[] = [
    { key: 'name', header: ar ? 'الموظف' : 'Employee', render: r => <span className="font-medium">{r.name}</span> },
    { key: 'field', header: ar ? 'المستند' : 'Document' },
    { key: 'expiry', header: ar ? 'تاريخ الانتهاء' : 'Expiry', render: r => fmtDate(r.expiry) },
    {
      key: 'daysLeft', header: ar ? 'الأيام المتبقية' : 'Days Left',
      className: 'text-end',
      render: r => (
        <span className={`font-medium ${r.daysLeft < 0 ? 'text-red-600' : r.daysLeft <= 30 ? 'text-orange-600' : 'text-yellow-600'}`}>
          {r.daysLeft < 0 ? (ar ? 'منتهي' : 'Expired') : r.daysLeft}
        </span>
      ),
    },
  ];

  return (
    <Shell title={ar ? 'الموارد البشرية' : 'Human Resources'}>
      <div className="p-6 space-y-6">
        <h1 className="text-2xl font-bold text-erp-text">{ar ? 'لوحة الموارد البشرية' : 'HR Dashboard'}</h1>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard title={ar ? 'الموظفون النشطون' : 'Active Employees'} value={loading ? '…' : headcount} icon={Users} />
          <StatCard title={ar ? 'طلبات الإجازة المعلقة' : 'Pending Leave Requests'} value={loading ? '…' : pendingLeaves} icon={CalendarCheck} color={pendingLeaves > 0 ? 'orange' : 'gray'} />
          <StatCard title={ar ? 'آخر دفع رواتب' : 'Last Payroll Period'} value={loading ? '…' : (lastPayroll ?? (ar ? 'لا يوجد' : 'None'))} icon={DollarSign} />
          <StatCard title={ar ? 'تنبيهات المستندات' : 'Document Alerts'} value={loading ? '…' : alerts.length} icon={AlertTriangle} color={alerts.length > 0 ? 'red' : 'gray'} />
        </div>

        {alerts.length > 0 && (
          <div className="bg-white rounded-xl border border-erp-border">
            <div className="px-6 py-4 border-b border-erp-border flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-orange-500" />
              <h2 className="font-semibold text-erp-text">{ar ? 'تنبيهات انتهاء المستندات (60 يومًا)' : 'Document Expiry Alerts (60 days)'}</h2>
            </div>
            <DataTable
              columns={alertCols}
              data={alerts}
              loading={loading}
              keyField="id"
              lang={lang}
              defaultPageSize={10}
              emptyMessage={ar ? 'لا توجد تنبيهات' : 'No alerts'}
            />
          </div>
        )}

        {alerts.length === 0 && !loading && (
          <div className="bg-green-50 border border-green-200 rounded-xl px-6 py-4 text-sm text-green-700">
            {ar ? 'جميع مستندات الموظفين سارية المفعول خلال الـ 60 يومًا القادمة.' : 'All employee documents are valid for the next 60 days.'}
          </div>
        )}
      </div>
    </Shell>
  );
}
