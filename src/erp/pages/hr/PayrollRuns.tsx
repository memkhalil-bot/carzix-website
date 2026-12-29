import { useEffect, useState } from 'react';
import { Plus, Eye, CheckCircle2 } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import {
  fetchPayrollRuns, createPayrollRunFn, approvePayrollRunFn,
  fetchPayrollItems,
  type PayrollRun, type PayrollItem,
} from '../../api/hr';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';

export function PayrollRuns() {
  const { lang, isAr } = useLang();
  const ar = isAr;
  const { hasPermission } = useAuth();

  const [runs, setRuns] = useState<PayrollRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [viewRun, setViewRun] = useState<PayrollRun | null>(null);
  const [items, setItems] = useState<PayrollItem[]>([]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [approveTarget, setApproveTarget] = useState<PayrollRun | null>(null);

  const now = new Date();
  const defaultPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const [form, setForm] = useState({
    period: defaultPeriod,
    payment_date: todayISO(),
    notes: '',
  });

  const load = () => {
    setLoading(true);
    fetchPayrollRuns()
      .then(setRuns)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const handleCreate = async () => {
    if (!hasPermission("employees","create")) return;
    if (!form.period || !form.payment_date) {
      setMsg(ar ? 'يرجى تعبئة الحقول المطلوبة.' : 'Fill required fields.');
      return;
    }
    setSaving(true);
    try {
      await createPayrollRunFn(form.period, form.payment_date, form.notes || undefined);
      setDrawerOpen(false);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async () => {
    if (!approveTarget || !hasPermission("employees","approve")) return;
    setSaving(true);
    try {
      await approvePayrollRunFn(approveTarget.id);
      setApproveTarget(null);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const openView = async (run: PayrollRun) => {
    setViewRun(run);
    setItemsLoading(true);
    setItems([]);
    try {
      const its = await fetchPayrollItems(run.id);
      setItems(its);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setItemsLoading(false);
    }
  };

  const cols: Column<PayrollRun>[] = [
    { key: 'period', header: ar ? 'الفترة' : 'Period', render: r => <span className="font-mono">{r.period}</span> },
    { key: 'payment_date', header: ar ? 'تاريخ الدفع' : 'Payment Date', render: r => fmtDate(r.payment_date) },
    { key: 'headcount', header: ar ? 'عدد الموظفين' : 'Headcount', className: 'text-end tabular-nums', render: r => r.headcount },
    { key: 'total_gross', header: ar ? 'الإجمالي' : 'Gross', className: 'text-end tabular-nums', render: r => fmtQAR(r.total_gross) },
    { key: 'total_net', header: ar ? 'الصافي' : 'Net', className: 'text-end tabular-nums', render: r => fmtQAR(r.total_net) },
    { key: 'status', header: ar ? 'الحالة' : 'Status', render: r => <StatusPill status={r.status} lang={lang} /> },
    {
      key: 'actions', header: '',
      render: r => (
        <div className="flex items-center gap-2 justify-end">
          {r.status === 'draft' && hasPermission('employees','approve') && (
            <button onClick={() => setApproveTarget(r)} className="p-1 hover:text-green-600 text-erp-muted" title={ar ? 'اعتماد' : 'Approve'}>
              <CheckCircle2 className="w-4 h-4" />
            </button>
          )}
          <button onClick={() => openView(r)} className="p-1 hover:text-erp-primary text-erp-muted" title={ar ? 'عرض التفاصيل' : 'View Details'}>
            <Eye className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  const itemCols: Column<PayrollItem>[] = [
    { key: 'emp', header: ar ? 'الموظف' : 'Employee', render: r => <div><div className="font-medium text-sm">{ar && r.employees?.full_name_ar ? r.employees.full_name_ar : (r.employees?.full_name ?? '—')}</div><div className="text-xs text-erp-muted">{r.employees?.employee_number}</div></div> },
    { key: 'basic', header: ar ? 'الأساسي' : 'Basic', className: 'text-end tabular-nums text-sm', render: r => fmtQAR(r.basic_salary) },
    { key: 'housing', header: ar ? 'السكن' : 'Housing', className: 'text-end tabular-nums text-sm', render: r => fmtQAR(r.housing_allowance) },
    { key: 'transport', header: ar ? 'النقل' : 'Transport', className: 'text-end tabular-nums text-sm', render: r => fmtQAR(r.transport_allowance) },
    { key: 'gross', header: ar ? 'الإجمالي' : 'Gross', className: 'text-end tabular-nums text-sm font-medium', render: r => fmtQAR(r.gross_salary) },
    { key: 'deductions', header: ar ? 'الاستقطاعات' : 'Deductions', className: 'text-end tabular-nums text-sm text-red-600', render: r => r.absent_deductions + r.other_deductions > 0 ? fmtQAR(r.absent_deductions + r.other_deductions) : '—' },
    { key: 'net', header: ar ? 'الصافي' : 'Net', className: 'text-end tabular-nums text-sm font-semibold text-erp-primary', render: r => fmtQAR(r.net_salary) },
  ];

  return (
    <Shell title={ar ? 'الرواتب' : 'Payroll'}>
      <div className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <h1 className="text-2xl font-bold text-erp-text">{ar ? 'مسيرات الرواتب' : 'Payroll Runs'}</h1>
          <button disabled={!hasPermission("employees","create")} onClick={() => { setDrawerOpen(true); setMsg(''); }} className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm flex items-center gap-2">
            <Plus className="w-4 h-4" />
            {ar ? 'مسيرة جديدة' : 'New Payroll Run'}
          </button>
        </div>

        {msg && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2">{msg}</div>}

        <div className="bg-white rounded-xl border border-erp-border">
          <DataTable columns={cols} data={runs} loading={loading} keyField="id" lang={lang} defaultPageSize={25}
            emptyMessage={ar ? 'لا توجد مسيرات رواتب' : 'No payroll runs found'} />
        </div>
      </div>

      {/* New payroll run drawer */}
      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={ar ? 'مسيرة رواتب جديدة' : 'New Payroll Run'}>
        <div className="space-y-4">
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-sm text-amber-800">
            {ar
              ? 'سيتم احتساب بنود الرواتب تلقائياً لجميع الموظفين النشطين الذين لديهم راتب أساسي محدد.'
              : 'Payroll items will be automatically computed for all active employees with a defined basic salary.'}
          </div>
          <FormField as="custom" label={ar ? 'الفترة (YYYY-MM)' : 'Period (YYYY-MM)'} required>
            <input className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm font-mono" placeholder="2026-01"
              value={form.period} onChange={e => setForm(p => ({ ...p, period: e.target.value }))} />
          </FormField>
          <FormField as="custom" label={ar ? 'تاريخ الدفع' : 'Payment Date'} required>
            <input type="date" className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
              value={form.payment_date} onChange={e => setForm(p => ({ ...p, payment_date: e.target.value }))} />
          </FormField>
          <FormField as="custom" label={ar ? 'ملاحظات' : 'Notes'}>
            <textarea className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm resize-none" rows={3}
              value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
          </FormField>
          {msg && <div className="text-sm text-red-600">{msg}</div>}
          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setDrawerOpen(false)} className="border border-erp-border text-erp-text px-4 py-2 rounded-lg text-sm">{ar ? 'إلغاء' : 'Cancel'}</button>
            <button onClick={handleCreate} disabled={saving} className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm disabled:opacity-50">
              {saving ? (ar ? 'جارٍ الإنشاء...' : 'Creating...') : (ar ? 'إنشاء المسيرة' : 'Create Run')}
            </button>
          </div>
        </div>
      </Drawer>

      {/* View payroll items modal */}
      <Modal open={!!viewRun} onClose={() => setViewRun(null)} title={viewRun ? (ar ? `تفاصيل مسيرة ${viewRun.period}` : `Payroll Run — ${viewRun.period}`) : ''}>
        {viewRun && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3 bg-erp-workspace rounded-lg p-3 text-sm">
              <div><div className="text-erp-muted text-xs">{ar ? 'الحالة' : 'Status'}</div><StatusPill status={viewRun.status} lang={lang} /></div>
              <div><div className="text-erp-muted text-xs">{ar ? 'الإجمالي' : 'Total Gross'}</div><div className="font-medium">{fmtQAR(viewRun.total_gross)}</div></div>
              <div><div className="text-erp-muted text-xs">{ar ? 'الصافي' : 'Total Net'}</div><div className="font-semibold text-erp-primary">{fmtQAR(viewRun.total_net)}</div></div>
            </div>
            <DataTable columns={itemCols} data={items} loading={itemsLoading} keyField="id" lang={lang} defaultPageSize={50}
              emptyMessage={ar ? 'لا توجد بنود' : 'No items'} />
            <div className="flex justify-end">
              <button onClick={() => setViewRun(null)} className="border border-erp-border text-erp-text px-4 py-2 rounded-lg text-sm">{ar ? 'إغلاق' : 'Close'}</button>
            </div>
          </div>
        )}
      </Modal>

      {/* Approve confirm */}
      <ConfirmDialog
        open={!!approveTarget}
        onClose={() => setApproveTarget(null)}
        onConfirm={handleApprove}
        loading={saving}
        title={ar ? 'اعتماد مسيرة الرواتب' : 'Approve Payroll Run'}
        message={ar ? `هل تريد اعتماد مسيرة رواتب ${approveTarget?.period}؟` : `Approve payroll run for ${approveTarget?.period}?`}
        confirmLabel={ar ? 'اعتماد' : 'Approve'}
        confirmClass="bg-green-600 hover:bg-green-700"
      />
    </Shell>
  );
}
