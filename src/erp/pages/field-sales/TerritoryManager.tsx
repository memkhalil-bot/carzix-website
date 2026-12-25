import { useEffect, useState } from 'react';
import { Plus, Edit2, MapPin } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { EmptyState } from '../../components/ui/EmptyState';
import { useLang } from '../../contexts/LangContext';
import { supabase } from '../../lib/supabase';

interface Territory {
  id: string;
  name: string;
  name_ar: string | null;
  code: string;
  description: string | null;
  is_active: boolean;
  rep_count: number;
}

export function TerritoryManager() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [rows, setRows]           = useState<Territory[]>([]);
  const [loading, setLoading]     = useState(true);
  const [msg, setMsg]             = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing]     = useState<Territory | null>(null);
  const [saving, setSaving]       = useState(false);

  const blankForm = { name: '', name_ar: '', code: '', description: '', is_active: true };
  const [form, setForm] = useState(blankForm);

  const load = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('territories')
        .select('id, name, name_ar, code, description, is_active, rep_territories(id)')
        .order('name');
      if (error) { setMsg(error.message); return; }
      setRows((data ?? []).map((t: any) => ({
        ...t,
        rep_count: (t.rep_territories ?? []).length,
      })));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const openCreate = () => { setEditing(null); setForm(blankForm); setDrawerOpen(true); };
  const openEdit = (t: Territory) => {
    setEditing(t);
    setForm({ name: t.name, name_ar: t.name_ar ?? '', code: t.code, description: t.description ?? '', is_active: t.is_active });
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    if (!form.name || !form.code) return;
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        name_ar: form.name_ar || null,
        code: form.code.toUpperCase(),
        description: form.description || null,
        is_active: form.is_active,
      };
      let error;
      if (editing) {
        ({ error } = await supabase.from('territories').update(payload).eq('id', editing.id));
      } else {
        ({ error } = await supabase.from('territories').insert(payload));
      }
      if (error) throw error;
      setMsg(editing ? (ar ? 'تم التحديث' : 'Updated') : (ar ? 'تمت الإضافة' : 'Created'));
      setDrawerOpen(false);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<Territory>[] = [
    { key: 'code', header: ar ? 'الرمز' : 'Code', render: r => <span className="font-mono text-xs font-medium">{r.code}</span> },
    { key: 'name', header: ar ? 'المنطقة' : 'Territory', render: r => <span className="font-medium">{ar ? (r.name_ar || r.name) : r.name}</span> },
    { key: 'description', header: ar ? 'الوصف' : 'Description', render: r => <span className="text-sm text-erp-muted truncate">{r.description || '—'}</span> },
    { key: 'rep_count', header: ar ? 'عدد المندوبين' : 'Reps', align: 'end', render: r => <span className="tabular-nums">{r.rep_count}</span> },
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
    <Shell title={ar ? 'إدارة المناطق' : 'Territory Manager'}>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h1 className="text-2xl font-bold text-erp-text">{ar ? 'إدارة المناطق' : 'Territory Manager'}</h1>
          <button onClick={openCreate} className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
            <Plus size={16} />
            {ar ? 'إضافة منطقة' : 'Add Territory'}
          </button>
        </div>

        {msg && <div className="bg-green-50 border border-green-200 text-green-700 rounded-lg px-4 py-3 text-sm">{msg}</div>}

        <div className="bg-white rounded-xl border border-erp-border">
          {!loading && rows.length === 0 ? (
            <EmptyState
              icon={MapPin}
              title={ar ? 'لا توجد مناطق' : 'No territories'}
              description={ar ? 'أضف منطقة مبيعات جديدة' : 'Add your first sales territory'}
              action={
                <button onClick={openCreate} className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
                  {ar ? 'إضافة منطقة' : 'Add Territory'}
                </button>
              }
            />
          ) : (
            <DataTable keyField="id" columns={columns} data={rows} loading={loading} emptyMessage={ar ? 'لا توجد مناطق' : 'No territories'} />
          )}
        </div>
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing ? (ar ? 'تعديل المنطقة' : 'Edit Territory') : (ar ? 'منطقة جديدة' : 'New Territory')}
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
          <FormField as="custom" label={ar ? 'الرمز' : 'Code'} required>
            <input className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-erp-primary"
              value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value.toUpperCase() }))} placeholder="e.g. DOHA-N" />
          </FormField>
          <FormField as="custom" label={ar ? 'الوصف' : 'Description'}>
            <textarea rows={3} className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary resize-none"
              value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          </FormField>
          <FormField as="custom" label={ar ? 'الحالة' : 'Status'}>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="rounded" checked={form.is_active} onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))} />
              <span className="text-sm text-erp-text">{ar ? 'نشطة' : 'Active'}</span>
            </label>
          </FormField>
          <button onClick={handleSave} disabled={saving || !form.name || !form.code}
            className="w-full bg-erp-primary hover:bg-erp-primary-hover text-white py-2.5 rounded-lg font-medium transition-colors disabled:opacity-50">
            {saving ? (ar ? 'جارٍ الحفظ...' : 'Saving...') : (ar ? 'حفظ' : 'Save')}
          </button>
        </div>
      </Drawer>
    </Shell>
  );
}
