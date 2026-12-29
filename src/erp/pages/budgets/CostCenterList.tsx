import { supabase } from '../../lib/supabase';
import { Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { useEffect, useState } from 'react';
import { Shell } from '../../components/layout/Shell';
import { DataTable } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { FormField } from '../../components/ui/FormField';
import { useLang } from '../../contexts/LangContext';
import { fetchCostCenters, createCostCenter, updateCostCenter, type CostCenter } from '../../api/budgets';
import { Plus, Edit } from 'lucide-react';

export function CostCenterList() {
  const { lang, isAr } = useLang();
  const [items, setItems] = useState<CostCenter[]>([]);
  const {hasPermission}=useAuth();
  const [deleteId,setDeleteId]=useState<string|null>(null);
  const [deleting,setDeleting]=useState(false);
  const canDelete=hasPermission('finance','create');
  const handleDelete=async()=>{
    if(!deleteId||!canDelete)return;
    setDeleting(true);
    try {
      const {error}=await supabase.rpc('erp_delete_unused_master',{p_kind:'cost_centers',p_id:deleteId});
      if(error)throw error;
      setItems(p=>p.filter(r=>r.id!==deleteId));
      setDeleteId(null);
    } catch(e) {
      setError(isAr?'تعذر الحذف؛ تأكد أن السجل غير مرتبط بأي معاملات.':'Cannot delete; ensure the record is not linked to transactions.');
      setDeleteId(null);
    } finally {setDeleting(false);}
  };
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<CostCenter | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    code: '', name: '', name_ar: '', parent_id: '', is_active: true, notes: '',
  });

  useEffect(() => {
    fetchCostCenters()
      .then(setItems).catch(e=>setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({ code: '', name: '', name_ar: '', parent_id: '', is_active: true, notes: '' });
    setError(null);
    setModal(true);
  };

  const openEdit = (cc: CostCenter) => {
    setEditing(cc);
    setForm({
      code: cc.code, name: cc.name, name_ar: cc.name_ar ?? '',
      parent_id: cc.parent_id ?? '', is_active: cc.is_active, notes: cc.notes ?? '',
    });
    setError(null);
    setModal(true);
  };

  const handleSave = async () => {
    if (!form.code.trim() || !form.name.trim()) {
      setError(isAr ? 'الرمز والاسم مطلوبان' : 'Code and name are required');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        name_ar: form.name_ar.trim() || null,
        parent_id: form.parent_id || null,
        is_active: form.is_active,
        notes: form.notes.trim() || null,
      };
      if (editing) {
        await updateCostCenter(editing.id, payload);
        setItems(prev => prev.map(c => c.id === editing.id ? { ...c, ...payload } : c));
      } else {
        const created = await createCostCenter(payload as any);
        setItems(prev => [...prev, created]);
      }
      setModal(false);
    } catch (e: any) {
      setError(e.message ?? 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const parentOptions = items.filter(c => !editing || c.id !== editing.id);

  const columns = [
    { key: 'code', header: isAr ? 'الرمز' : 'Code',
      render: (r: CostCenter) => <span className="font-mono text-sm font-medium">{r.code}</span> },
    { key: 'name', header: isAr ? 'الاسم' : 'Name',
      render: (r: CostCenter) => (
        <div>
          <div className="font-medium">{r.name}</div>
          {r.name_ar && <div className="text-xs text-erp-muted" dir="rtl">{r.name_ar}</div>}
        </div>
      ) },
    { key: 'parent', header: isAr ? 'الأصل' : 'Parent',
      render: (r: CostCenter) => {
        const parent = items.find(c => c.id === r.parent_id);
        return parent ? <span className="text-sm text-erp-muted">{parent.code} — {parent.name}</span> : null;
      } },
    { key: 'status', header: isAr ? 'الحالة' : 'Status',
      render: (r: CostCenter) => (
        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
          r.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
        }`}>
          {r.is_active ? (isAr ? 'نشط' : 'Active') : (isAr ? 'غير نشط' : 'Inactive')}
        </span>
      ) },
    { key: 'actions', header: '',
      render: (r: CostCenter) => (
        <div className="flex gap-2 justify-end">
        <button onClick={() => openEdit(r)} className="p-1 hover:text-erp-primary text-erp-muted transition-colors">
          <Edit size={15} />
        </button>
        {canDelete&&<button onClick={e=>{e.stopPropagation();setDeleteId(r.id);}} className="p-1 text-red-600" title={isAr?'حذف':'Delete'} aria-label={isAr?'حذف':'Delete'}><Trash2 size={15}/></button>}
        </div>
      ) },
  ];

  return (
    <Shell title={isAr ? 'مراكز التكلفة' : 'Cost Centers'}>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-erp-text">
            {isAr ? 'مراكز التكلفة' : 'Cost Centers'}
          </h1>
          <button
            onClick={openCreate}
            className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            <Plus size={16} />
            {isAr ? 'إضافة مركز' : 'Add Center'}
          </button>
        </div>

        {error&&!modal&&<p role="alert" className="text-red-700 text-sm">{error}</p>}
        <div className="bg-white rounded-xl border border-erp-border">
          <DataTable
            columns={columns}
            data={items}
            loading={loading}
            keyField="id"
            lang={lang}
            defaultPageSize={25}
            emptyMessage={isAr ? 'لا توجد مراكز تكلفة' : 'No cost centers found'}
          />
        </div>
      </div>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={editing
          ? (isAr ? 'تعديل مركز التكلفة' : 'Edit Cost Center')
          : (isAr ? 'مركز تكلفة جديد' : 'New Cost Center')}
      >
        <div className="space-y-4 p-6">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded text-sm">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <FormField as="custom" label={isAr ? 'الرمز' : 'Code'} required>
              <input
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-erp-primary uppercase"
                value={form.code}
                onChange={e => setForm(f => ({ ...f, code: e.target.value.toUpperCase() }))}
                placeholder="ADM"
                maxLength={10}
              />
            </FormField>
            <FormField as="custom" label={isAr ? 'الحالة' : 'Status'}>
              <select
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                value={form.is_active ? 'active' : 'inactive'}
                onChange={e => setForm(f => ({ ...f, is_active: e.target.value === 'active' }))}
              >
                <option value="active">{isAr ? 'نشط' : 'Active'}</option>
                <option value="inactive">{isAr ? 'غير نشط' : 'Inactive'}</option>
              </select>
            </FormField>
          </div>

          <FormField as="custom" label={isAr ? 'الاسم (إنجليزي)' : 'Name (English)'} required>
            <input
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
              value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              placeholder="Administration"
            />
          </FormField>

          <FormField as="custom" label={isAr ? 'الاسم (عربي)' : 'Name (Arabic)'}>
            <input
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
              dir="rtl"
              value={form.name_ar}
              onChange={e => setForm(f => ({ ...f, name_ar: e.target.value }))}
              placeholder="الإدارة"
            />
          </FormField>

          <FormField as="custom" label={isAr ? 'المركز الأصلي' : 'Parent Center'}>
            <select
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
              value={form.parent_id}
              onChange={e => setForm(f => ({ ...f, parent_id: e.target.value }))}
            >
              <option value="">{isAr ? '— بدون أصل —' : '— None —'}</option>
              {parentOptions.map(p => (
                <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
              ))}
            </select>
          </FormField>

          <FormField as="custom" label={isAr ? 'ملاحظات' : 'Notes'}>
            <textarea
              rows={2}
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary resize-none"
              value={form.notes}
              onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
            />
          </FormField>

          <div className="flex justify-end gap-3 pt-2">
            <button
              onClick={() => setModal(false)}
              className="px-4 py-2 border border-erp-border rounded-lg text-sm text-erp-text hover:bg-gray-50 transition-colors"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-2 bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-50 flex items-center gap-2"
            >
              {saving && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
              {isAr ? 'حفظ' : 'Save'}
            </button>
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={!!deleteId} onClose={()=>setDeleteId(null)} onConfirm={handleDelete} loading={deleting} title={isAr?'حذف السجل':'Delete record'} message={isAr?'سيتم حذف السجل فقط إذا لم يرتبط بأي معاملات.':'Only unused records can be deleted.'}/>
    </Shell>
  );
}
