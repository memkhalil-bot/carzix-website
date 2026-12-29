import { Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { useEffect, useState } from 'react';
import { Plus, Pencil, Warehouse } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { EmptyState } from '../../components/ui/EmptyState';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../contexts/LangContext';

interface WarehouseRow {
  id: string;
  code: string;
  name: string;
  name_ar: string | null;
  address: string | null;
  is_active: boolean;
  created_at: string;
}

const EMPTY_FORM = { code: '', name: '', name_ar: '', address: '', is_active: true };

export function WarehouseList() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [rows, setRows] = useState<WarehouseRow[]>([]);
  const {hasPermission}=useAuth();
  const [deleteId,setDeleteId]=useState<string|null>(null);
  const [deleting,setDeleting]=useState(false);
  const canDelete=hasPermission('settings','edit');
  const handleDelete=async()=>{
    if(!deleteId||!canDelete)return;
    setDeleting(true);
    try {
      const {error}=await supabase.rpc('erp_delete_unused_master',{p_kind:'warehouses',p_id:deleteId});
      if(error)throw error;
      setRows(p=>p.filter(r=>r.id!==deleteId));
      setDeleteId(null);
    } catch(e) {
      setMsg(ar?'تعذر الحذف؛ تأكد أن السجل غير مرتبط بأي معاملات.':'Cannot delete; ensure the record is not linked to transactions.');
      setDeleteId(null);
    } finally {setDeleting(false);}
  };
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<WarehouseRow | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    supabase.from('warehouses').select('*').order('created_at')
      .then(({ data, error }) => {
        setLoading(false);
        if (error) setMsg(error.message);
        else setRows(data ?? []);
      });
  };
  useEffect(load, []);

  const openAdd = () => { setEditing(null); setForm({ ...EMPTY_FORM }); setMsg(''); setDrawerOpen(true); };
  const openEdit = (row: WarehouseRow) => {
    setEditing(row);
    setForm({ code: row.code, name: row.name, name_ar: row.name_ar ?? '', address: row.address ?? '', is_active: row.is_active });
    setMsg('');
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    if (!form.code.trim() || !form.name.trim()) { setMsg(ar ? 'الكود والاسم مطلوبان' : 'Code and name are required'); return; }
    setSaving(true);
    setMsg('');
    try {
      const payload = { code: form.code.trim().toUpperCase(), name: form.name.trim(), name_ar: form.name_ar.trim() || null, address: form.address.trim() || null, is_active: form.is_active };
      const { error } = editing
        ? await supabase.from('warehouses').update(payload).eq('id', editing.id)
        : await supabase.from('warehouses').insert(payload);
      if (error) throw error;
      setDrawerOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const columns: Column<WarehouseRow>[] = [
    { key: 'code', header: ar ? 'الكود' : 'Code', render: r => <span className="font-mono text-xs">{r.code}</span> },
    { key: 'name', header: ar ? 'الاسم' : 'Name', render: r => ar ? (r.name_ar || r.name) : r.name },
    { key: 'address', header: ar ? 'العنوان' : 'Address', render: r => r.address ?? '—' },
    { key: 'is_active', header: ar ? 'الحالة' : 'Status', render: r => <StatusPill status={r.is_active ? 'active' : 'inactive'} lang={lang} /> },
    {
      key: 'actions', header: '', render: r => (
        <div className="flex gap-2 justify-end">
        <button onClick={e => { e.stopPropagation(); openEdit(r); }} className="p-1 hover:text-erp-primary text-erp-muted transition-colors" aria-label="edit">
          <Pencil size={14} />
        </button>
        {canDelete&&<button onClick={e=>{e.stopPropagation();setDeleteId(r.id);}} className="p-1 text-red-600" title={ar?'حذف':'Delete'} aria-label={ar?'حذف':'Delete'}><Trash2 size={15}/></button>}
        </div>
      ),
    },
  ];

  return (
    <Shell title={ar ? 'إدارة المستودعات' : 'Warehouses'}>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-erp-text">{ar ? 'إدارة المستودعات' : 'Warehouses'}</h1>
          <button onClick={openAdd} className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
            <Plus size={16} /> {ar ? 'مستودع جديد' : 'New Warehouse'}
          </button>
        </div>

        {msg && <p className="text-sm text-red-600 bg-red-50 rounded-lg p-3">{msg}</p>}

        <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
          {rows.length === 0 && !loading ? (
            <EmptyState
              icon={Warehouse}
              title={ar ? 'لا توجد مستودعات' : 'No warehouses'}
              description={ar ? 'ابدأ بإنشاء مستودع جديد' : 'Create your first warehouse'}
              action={
                <button onClick={openAdd} className="bg-erp-primary text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-erp-primary-hover transition-colors">
                  {ar ? 'إضافة مستودع' : 'Add Warehouse'}
                </button>
              }
            />
          ) : (
            <DataTable columns={columns} data={rows} loading={loading} keyField="id" emptyMessage={ar ? 'لا توجد مستودعات' : 'No warehouses'} lang={lang} onRowClick={openEdit} />
          )}
        </div>

        <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={editing ? (ar ? 'تعديل مستودع' : 'Edit Warehouse') : (ar ? 'مستودع جديد' : 'New Warehouse')}>
          <div className="space-y-4 p-4">
            {msg && <p className="text-sm text-red-600 bg-red-50 rounded-lg p-3">{msg}</p>}
            <div className="grid grid-cols-2 gap-3">
              <FormField label={ar ? 'الكود' : 'Code'} required value={form.code} onChange={e => setForm(p => ({ ...p, code: e.target.value.toUpperCase() }))} placeholder="e.g. MAIN" />
              <FormField label={ar ? 'الاسم (English)' : 'Name (English)'} required value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} />
            </div>
            <FormField label={ar ? 'الاسم (عربي)' : 'Name (Arabic)'} value={form.name_ar} onChange={e => setForm(p => ({ ...p, name_ar: e.target.value }))} />
            <FormField label={ar ? 'العنوان' : 'Address'} value={form.address} onChange={e => setForm(p => ({ ...p, address: e.target.value }))} />
            <div className="flex items-center gap-3">
              <input type="checkbox" id="wh-active" checked={form.is_active} onChange={e => setForm(p => ({ ...p, is_active: e.target.checked }))} className="w-4 h-4 accent-erp-primary" />
              <label htmlFor="wh-active" className="text-sm text-erp-text">{ar ? 'نشط' : 'Active'}</label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-erp-border rounded-lg text-erp-text hover:bg-gray-50 transition-colors">{ar ? 'إلغاء' : 'Cancel'}</button>
              <button onClick={handleSave} disabled={saving} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium transition-colors disabled:opacity-50">
                {saving ? (ar ? 'جاري الحفظ...' : 'Saving...') : (ar ? 'حفظ' : 'Save')}
              </button>
            </div>
          </div>
        </Drawer>
      </div>
      <ConfirmDialog open={!!deleteId} onClose={()=>setDeleteId(null)} onConfirm={handleDelete} loading={deleting} title={ar?'حذف السجل':'Delete record'} message={ar?'سيتم حذف السجل فقط إذا لم يرتبط بأي معاملات.':'Only unused records can be deleted.'}/>
    </Shell>
  );
}
