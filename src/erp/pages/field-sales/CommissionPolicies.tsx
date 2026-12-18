import { useEffect, useState } from 'react';
import { Plus, Edit2, Percent } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { EmptyState } from '../../components/ui/EmptyState';
import { useLang } from '../../contexts/LangContext';
import { supabase } from '../../lib/supabase';

interface CommissionPolicy {
  id: string;
  name: string;
  name_ar: string | null;
  calc_type: string;
  base_rate: number;
  applies_to: string;
  is_active: boolean;
  tier_count: number;
}

interface Tier {
  id?: string;
  min_amount: string;
  max_amount: string;
  rate: string;
  sort_order: number;
}

type CalcType = 'percentage' | 'fixed_per_unit' | 'tiered';
type AppliesTo = 'net_sales' | 'gross_profit' | 'units_sold';

export function CommissionPolicies() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [rows, setRows]           = useState<CommissionPolicy[]>([]);
  const [loading, setLoading]     = useState(true);
  const [msg, setMsg]             = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing]     = useState<CommissionPolicy | null>(null);
  const [saving, setSaving]       = useState(false);
  const [tiers, setTiers]         = useState<Tier[]>([]);

  const blankForm = { name: '', name_ar: '', calc_type: 'percentage' as CalcType, base_rate: '', applies_to: 'net_sales' as AppliesTo, is_active: true };
  const [form, setForm] = useState(blankForm);

  const load = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('commission_policies')
        .select('id, name, name_ar, calc_type, base_rate, applies_to, is_active, commission_tiers(id)')
        .order('name');
      if (error) { setMsg(error.message); return; }
      setRows((data ?? []).map((p: any) => ({ ...p, tier_count: (p.commission_tiers ?? []).length })));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const openCreate = () => {
    setEditing(null);
    setForm(blankForm);
    setTiers([{ min_amount: '0', max_amount: '', rate: '3', sort_order: 1 }]);
    setDrawerOpen(true);
  };

  const openEdit = (p: CommissionPolicy) => {
    setEditing(p);
    setForm({ name: p.name, name_ar: p.name_ar ?? '', calc_type: p.calc_type as CalcType, base_rate: (p.base_rate * 100).toString(), applies_to: p.applies_to as AppliesTo, is_active: p.is_active });
    supabase.from('commission_tiers').select('id, min_amount, max_amount, rate, sort_order').eq('policy_id', p.id).order('sort_order')
      .then(({ data }) => setTiers((data ?? []).map((t: any) => ({ id: t.id, min_amount: String(t.min_amount), max_amount: t.max_amount != null ? String(t.max_amount) : '', rate: (t.rate * 100).toString(), sort_order: t.sort_order }))));
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    if (!form.name) return;
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        name_ar: form.name_ar || null,
        calc_type: form.calc_type,
        base_rate: parseFloat(form.base_rate || '0') / 100,
        applies_to: form.applies_to,
        is_active: form.is_active,
      };
      let policyId: string;
      if (editing) {
        const { error } = await supabase.from('commission_policies').update(payload).eq('id', editing.id);
        if (error) throw error;
        policyId = editing.id;
        await supabase.from('commission_tiers').delete().eq('policy_id', policyId);
      } else {
        const { data, error } = await supabase.from('commission_policies').insert(payload).select('id').single();
        if (error) throw error;
        policyId = data.id;
      }
      if (form.calc_type === 'tiered' && tiers.length > 0) {
        const tierPayload = tiers.map((t, i) => ({
          policy_id: policyId,
          min_amount: parseFloat(t.min_amount || '0'),
          max_amount: t.max_amount ? parseFloat(t.max_amount) : null,
          rate: parseFloat(t.rate || '0') / 100,
          sort_order: i + 1,
        }));
        const { error } = await supabase.from('commission_tiers').insert(tierPayload);
        if (error) throw error;
      }
      setMsg(editing ? (ar ? 'تم التحديث' : 'Updated') : (ar ? 'تمت الإضافة' : 'Created'));
      setDrawerOpen(false);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const calcTypeLabel = (t: string) => {
    const map: Record<string, { en: string; ar: string }> = {
      percentage: { en: 'Percentage', ar: 'نسبة مئوية' },
      fixed_per_unit: { en: 'Fixed per unit', ar: 'ثابت لكل وحدة' },
      tiered: { en: 'Tiered', ar: 'متدرج' },
    };
    return ar ? (map[t]?.ar ?? t) : (map[t]?.en ?? t);
  };

  const appliesToLabel = (t: string) => {
    const map: Record<string, { en: string; ar: string }> = {
      net_sales: { en: 'Net Sales', ar: 'صافي المبيعات' },
      gross_profit: { en: 'Gross Profit', ar: 'الربح الإجمالي' },
      units_sold: { en: 'Units Sold', ar: 'الوحدات المباعة' },
    };
    return ar ? (map[t]?.ar ?? t) : (map[t]?.en ?? t);
  };

  const columns: Column<CommissionPolicy>[] = [
    { key: 'name', header: ar ? 'السياسة' : 'Policy', render: r => <span className="font-medium">{ar ? (r.name_ar || r.name) : r.name}</span> },
    { key: 'calc_type', header: ar ? 'النوع' : 'Type', render: r => <span className="text-sm">{calcTypeLabel(r.calc_type)}</span> },
    {
      key: 'base_rate',
      header: ar ? 'المعدل الأساسي' : 'Base Rate',
      align: 'end',
      render: r => <span className="tabular-nums font-medium">{(r.base_rate * 100).toFixed(2)}%</span>,
    },
    { key: 'applies_to', header: ar ? 'يُطبق على' : 'Applies To', render: r => <span className="text-sm text-erp-muted">{appliesToLabel(r.applies_to)}</span> },
    { key: 'is_active', header: ar ? 'الحالة' : 'Status', render: r => <StatusPill status={r.is_active ? 'active' : 'cancelled'} /> },
    {
      key: 'id',
      header: '',
      render: r => (
        <button onClick={() => openEdit(r)} className="p-1.5 hover:text-erp-primary text-erp-muted transition-colors">
          <Edit2 size={16} />
        </button>
      ),
    },
  ];

  return (
    <Shell title={ar ? 'سياسات العمولات' : 'Commission Policies'}>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h1 className="text-2xl font-bold text-erp-text">{ar ? 'سياسات العمولات' : 'Commission Policies'}</h1>
          <button onClick={openCreate} className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
            <Plus size={16} />
            {ar ? 'سياسة جديدة' : 'New Policy'}
          </button>
        </div>

        {msg && <div className="bg-green-50 border border-green-200 text-green-700 rounded-lg px-4 py-3 text-sm">{msg}</div>}

        <div className="bg-white rounded-xl border border-erp-border">
          {!loading && rows.length === 0 ? (
            <EmptyState
              icon={Percent}
              title={ar ? 'لا توجد سياسات' : 'No policies'}
              description={ar ? 'أضف سياسة عمولة جديدة' : 'Add your first commission policy'}
              action={
                <button onClick={openCreate} className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
                  {ar ? 'إضافة سياسة' : 'Add Policy'}
                </button>
              }
            />
          ) : (
            <DataTable keyField="id" columns={columns} data={rows} loading={loading} emptyMessage={ar ? 'لا توجد سياسات' : 'No policies'} />
          )}
        </div>
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing ? (ar ? 'تعديل السياسة' : 'Edit Policy') : (ar ? 'سياسة جديدة' : 'New Policy')}
      >
        <div className="p-6 space-y-4">
          <FormField as="custom" label={ar ? 'الاسم (إنجليزي)' : 'Name (English)'} required>
            <input className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
              value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
          </FormField>
          <FormField as="custom" label={ar ? 'الاسم (عربي)' : 'Name (Arabic)'}>
            <input dir="rtl" className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
              value={form.name_ar} onChange={e => setForm(f => ({ ...f, name_ar: e.target.value }))} />
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField as="custom" label={ar ? 'نوع الحساب' : 'Calculation Type'} required>
            <select className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                value={form.calc_type} onChange={e => setForm(f => ({ ...f, calc_type: e.target.value as CalcType }))}>
                <option value="percentage">{ar ? 'نسبة مئوية' : 'Percentage'}</option>
                <option value="fixed_per_unit">{ar ? 'ثابت لكل وحدة' : 'Fixed per unit'}</option>
                <option value="tiered">{ar ? 'متدرج' : 'Tiered'}</option>
              </select>
            </FormField>
            <FormField as="custom" label={ar ? 'يُطبق على' : 'Applies To'} required>
            <select className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                value={form.applies_to} onChange={e => setForm(f => ({ ...f, applies_to: e.target.value as AppliesTo }))}>
                <option value="net_sales">{ar ? 'صافي المبيعات' : 'Net Sales'}</option>
                <option value="gross_profit">{ar ? 'الربح الإجمالي' : 'Gross Profit'}</option>
                <option value="units_sold">{ar ? 'الوحدات المباعة' : 'Units Sold'}</option>
              </select>
            </FormField>
          </div>

          {form.calc_type !== 'tiered' && (
            <FormField as="custom" label={ar ? 'المعدل الأساسي (%)' : 'Base Rate (%)'} required>
            <input type="number" min="0" max="100" step="0.01"
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                value={form.base_rate} onChange={e => setForm(f => ({ ...f, base_rate: e.target.value }))}
                placeholder="3.00" />
              <p className="text-xs text-erp-muted mt-1">{ar ? 'مثال: 3 = 3٪' : 'e.g. 3 = 3%'}</p>
            </FormField>
          )}

          {form.calc_type === 'tiered' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-erp-text">{ar ? 'الشرائح' : 'Tiers'}</p>
                <button onClick={() => setTiers(t => [...t, { min_amount: '', max_amount: '', rate: '', sort_order: t.length + 1 }])}
                  className="text-xs text-erp-primary hover:underline">{ar ? '+ إضافة شريحة' : '+ Add tier'}</button>
              </div>
              {tiers.map((tier, i) => (
                <div key={i} className="grid grid-cols-3 gap-2 items-end">
                  <FormField as="custom" label={ar ? 'من' : 'From'}>
            <input type="number" className="w-full border border-erp-border rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-erp-primary"
                      value={tier.min_amount} onChange={e => setTiers(t => t.map((x, j) => j === i ? { ...x, min_amount: e.target.value } : x))} />
                  </FormField>
                  <FormField as="custom" label={ar ? 'إلى' : 'To'}>
            <input type="number" className="w-full border border-erp-border rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-erp-primary"
                      placeholder="∞" value={tier.max_amount} onChange={e => setTiers(t => t.map((x, j) => j === i ? { ...x, max_amount: e.target.value } : x))} />
                  </FormField>
                  <FormField as="custom" label={ar ? 'نسبة (%)' : 'Rate (%)'}>
            <input type="number" step="0.01" className="w-full border border-erp-border rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-erp-primary"
                      value={tier.rate} onChange={e => setTiers(t => t.map((x, j) => j === i ? { ...x, rate: e.target.value } : x))} />
                  </FormField>
                </div>
              ))}
            </div>
          )}

          <FormField as="custom" label={ar ? 'الحالة' : 'Status'}>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="rounded" checked={form.is_active} onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))} />
              <span className="text-sm text-erp-text">{ar ? 'نشطة' : 'Active'}</span>
            </label>
          </FormField>

          <button onClick={handleSave} disabled={saving || !form.name}
            className="w-full bg-erp-primary hover:bg-erp-primary-hover text-white py-2.5 rounded-lg font-medium transition-colors disabled:opacity-50">
            {saving ? (ar ? 'جارٍ الحفظ...' : 'Saving...') : (ar ? 'حفظ' : 'Save')}
          </button>
        </div>
      </Drawer>
    </Shell>
  );
}
