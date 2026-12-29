import { useEffect, useState } from 'react';
import { Plus, CheckCircle2, XCircle } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import {
  fetchLeaveRequests, createLeaveRequest, approveLeaveRequest, rejectLeaveRequest,
  fetchLeaveTypes, fetchEmployeesHR,
  type LeaveRequest, type LeaveType,
} from '../../api/hr';
import { fmtDate, todayISO } from '../../lib/format';

export function LeaveManagement() {
  const { lang, isAr } = useLang();
  const ar = isAr;
  const { hasPermission } = useAuth();

  const [rows, setRows] = useState<LeaveRequest[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [approveTarget, setApproveTarget] = useState<LeaveRequest | null>(null);
  const [rejectTarget, setRejectTarget] = useState<LeaveRequest | null>(null);
  const [actionNotes, setActionNotes] = useState('');

  const [form, setForm] = useState({
    employee_id: '',
    leave_type_id: '',
    start_date: todayISO(),
    end_date: todayISO(),
    reason: '',
  });

  const load = () => {
    setLoading(true);
    Promise.all([
      fetchLeaveRequests(statusFilter ? { status: statusFilter } : {}),
      fetchLeaveTypes(),
      fetchEmployeesHR(),
    ])
      .then(([reqs, types, emps]) => {
        setRows(reqs);
        setLeaveTypes(types);
        setEmployees(emps);
      })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, [statusFilter]);

  const daysCount = () => {
    if (!form.start_date || !form.end_date) return 0;
    const diff = (new Date(form.end_date).getTime() - new Date(form.start_date).getTime()) / 86400000;
    return Math.max(0, Math.round(diff) + 1);
  };

  const handleCreate = async () => {
    if (!hasPermission("employees","create")) return;
    if (!form.employee_id || !form.leave_type_id || !form.start_date || !form.end_date) {
      setMsg(ar ? 'يرجى ملء جميع الحقول المطلوبة.' : 'Please fill all required fields.');
      return;
    }
    setSaving(true);
    try {
      await createLeaveRequest({ ...form, days_count: daysCount() });
      setDrawerOpen(false);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async () => {
    if (!approveTarget || !hasPermission("employees","edit")) return;
    setSaving(true);
    try {
      await approveLeaveRequest(approveTarget.id, actionNotes || undefined);
      setApproveTarget(null);
      setActionNotes('');
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleReject = async () => {
    if (!rejectTarget || !hasPermission("employees","edit")) return;
    setSaving(true);
    try {
      await rejectLeaveRequest(rejectTarget.id, actionNotes || undefined);
      setRejectTarget(null);
      setActionNotes('');
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    if (!q) return true;
    const name = r.employees?.full_name ?? '';
    const type = ar ? (r.leave_types?.name_ar ?? '') : (r.leave_types?.name ?? '');
    return name.toLowerCase().includes(q) || type.toLowerCase().includes(q);
  });

  const cols: Column<LeaveRequest>[] = [
    {
      key: 'employee',
      header: ar ? 'الموظف' : 'Employee',
      render: r => <div>
        <div className="font-medium">{ar && r.employees?.full_name_ar ? r.employees.full_name_ar : (r.employees?.full_name ?? '—')}</div>
        <div className="text-xs text-erp-muted">{r.employees?.employee_number}</div>
      </div>,
    },
    {
      key: 'leave_type',
      header: ar ? 'نوع الإجازة' : 'Leave Type',
      render: r => ar ? (r.leave_types?.name_ar ?? '—') : (r.leave_types?.name ?? '—'),
    },
    { key: 'start_date', header: ar ? 'من' : 'From', render: r => fmtDate(r.start_date) },
    { key: 'end_date', header: ar ? 'إلى' : 'To', render: r => fmtDate(r.end_date) },
    { key: 'days_count', header: ar ? 'الأيام' : 'Days', className: 'text-end tabular-nums', render: r => r.days_count },
    { key: 'status', header: ar ? 'الحالة' : 'Status', render: r => <StatusPill status={r.status} lang={lang} /> },
    {
      key: 'actions', header: '',
      render: r => r.status === 'pending' && hasPermission('employees','edit') ? (
        <div className="flex items-center gap-2 justify-end">
          <button onClick={() => { setApproveTarget(r); setActionNotes(''); }} className="p-1 hover:text-green-600 text-erp-muted">
            <CheckCircle2 className="w-4 h-4" />
          </button>
          <button onClick={() => { setRejectTarget(r); setActionNotes(''); }} className="p-1 hover:text-red-600 text-erp-muted">
            <XCircle className="w-4 h-4" />
          </button>
        </div>
      ) : null,
    },
  ];

  return (
    <Shell title={ar ? 'إدارة الإجازات' : 'Leave Management'}>
      <div className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <h1 className="text-2xl font-bold text-erp-text">{ar ? 'إدارة الإجازات' : 'Leave Management'}</h1>
          <button disabled={!hasPermission("employees","create")} onClick={() => { setDrawerOpen(true); setMsg(''); }} className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm flex items-center gap-2">
            <Plus className="w-4 h-4" />
            {ar ? 'طلب إجازة' : 'New Request'}
          </button>
        </div>

        <div className="flex gap-3 flex-wrap">
          <SearchBar value={search} onChange={setSearch} placeholder={ar ? 'بحث...' : 'Search...'} />
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="border border-erp-border rounded-lg px-3 py-2 text-sm bg-white">
            <option value="">{ar ? 'جميع الحالات' : 'All Statuses'}</option>
            <option value="pending">{ar ? 'قيد الانتظار' : 'Pending'}</option>
            <option value="approved">{ar ? 'مقبولة' : 'Approved'}</option>
            <option value="rejected">{ar ? 'مرفوضة' : 'Rejected'}</option>
          </select>
        </div>

        {msg && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2">{msg}</div>}

        <div className="bg-white rounded-xl border border-erp-border">
          <DataTable columns={cols} data={filtered} loading={loading} keyField="id" lang={lang} defaultPageSize={25}
            emptyMessage={ar ? 'لا توجد طلبات إجازة' : 'No leave requests found'} />
        </div>
      </div>

      {/* New leave request drawer */}
      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={ar ? 'طلب إجازة جديد' : 'New Leave Request'}>
        <div className="space-y-4">
          <FormField as="select" label={ar ? 'الموظف' : 'Employee'} value={form.employee_id} onChange={e => setForm(p => ({ ...p, employee_id: e.target.value }))} required>
            <option value="">{ar ? 'اختر موظفاً...' : 'Select employee...'}</option>
            {employees.map(e => (
              <option key={e.id} value={e.id}>{ar && e.full_name_ar ? e.full_name_ar : e.full_name} ({e.employee_number})</option>
            ))}
          </FormField>
          <FormField as="select" label={ar ? 'نوع الإجازة' : 'Leave Type'} value={form.leave_type_id} onChange={e => setForm(p => ({ ...p, leave_type_id: e.target.value }))} required>
            <option value="">{ar ? 'اختر النوع...' : 'Select type...'}</option>
            {leaveTypes.map(lt => (
              <option key={lt.id} value={lt.id}>{ar ? lt.name_ar : lt.name} ({lt.days_per_year}d/yr)</option>
            ))}
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField as="custom" label={ar ? 'من تاريخ' : 'From Date'}>
              <input type="date" className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" value={form.start_date} onChange={e => setForm(p => ({ ...p, start_date: e.target.value }))} />
            </FormField>
            <FormField as="custom" label={ar ? 'إلى تاريخ' : 'To Date'}>
              <input type="date" className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" value={form.end_date} onChange={e => setForm(p => ({ ...p, end_date: e.target.value }))} />
            </FormField>
          </div>
          {form.start_date && form.end_date && (
            <div className="text-sm text-erp-muted bg-erp-workspace rounded-lg px-4 py-2">
              {ar ? `عدد الأيام: ${daysCount()}` : `Days: ${daysCount()}`}
            </div>
          )}
          <FormField as="custom" label={ar ? 'السبب (اختياري)' : 'Reason (optional)'}>
            <textarea className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm resize-none" rows={3} value={form.reason} onChange={e => setForm(p => ({ ...p, reason: e.target.value }))} />
          </FormField>
          {msg && <div className="text-sm text-red-600">{msg}</div>}
          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setDrawerOpen(false)} className="border border-erp-border text-erp-text px-4 py-2 rounded-lg text-sm">{ar ? 'إلغاء' : 'Cancel'}</button>
            <button onClick={handleCreate} disabled={saving} className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm disabled:opacity-50">
              {saving ? (ar ? 'جارٍ الإرسال...' : 'Submitting...') : (ar ? 'إرسال الطلب' : 'Submit Request')}
            </button>
          </div>
        </div>
      </Drawer>

      {/* Approve confirm */}
      <ConfirmDialog
        open={!!approveTarget}
        onClose={() => setApproveTarget(null)}
        onConfirm={handleApprove}
        loading={saving}
        title={ar ? 'قبول طلب الإجازة' : 'Approve Leave Request'}
        message={ar ? 'هل تريد قبول طلب الإجازة هذا؟' : 'Approve this leave request?'}
        confirmLabel={ar ? 'قبول' : 'Approve'}
        confirmClass="bg-green-600 hover:bg-green-700"
      />

      {/* Reject confirm */}
      <ConfirmDialog
        open={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        onConfirm={handleReject}
        loading={saving}
        title={ar ? 'رفض طلب الإجازة' : 'Reject Leave Request'}
        message={ar ? 'هل تريد رفض طلب الإجازة هذا؟' : 'Reject this leave request?'}
        confirmLabel={ar ? 'رفض' : 'Reject'}
        confirmClass="bg-red-600 hover:bg-red-700"
      />
    </Shell>
  );
}
