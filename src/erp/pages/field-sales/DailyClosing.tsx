import { useEffect, useState } from 'react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { fmtQAR, fmtDate } from '../../lib/format';

interface DailyClosingRow {
  id: string;
  employee_id: string | null;
  rep_name: string;
  closing_date: string;
  total_sales: number;
  total_collections: number;
  status: string;
  notes: string | null;
}

/* The connected database stores aggregate collections only. Do not invent
   cash/card splits or allow manual accounting posts until the closing RPC
   and approval workflow have been reconciled and tested. */
export function DailyClosing() {
  const { lang } = useLang();
  const { employee } = useAuth();
  const ar = lang === 'ar';
  const canReviewAll = employee?.roles.some(role => role === 'owner' || role === 'admin') ?? false;
  const employeeId = employee?.id;
  const [rows, setRows] = useState<DailyClosingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;
    if (!employeeId) { setRows([]); setLoading(false); return; }
    setLoading(true);
    setError('');
    const load = async () => {
      const base = supabase.from('daily_closings')
        .select('id, employee_id, closing_date, total_sales, total_collections, status, notes, employees(full_name, full_name_ar)')
        .order('closing_date', { ascending: false }).limit(100);
      const { data, error: queryError } = await (canReviewAll ? base : base.eq('employee_id', employeeId));
      if (!active) return;
      if (queryError) { setError(queryError.message); setRows([]); }
      else setRows((data ?? []).map(row => {
        const joined = row.employees;
        const rep = Array.isArray(joined) ? joined[0] : joined;
        return {
          id: row.id, employee_id: row.employee_id,
          rep_name: (ar ? rep?.full_name_ar || rep?.full_name : rep?.full_name) ?? '—',
          closing_date: row.closing_date,
          total_sales: Number(row.total_sales), total_collections: Number(row.total_collections),
          status: row.status, notes: row.notes,
        };
      }));
      setLoading(false);
    };
    void load().catch(e => { if (active) { setError(e instanceof Error ? e.message : String(e)); setLoading(false); } });
    return () => { active = false; };
  }, [ar, employeeId, canReviewAll]);

  const filtered = rows.filter(row => row.rep_name.toLowerCase().includes(search.toLowerCase()) || row.closing_date.includes(search));
  const columns: Column<DailyClosingRow>[] = [
    { key: 'rep_name', header: ar ? 'المندوب' : 'Representative' },
    { key: 'closing_date', header: ar ? 'التاريخ' : 'Date', render: r => fmtDate(r.closing_date) },
    { key: 'total_sales', header: ar ? 'إجمالي المبيعات' : 'Total sales', align: 'end', render: r => fmtQAR(r.total_sales) },
    { key: 'total_collections', header: ar ? 'إجمالي التحصيلات' : 'Total collections', align: 'end', render: r => fmtQAR(r.total_collections) },
    { key: 'status', header: ar ? 'الحالة' : 'Status', render: r => <StatusPill status={r.status === 'approved' ? 'approved' : r.status === 'submitted' ? 'pending' : 'draft'} label={r.status} /> },
    { key: 'notes', header: ar ? 'الملاحظات' : 'Notes', render: r => r.notes ?? '—' },
  ];
  return (
    <Shell title={ar ? 'الإغلاق اليومي' : 'Daily Closing'}>
      <div className="space-y-4">
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 text-amber-900 p-3 text-sm">
          {ar ? 'عرض الإغلاقات المسجلة فقط. تم إيقاف إنشاء واعتماد إغلاق جديد مؤقتاً حتى اكتمال ربط التسوية المحاسبية.' : 'Recorded closings only. New submissions and approvals are temporarily disabled pending accounting reconciliation.'}
        </p>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 text-red-700 p-3 text-sm">{error}</p>}
        <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder={ar ? 'بحث باسم المندوب أو التاريخ' : 'Search representative or date'} className="w-full max-w-sm rounded-lg border border-erp-border bg-white p-2 text-sm" />
        <DataTable data={filtered} columns={columns} keyField="id" loading={loading} emptyMessage={ar ? 'لا توجد إغلاقات مسجلة' : 'No recorded closings'} lang={lang} />
      </div>
    </Shell>
  );
}
