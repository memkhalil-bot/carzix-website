import { useEffect, useState } from 'react';
import { Plus, Pencil, ToggleLeft, ToggleRight, Percent } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { EmptyState } from '../../components/ui/EmptyState';
import { useLang } from '../../contexts/LangContext';
import {
  fetchCommissionRules, upsertCommissionRule, toggleCommissionRule,
  type CommissionRule, type TierBand,
} from '../../api/commissionEngine';

const EMPTY_RULE: Partial<CommissionRule> & { name: string; type: CommissionRule['type']; base: CommissionRule['base'] } = {
  name: '', name_ar: '', type: 'percentage', base: 'gross_revenue',
  rate_pct: 0, tiers: null, period_type: 'monthly', is_active: true, notes: '',
};

export function CommissionRules() {
  const { isAr, lang } = useLang();
  const [rules, setRules] = useState<CommissionRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_RULE });
  const [editing, setEditing] = useState<string | null>(null);
  const [tiersRaw, setTiersRaw] = useState('');

  const load = () => {
    setLoading(true);
    fetchCommissionRules()
      .then(setRules)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const openCreate = () => {
    setForm({ ...EMPTY_RULE });
    setTiersRaw('');
    setEditing(null);
    setMsg('');
    setDrawerOpen(true);
  };

  const openEdit = (r: CommissionRule) => {
    setForm({ ...r });
    setTiersRaw(r.tiers ? JSON.stringify(r.tiers, null, 2) : '');
    setEditing(r.id);
    setMsg('');
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      setMsg(isAr ? 'الاسم مطلوب' : 'Name is required');
      return;
    }
    if (form.type === 'tiered') {
      try {
        const parsed = tiersRaw.trim() ? JSON.parse(tiersRaw) as TierBand[] : [];
        if (!Array.isArray(parsed) || parsed.some(t => typeof t.min_threshold !== 'number' || typeof t.rate_pct !== 'number')) {
          setMsg(isAr ? 'بيانات الشرائح غير صحيحة' : 'Invalid tier data');
          return;
        }
        form.tiers = parsed;
      } catch {
        setMsg(isAr ? 'JSON غير صحيح في الشرائح' : 'Invalid JSON in tiers');
        return;
      }
    } else {
      form.tiers = null;
    }
    setSaving(true);
    try {
      await upsertCommissionRule({ ...form, id: editing ?? undefined });
      setDrawerOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleToggle = async (r: CommissionRule) => {
    try {
      await toggleCommissionRule(r.id, !r.is_active);
      load();
    } catch (e: any) { setMsg(e.message); }
  };

  const ruleName = (r: CommissionRule) => isAr ? (r.name_ar || r.name) : r.name;

  const cols: Column<CommissionRule>[] = [
    {
      key: 'name',
      header: isAr ? 'الاسم' : 'Name',
      render: r => <span className="font-medium">{ruleName(r)}</span>,
    },
    {
      key: 'type',
      header: isAr ? 'النوع' : 'Type',
      render: r => (
        <StatusPill status={r.type === 'percentage' ? 'active' : 'pending'} />
      ),
    },
    {
      key: 'base',
      header: isAr ? 'الأساس' : 'Base',
      render: r => (
        <span className="text-xs text-erp-muted">
          {r.base === 'gross_revenue' ? (isAr ? 'إجمالي الإيراد' : 'Gross Revenue') : (isAr ? 'صافي الإيراد' : 'Net Revenue')}
        </span>
      ),
    },
    {
      key: 'rate_pct',
      header: isAr ? 'النسبة' : 'Rate',
      render: r => r.type === 'percentage'
        ? <span className="font-mono">{r.rate_pct}%</span>
        : <span className="text-xs text-erp-muted">{isAr ? 'شرائح' : 'Tiered'}</span>,
    },
    {
      key: 'period_type',
      header: isAr ? 'الفترة' : 'Period',
      render: r => <StatusPill status={r.period_type} />,
    },
    {
      key: 'is_active',
      header: isAr ? 'الحالة' : 'Status',
      render: r => <StatusPill status={r.is_active ? 'active' : 'inactive'} />,
    },
    {
      key: 'actions',
      header: '',
      render: r => (
        <div className="flex items-center gap-1 justify-end">
          <button
            onClick={() => openEdit(r)}
            aria-label={isAr ? 'تعديل' : 'Edit'}
            className="p-1.5 rounded hover:bg-erp-primary/10 text-erp-muted hover:text-erp-primary transition-colors"
          >
            <Pencil size={14} />
          </button>
          <button
            onClick={() => handleToggle(r)}
            aria-label={r.is_active ? (isAr ? 'تعطيل' : 'Deactivate') : (isAr ? 'تفعيل' : 'Activate')}
            className="p-1.5 rounded hover:bg-erp-primary/10 text-erp-muted hover:text-erp-primary transition-colors"
          >
            {r.is_active ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
          </button>
        </div>
      ),
    },
  ];

  const TIER_PLACEHOLDER = JSON.stringify([
    { min_threshold: 0, max_threshold: 50000, rate_pct: 2 },
    { min_threshold: 50000, max_threshold: 100000, rate_pct: 3 },
    { min_threshold: 100000, max_threshold: null, rate_pct: 4 },
  ], null, 2);

  return (
    <Shell title={isAr ? 'قواعد العمولات' : 'Commission Rules'}>
      <div className="space-y-4">
        {msg && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            {msg}
            <button onClick={() => setMsg('')} className="ms-2 underline">{isAr ? 'إغلاق' : 'Close'}</button>
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="text-sm text-erp-muted">
            {isAr ? 'قواعد احتساب العمولات للمناديب' : 'Define how commissions are calculated for sales representatives'}
          </p>
          <button
            onClick={openCreate}
            className="flex items-center gap-2 px-4 py-2 bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg text-sm font-medium"
          >
            <Plus size={16} />
            {isAr ? 'قاعدة جديدة' : 'New Rule'}
          </button>
        </div>

        {rules.length === 0 && !loading
          ? <EmptyState icon={Percent} title={isAr ? 'لا توجد قواعد عمولات' : 'No commission rules yet'}
              description={isAr ? 'ابدأ بإنشاء قاعدة احتساب' : 'Create your first commission rule'}
              action={<button onClick={openCreate} className="px-4 py-2 bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg text-sm font-medium">{isAr ? 'قاعدة جديدة' : 'New Rule'}</button>}
            />
          : <DataTable columns={cols} data={rules} loading={loading} keyField="id" defaultPageSize={25} lang={lang} />
        }
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing ? (isAr ? 'تعديل القاعدة' : 'Edit Rule') : (isAr ? 'قاعدة عمولة جديدة' : 'New Commission Rule')}
        footer={
          <div className="flex gap-2 justify-end">
            <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-erp-border rounded-lg hover:bg-gray-50">
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              onClick={handleSave}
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
          {msg && <p className="text-sm text-red-600">{msg}</p>}

          <FormField as="input" required label={isAr ? 'الاسم (إنجليزي)' : 'Name (English)'}
            value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />

          <FormField as="input" label={isAr ? 'الاسم (عربي)' : 'Name (Arabic)'}
            value={form.name_ar ?? ''} onChange={e => setForm(f => ({ ...f, name_ar: e.target.value }))} />

          <FormField as="select" required label={isAr ? 'نوع الاحتساب' : 'Calculation Type'}
            value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as CommissionRule['type'] }))}>
            <option value="percentage">{isAr ? 'نسبة مئوية ثابتة' : 'Flat Percentage'}</option>
            <option value="tiered">{isAr ? 'شرائح تصاعدية' : 'Progressive Tiers'}</option>
          </FormField>

          <FormField as="select" required label={isAr ? 'أساس الحساب' : 'Revenue Base'}
            value={form.base} onChange={e => setForm(f => ({ ...f, base: e.target.value as CommissionRule['base'] }))}>
            <option value="gross_revenue">{isAr ? 'إجمالي الإيراد' : 'Gross Revenue'}</option>
            <option value="net_revenue">{isAr ? 'صافي الإيراد (بعد الخصم)' : 'Net Revenue (after discount)'}</option>
          </FormField>

          <FormField as="select" label={isAr ? 'نوع الفترة' : 'Period Type'}
            value={form.period_type} onChange={e => setForm(f => ({ ...f, period_type: e.target.value as CommissionRule['period_type'] }))}>
            <option value="monthly">{isAr ? 'شهري' : 'Monthly'}</option>
            <option value="quarterly">{isAr ? 'ربع سنوي' : 'Quarterly'}</option>
            <option value="annual">{isAr ? 'سنوي' : 'Annual'}</option>
          </FormField>

          {form.type === 'percentage' && (
            <FormField as="input" type="number" required label={isAr ? 'النسبة (%)' : 'Rate (%)'}
              value={form.rate_pct ?? 0}
              onChange={e => setForm(f => ({ ...f, rate_pct: parseFloat(e.target.value) || 0 }))} />
          )}

          {form.type === 'tiered' && (
            <div>
              <label className="block text-sm font-medium text-erp-text mb-1">
                {isAr ? 'الشرائح (JSON)' : 'Tiers (JSON)'}
              </label>
              <textarea
                rows={8}
                value={tiersRaw}
                onChange={e => setTiersRaw(e.target.value)}
                placeholder={TIER_PLACEHOLDER}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-erp-primary"
              />
              <p className="text-xs text-erp-muted mt-1">
                {isAr
                  ? 'مثال: [{min_threshold: 0, max_threshold: 50000, rate_pct: 2}, {min_threshold: 50000, max_threshold: null, rate_pct: 3}]'
                  : 'Example: [{min_threshold: 0, max_threshold: 50000, rate_pct: 2}, {min_threshold: 50000, max_threshold: null, rate_pct: 3}]'}
              </p>
            </div>
          )}

          <FormField as="textarea" label={isAr ? 'ملاحظات' : 'Notes'}
            value={form.notes ?? ''} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />

          <div className="flex items-center gap-3">
            <label className="text-sm font-medium text-erp-text">{isAr ? 'نشطة' : 'Active'}</label>
            <input type="checkbox" checked={form.is_active ?? true}
              onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))}
              className="w-4 h-4 accent-erp-primary" />
          </div>
        </div>
      </Drawer>
    </Shell>
  );
}
