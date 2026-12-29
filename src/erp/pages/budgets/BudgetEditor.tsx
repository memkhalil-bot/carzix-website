import { useEffect, useState, useMemo } from 'react';
import { useLocation, useParams } from 'wouter';
import { Shell } from '../../components/layout/Shell';
import { FormField } from '../../components/ui/FormField';
import { StatusPill } from '../../components/ui/StatusPill';
import { useLang } from '../../contexts/LangContext';
import { fmtQAR } from '../../lib/format';
import {
  fetchBudgets, createBudget, updateBudget, approveBudget,
  fetchBudgetLines, upsertBudgetLine, deleteBudgetLine, fetchBudgetVsActual,
  fetchBudgetPeriods, fetchCostCenters, fetchAccountsForBudget,
  type Budget, type BudgetLine, type BudgetPeriod, type CostCenter,
  type ChartAccount, type BudgetVsActual,
} from '../../api/budgets';
import { Save, CheckCircle, Trash2, Plus, ArrowRight } from 'lucide-react';

const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'] as const;
const MONTH_LABELS_EN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTH_LABELS_AR = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];

type DraftLine = Omit<BudgetLine, 'id' | 'annual_amount'> & { id?: string; _dirty?: boolean };

export function BudgetEditor() {
  const params = useParams<{ id?: string }>();
  const [, navigate] = useLocation();
  const { lang, isAr } = useLang();
  const isNew = !params.id;

  const [budget, setBudget] = useState<Budget | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [vaLines, setVaLines] = useState<BudgetVsActual[]>([]);
  const [periods, setPeriods] = useState<BudgetPeriod[]>([]);
  const [costCenters, setCostCenters] = useState<CostCenter[]>([]);
  const [accounts, setAccounts] = useState<ChartAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: '', name_ar: '', period_id: '', cost_center_id: '', notes: '',
  });

  useEffect(() => {
    Promise.all([
      fetchBudgetPeriods(),
      fetchCostCenters(),
      fetchAccountsForBudget(),
    ]).then(([p, cc, acc]) => {
      setPeriods(p);
      setCostCenters(cc);
      setAccounts(acc);
      setForm(f => ({ ...f, period_id: f.period_id || p.find(x => x.is_active)?.id || '' }));
    }).catch(e => setError(e.message || (isAr ? 'تعذر تحميل قوائم الميزانية' : 'Could not load budget options')));
  }, [isAr]);

  useEffect(() => {
    if (!params.id) { setLoading(false); return; }
    Promise.all([
      fetchBudgets(),
      fetchBudgetLines(params.id),
      fetchBudgetVsActual(params.id),
    ]).then(([budgets, bLines, va]) => {
      const b = budgets.find(x => x.id === params.id);
      if (b) {
        setBudget(b);
        setForm({ name: b.name, name_ar: b.name_ar ?? '', period_id: b.period_id,
          cost_center_id: b.cost_center_id ?? '', notes: b.notes ?? '' });
      }
      setLines(bLines.map(l => ({ ...l, _dirty: false })));
      setVaLines(va);
    }).finally(() => setLoading(false));
  }, [params.id]);

  const addLine = () => {
    if (!budget?.id) return;
    const acc = accounts[0];
    if (!acc) return;
    setLines(prev => [...prev, {
      budget_id: budget.id, account_id: acc.id,
      account_code: acc.code, account_name: acc.name,
      jan:0,feb:0,mar:0,apr:0,may:0,jun:0,jul:0,aug:0,sep:0,oct:0,nov:0,dec:0,
      notes: null, _dirty: true,
    }]);
  };

  const updateLine = (idx: number, key: string, val: string | number) => {
    setLines(prev => prev.map((l, i) => i === idx ? { ...l, [key]: val, _dirty: true } : l));
  };

  const changeAccount = (idx: number, accountId: string) => {
    const acc = accounts.find(a => a.id === accountId);
    if (!acc) return;
    setLines(prev => prev.map((l, i) => i === idx
      ? { ...l, account_id: acc.id, account_code: acc.code, account_name: acc.name, _dirty: true }
      : l));
  };

  const removeLine = async (idx: number) => {
    const l = lines[idx];
    if (l.id) {
      await deleteBudgetLine(l.id, budget!.id);
    }
    setLines(prev => prev.filter((_, i) => i !== idx));
  };

  const saveHeader = async () => {
    if (!form.name.trim() || !form.period_id) {
      setError(isAr ? 'الاسم والفترة مطلوبان' : 'Name and period are required');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (isNew) {
        const b = await createBudget({
          name: form.name, name_ar: form.name_ar || undefined,
          period_id: form.period_id,
          cost_center_id: form.cost_center_id || undefined,
          notes: form.notes || undefined,
        });
        navigate(`/erp/budgets/editor/${b.id}`);
      } else {
        await updateBudget(budget!.id, {
          name: form.name, name_ar: form.name_ar || null,
          notes: form.notes || null,
        });
        setBudget(prev => prev ? { ...prev, name: form.name, name_ar: form.name_ar || null } : prev);
      }
    } catch (e: any) {
      setError(e.message ?? 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const saveLines = async () => {
    if (!budget?.id) return;
    setSaving(true);
    setError(null);
    try {
      const dirty = lines.filter(l => l._dirty);
      for (const l of dirty) {
        const { _dirty, ...rest } = l;
        const saved = await upsertBudgetLine(rest);
        setLines(prev => prev.map(x =>
          x === l ? { ...saved, _dirty: false } : x
        ));
      }
    } catch (e: any) {
      setError(e.message ?? 'Failed to save lines');
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async () => {
    if (!budget) return;
    setSaving(true);
    try {
      await approveBudget(budget.id);
      setBudget(prev => prev ? { ...prev, status: 'approved' } : prev);
    } catch (e: any) {
      setError(e.message ?? 'Approval failed');
    } finally {
      setSaving(false);
    }
  };

  const totalBudgeted = useMemo(() =>
    lines.reduce((s, l) => s + MONTHS.reduce((ms, m) => ms + Number(l[m]), 0), 0)
  , [lines]);

  const vaMap = useMemo(() =>
    Object.fromEntries(vaLines.map(v => [v.account_code, v]))
  , [vaLines]);

  const readOnly = budget?.status !== 'draft';

  if (loading) {
    return (
      <Shell title="...">
        <div className="p-6 flex items-center justify-center h-64 text-erp-muted">
          {isAr ? 'جاري التحميل...' : 'Loading...'}
        </div>
      </Shell>
    );
  }

  return (
    <Shell title={isNew ? (isAr ? 'ميزانية جديدة' : 'New Budget') : (budget?.name ?? '')}>
      <div className="p-6 space-y-6">

        {/* Header */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate('/erp/budgets/list')}
              className="text-erp-muted hover:text-erp-primary text-sm">
              {isAr ? 'الميزانيات' : 'Budgets'}
            </button>
            <ArrowRight size={14} className="text-erp-muted" />
            <h1 className="text-xl font-bold text-erp-text">
              {isNew ? (isAr ? 'ميزانية جديدة' : 'New Budget') : (budget?.name ?? '')}
            </h1>
            {budget && <StatusPill status={budget.status} lang={lang} />}
          </div>
          <div className="flex items-center gap-2">
            {budget?.status === 'draft' && (
              <button
                onClick={handleApprove}
                disabled={saving}
                className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
              >
                <CheckCircle size={15} />
                {isAr ? 'اعتماد' : 'Approve'}
              </button>
            )}
            {!readOnly && (
              <button
                onClick={saveHeader}
                disabled={saving}
                className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
              >
                <Save size={15} />
                {isAr ? 'حفظ' : 'Save'}
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
            {error}
          </div>
        )}

        {/* Budget Header Form */}
        <div className="bg-white rounded-xl border border-erp-border p-6 space-y-4">
          <h2 className="text-base font-semibold text-erp-text">
            {isAr ? 'بيانات الميزانية' : 'Budget Details'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField as="custom" label={isAr ? 'الاسم (إنجليزي)' : 'Name (English)'} required>
              <input
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary disabled:bg-gray-50"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                disabled={readOnly}
                placeholder="Annual Operating Budget 2026"
              />
            </FormField>
            <FormField as="custom" label={isAr ? 'الاسم (عربي)' : 'Name (Arabic)'}>
              <input
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary disabled:bg-gray-50"
                dir="rtl"
                value={form.name_ar}
                onChange={e => setForm(f => ({ ...f, name_ar: e.target.value }))}
                disabled={readOnly}
                placeholder="الميزانية التشغيلية السنوية 2026"
              />
            </FormField>
            <FormField as="custom" label={isAr ? 'الفترة المالية' : 'Fiscal Period'} required>
              <select
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary disabled:bg-gray-50"
                value={form.period_id}
                onChange={e => setForm(f => ({ ...f, period_id: e.target.value }))}
                disabled={readOnly || !isNew}
              >
                <option value="">{isAr ? '— اختر فترة —' : '— Select period —'}</option>
                {periods.map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </FormField>
            <FormField as="custom" label={isAr ? 'مركز التكلفة' : 'Cost Center'}>
              <select
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary disabled:bg-gray-50"
                value={form.cost_center_id}
                onChange={e => setForm(f => ({ ...f, cost_center_id: e.target.value }))}
                disabled={readOnly || !isNew}
              >
                <option value="">{isAr ? '— كل الأقسام —' : '— All Departments —'}</option>
                {costCenters.map(cc => (
                  <option key={cc.id} value={cc.id}>{cc.code} — {cc.name}</option>
                ))}
              </select>
            </FormField>
            <FormField as="custom" label={isAr ? 'ملاحظات' : 'Notes'} className="md:col-span-2">
              <textarea
                rows={2}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary disabled:bg-gray-50 resize-none"
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                disabled={readOnly}
              />
            </FormField>
          </div>
        </div>

        {/* Budget Lines (only after budget is created) */}
        {!isNew && (
          <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-erp-border">
              <div>
                <h2 className="text-base font-semibold text-erp-text">
                  {isAr ? 'بنود الميزانية' : 'Budget Line Items'}
                </h2>
                <p className="text-xs text-erp-muted mt-0.5">
                  {isAr ? `الإجمالي: ${fmtQAR(totalBudgeted)}` : `Total: ${fmtQAR(totalBudgeted)}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!readOnly && (
                  <>
                    <button
                      onClick={addLine}
                      className="flex items-center gap-1.5 text-sm text-erp-primary hover:text-erp-primary-hover font-medium"
                    >
                      <Plus size={15} />
                      {isAr ? 'إضافة بند' : 'Add Line'}
                    </button>
                    <button
                      onClick={saveLines}
                      disabled={saving || !lines.some(l => l._dirty)}
                      className="flex items-center gap-1.5 bg-erp-primary hover:bg-erp-primary-hover text-white px-3 py-1.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                    >
                      <Save size={13} />
                      {isAr ? 'حفظ البنود' : 'Save Lines'}
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-erp-border">
                    <th className="text-start ps-4 pe-2 py-3 font-medium text-erp-muted text-xs w-48">
                      {isAr ? 'الحساب' : 'Account'}
                    </th>
                    {(isAr ? MONTH_LABELS_AR : MONTH_LABELS_EN).map(m => (
                      <th key={m} className="text-end px-2 py-3 font-medium text-erp-muted text-xs w-24">{m}</th>
                    ))}
                    <th className="text-end px-3 py-3 font-medium text-erp-muted text-xs w-28">
                      {isAr ? 'السنوي' : 'Annual'}
                    </th>
                    {!readOnly && vaLines.length > 0 && (
                      <th className="text-end px-3 py-3 font-medium text-erp-muted text-xs w-24">
                        {isAr ? 'الفعلي' : 'Actual'}
                      </th>
                    )}
                    {!readOnly && <th className="w-10" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-erp-border">
                  {lines.map((line, idx) => {
                    const annual = MONTHS.reduce((s, m) => s + Number(line[m]), 0);
                    const va = vaMap[line.account_code];
                    return (
                      <tr key={idx} className={line._dirty ? 'bg-blue-50/40' : 'hover:bg-gray-50/50'}>
                        <td className="ps-4 pe-2 py-2">
                          {readOnly ? (
                            <div>
                              <div className="font-mono text-xs">{line.account_code}</div>
                              <div className="text-xs text-erp-muted">{line.account_name}</div>
                            </div>
                          ) : (
                            <select
                              className="w-full border border-erp-border rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-erp-primary"
                              value={line.account_id}
                              onChange={e => changeAccount(idx, e.target.value)}
                            >
                              {accounts.map(a => (
                                <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                              ))}
                            </select>
                          )}
                        </td>
                        {MONTHS.map(m => (
                          <td key={m} className="px-1 py-2">
                            {readOnly ? (
                              <div className="text-end text-xs tabular-nums">
                                {Number(line[m]) ? fmtQAR(Number(line[m])) : '—'}
                              </div>
                            ) : (
                              <input
                                type="number"
                                min={0}
                                step={100}
                                className="w-full border border-erp-border rounded px-1.5 py-1 text-xs text-end tabular-nums focus:outline-none focus:ring-1 focus:ring-erp-primary"
                                value={line[m]}
                                onChange={e => updateLine(idx, m, parseFloat(e.target.value) || 0)}
                              />
                            )}
                          </td>
                        ))}
                        <td className="px-3 py-2 text-end text-xs font-medium tabular-nums">
                          {fmtQAR(annual)}
                        </td>
                        {!readOnly && vaLines.length > 0 && (
                          <td className="px-3 py-2 text-end text-xs tabular-nums">
                            {va ? (
                              <span className={va.actual > annual ? 'text-red-600 font-medium' : 'text-green-600'}>
                                {fmtQAR(va.actual)}
                              </span>
                            ) : '—'}
                          </td>
                        )}
                        {!readOnly && (
                          <td className="px-2 py-2">
                            <button
                              onClick={() => removeLine(idx)}
                              className="p-1 text-erp-muted hover:text-red-500 transition-colors"
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {lines.length === 0 && (
                    <tr>
                      <td colSpan={15} className="py-8 text-center text-erp-muted text-sm">
                        {isAr ? 'لا توجد بنود. أضف بنداً للبدء.' : 'No lines. Add a line to get started.'}
                      </td>
                    </tr>
                  )}
                </tbody>
                {lines.length > 0 && (
                  <tfoot>
                    <tr className="bg-gray-50 border-t-2 border-erp-border font-medium">
                      <td className="ps-4 py-2 text-xs text-erp-muted">
                        {isAr ? 'الإجمالي' : 'Total'}
                      </td>
                      {MONTHS.map(m => (
                        <td key={m} className="px-2 py-2 text-end text-xs tabular-nums">
                          {fmtQAR(lines.reduce((s, l) => s + Number(l[m]), 0))}
                        </td>
                      ))}
                      <td className="px-3 py-2 text-end text-xs tabular-nums font-bold text-erp-primary">
                        {fmtQAR(totalBudgeted)}
                      </td>
                      {!readOnly && vaLines.length > 0 && (
                        <td className="px-3 py-2 text-end text-xs tabular-nums">
                          {fmtQAR(vaLines.reduce((s, v) => s + v.actual, 0))}
                        </td>
                      )}
                      {!readOnly && <td />}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}
      </div>
    </Shell>
  );
}
