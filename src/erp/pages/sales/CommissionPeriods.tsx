import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Plus, Calculator, CheckCircle, DollarSign, ChevronRight, Calendar } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { StatCard } from '../../components/ui/StatCard';
import { useLang } from '../../contexts/LangContext';
import { fmtQAR, fmtDate } from '../../lib/format';
import {
  fetchCommissionPeriods, createCommissionPeriod,
  calculatePeriodCommissions, approveCommissionPeriod, markPeriodPaid,
  fetchCommissionRules,
  type CommissionPeriod, type CommissionRule,
} from '../../api/commissionEngine';

export function CommissionPeriods() {
  const { isAr, lang } = useLang();
  const [, navigate] = useLocation();
  const [periods, setPeriods] = useState<CommissionPeriod[]>([]);
  const [rules, setRules] = useState<CommissionRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [calcPeriod, setCalcPeriod] = useState<CommissionPeriod | null>(null);
  const [selectedRule, setSelectedRule] = useState('');
  const [approveTarget, setApproveTarget] = useState<CommissionPeriod | null>(null);
  const [approving, setApproving] = useState(false);
  const [form, setForm] = useState({ label: '', start_date: '', end_date: '', notes: '' });

  const load = () => {
    setLoading(true);
    Promise.all([fetchCommissionPeriods(), fetchCommissionRules()])
      .then(([p, r]) => { setPeriods(p); setRules(r.filter(r => r.is_active)); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const totalOpen = periods.filter(p => p.status === 'open').length;
  const totalPending = periods.filter(p => p.status === 'pending_approval').length;
  const totalApproved = periods.filter(p => p.status === 'approved').length;

  const handleCreate = async () => {
    if (!form.label.trim() || !form.start_date || !form.end_date) {
      setMsg(isAr ? 'الاسم والتاريخ مطلوبان' : 'Label and dates are required');
      return;
    }
    setSaving(true);
    try {
      await createCommissionPeriod({ ...form });
      setDrawerOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleCalculate = async () => {
    if (!calcPeriod || !selectedRule) return;
    setSaving(true);
    setMsg('');
    try {
      const count = await calculatePeriodCommissions(calcPeriod.id, selectedRule);
      setCalcPeriod(null);
      setSelectedRule('');
      setMsg((isAr ? `تم احتساب عمولات ${count} مندوب` : `Calculated commissions for ${count} rep(s)`));
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleApprove = async () => {
    if (!approveTarget) return;
    setApproving(true);
    try {
      await approveCommissionPeriod(approveTarget.id);
      setApproveTarget(null);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setApproving(false); }
  };

  const handleMarkPaid = async (p: CommissionPeriod) => {
    try {
      await markPeriodPaid(p.id);
      load();
    } catch (e: any) { setMsg(e.message); }
  };

  const cols: Column<CommissionPeriod>[] = [
    {
      key: 'label',
      header: isAr ? 'الفترة' : 'Period',
      render: r => <span className="font-medium">{r.label}</span>,
    },
    {
      key: 'dates',
      header: isAr ? 'النطاق الزمني' : 'Date Range',
      render: r => <span className="text-xs text-erp-muted">{fmtDate(r.start_date)} – {fmtDate(r.end_date)}</span>,
    },
    { key: 'status', header: isAr ? 'الحالة' : 'Status', render: r => <StatusPill status={r.status} /> },
    {
      key: 'total_base_qar',
      header: isAr ? 'الأساس' : 'Base',
      render: r => r.total_base_qar != null
        ? <span className="font-mono text-sm">{fmtQAR(r.total_base_qar)}</span>
        : <span className="text-erp-muted">—</span>,
    },
    {
      key: 'total_commission_qar',
      header: isAr ? 'إجمالي العمولات' : 'Total Commissions',
      render: r => r.total_commission_qar != null
        ? <span className="font-mono text-sm font-semibold text-green-700">{fmtQAR(r.total_commission_qar)}</span>
        : <span className="text-erp-muted">—</span>,
    },
    {
      key: 'actions',
      header: '',
      render: r => (
        <div className="flex items-center gap-1 justify-end">
          {r.status === 'open' && (
            <button
              onClick={() => { setCalcPeriod(r); setSelectedRule(rules[0]?.id ?? ''); }}
              title={isAr ? 'احتساب العمولات' : 'Calculate'}
              className="p-1.5 rounded hover:bg-erp-primary/10 text-erp-muted hover:text-erp-primary transition-colors"
            >
              <Calculator size={14} />
            </button>
          )}
          {r.status === 'pending_approval' && (
            <button
              onClick={() => setApproveTarget(r)}
              title={isAr ? 'اعتماد' : 'Approve'}
              className="p-1.5 rounded hover:bg-green-50 text-erp-muted hover:text-green-700 transition-colors"
            >
              <CheckCircle size={14} />
            </button>
          )}
          {r.status === 'approved' && (
            <button
              onClick={() => handleMarkPaid(r)}
              title={isAr ? 'تحديد كمدفوع' : 'Mark as Paid'}
              className="p-1.5 rounded hover:bg-green-50 text-erp-muted hover:text-green-700 transition-colors"
            >
              <DollarSign size={14} />
            </button>
          )}
          <button
            onClick={() => navigate(`/erp/commission/earnings/${r.id}`)}
            title={isAr ? 'تفاصيل العمولات' : 'View earnings'}
            className="p-1.5 rounded hover:bg-erp-primary/10 text-erp-muted hover:text-erp-primary transition-colors"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      ),
    },
  ];

  const autoLabel = () => {
    const d = new Date();
    return d.toLocaleString(isAr ? 'ar-QA' : 'en-US', { month: 'long', year: 'numeric' });
  };

  const autoStart = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  };

  const autoEnd = () => {
    const d = new Date();
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
  };

  return (
    <Shell title={isAr ? 'فترات العمولات' : 'Commission Periods'}>
      <div className="space-y-5">
        {msg && (
          <div className="rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-700">
            {msg}
            <button onClick={() => setMsg('')} className="ms-2 underline">{isAr ? 'إغلاق' : 'Close'}</button>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <StatCard title={isAr ? 'مفتوحة' : 'Open'} value={totalOpen} icon={Calendar} color="blue" />
          <StatCard title={isAr ? 'بانتظار الاعتماد' : 'Pending Approval'} value={totalPending} icon={Calculator} color="orange" />
          <StatCard title={isAr ? 'معتمدة' : 'Approved'} value={totalApproved} icon={CheckCircle} color="green" />
        </div>

        <div className="flex items-center justify-between">
          <p className="text-sm text-erp-muted">
            {isAr ? 'إدارة فترات احتساب واعتماد العمولات' : 'Manage commission calculation and approval periods'}
          </p>
          <button
            onClick={() => { setForm({ label: autoLabel(), start_date: autoStart(), end_date: autoEnd(), notes: '' }); setDrawerOpen(true); }}
            className="flex items-center gap-2 px-4 py-2 bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg text-sm font-medium"
          >
            <Plus size={16} />
            {isAr ? 'فترة جديدة' : 'New Period'}
          </button>
        </div>

        {periods.length === 0 && !loading
          ? <EmptyState icon={Calendar} title={isAr ? 'لا توجد فترات' : 'No periods yet'}
              description={isAr ? 'ابدأ بإنشاء فترة عمولات جديدة' : 'Create your first commission period'}
              action={<button onClick={() => { setForm({ label: autoLabel(), start_date: autoStart(), end_date: autoEnd(), notes: '' }); setDrawerOpen(true); }} className="px-4 py-2 bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg text-sm font-medium">{isAr ? 'فترة جديدة' : 'New Period'}</button>}
            />
          : <DataTable columns={cols} data={periods} loading={loading} keyField="id" defaultPageSize={25} lang={lang} />
        }
      </div>

      {/* Create Period Drawer */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={isAr ? 'فترة عمولات جديدة' : 'New Commission Period'}
        footer={
          <div className="flex gap-2 justify-end">
            <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-erp-border rounded-lg hover:bg-gray-50">
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              onClick={handleCreate}
              disabled={saving}
              className="px-4 py-2 text-sm bg-erp-primary text-white rounded-lg hover:bg-erp-primary-hover disabled:opacity-50"
            >
              {saving
                ? <span className="flex items-center gap-2"><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />{isAr ? 'جارٍ الحفظ...' : 'Saving...'}</span>
                : (isAr ? 'حفظ' : 'Save')}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <FormField as="input" required label={isAr ? 'اسم الفترة' : 'Period Label'}
            value={form.label} onChange={e => setForm(f => ({ ...f, label: e.target.value }))} />
          <FormField as="input" type="date" required label={isAr ? 'تاريخ البداية' : 'Start Date'}
            value={form.start_date} onChange={e => setForm(f => ({ ...f, start_date: e.target.value }))} />
          <FormField as="input" type="date" required label={isAr ? 'تاريخ النهاية' : 'End Date'}
            value={form.end_date} onChange={e => setForm(f => ({ ...f, end_date: e.target.value }))} />
          <FormField as="textarea" label={isAr ? 'ملاحظات' : 'Notes'}
            value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
        </div>
      </Drawer>

      {/* Calculate Drawer */}
      <Drawer
        open={!!calcPeriod}
        onClose={() => setCalcPeriod(null)}
        title={isAr ? 'احتساب العمولات' : 'Calculate Commissions'}
        footer={
          <div className="flex gap-2 justify-end">
            <button onClick={() => setCalcPeriod(null)} className="px-4 py-2 text-sm border border-erp-border rounded-lg hover:bg-gray-50">
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              onClick={handleCalculate}
              disabled={saving || !selectedRule}
              className="px-4 py-2 text-sm bg-erp-primary text-white rounded-lg hover:bg-erp-primary-hover disabled:opacity-50"
            >
              {saving
                ? <span className="flex items-center gap-2"><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />{isAr ? 'جارٍ الاحتساب...' : 'Calculating...'}</span>
                : (isAr ? 'احتساب' : 'Calculate')}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-800">
            {isAr
              ? 'سيتم احتساب العمولات لجميع مناديب المبيعات في هذه الفترة. العمليات الحسابية بناءً على الفواتير المرحّلة.'
              : 'Commissions will be calculated for all sales reps in this period based on posted invoices.'}
          </div>
          <p className="text-sm"><strong>{isAr ? 'الفترة:' : 'Period:'}</strong> {calcPeriod?.label}</p>
          <FormField as="select" required label={isAr ? 'قاعدة العمولة' : 'Commission Rule'}
            value={selectedRule} onChange={e => setSelectedRule(e.target.value)}>
            <option value="">— {isAr ? 'اختر' : 'Select'} —</option>
            {rules.map(r => (
              <option key={r.id} value={r.id}>
                {isAr ? (r.name_ar || r.name) : r.name} ({r.type === 'percentage' ? `${r.rate_pct}%` : (isAr ? 'شرائح' : 'Tiered')})
              </option>
            ))}
          </FormField>
        </div>
      </Drawer>

      {/* Approve Confirm Dialog */}
      <ConfirmDialog
        open={!!approveTarget}
        onClose={() => setApproveTarget(null)}
        onConfirm={handleApprove}
        title={isAr ? 'اعتماد الفترة' : 'Approve Period'}
        message={isAr
          ? `هل تريد اعتماد عمولات فترة "${approveTarget?.label}"؟ لا يمكن التراجع عن هذا الإجراء.`
          : `Approve commissions for period "${approveTarget?.label}"? This action cannot be undone.`}
        confirmLabel={isAr ? 'اعتماد' : 'Approve'}
        loading={approving}
      />
    </Shell>
  );
}
