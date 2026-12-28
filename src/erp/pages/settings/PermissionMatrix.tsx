import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { FormField } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchPermissionCatalog, fetchPermissionOverrides, upsertPermissionOverride, deletePermissionOverride, fetchAllEmployees } from '../../api/employees';
import type { PermissionOverride } from '../../api/types';

export function PermissionMatrix() {
  const { lang } = useLang();
  const { employee, hasPermission } = useAuth();
  const canEdit = hasPermission("settings","edit") && hasPermission("employees","edit");
  const [permissionKeys, setPermissionKeys] = useState<string[]>([]);
  const [rows, setRows] = useState<PermissionOverride[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PermissionOverride | null>(null);
  const [form, setForm] = useState({ employee_id: '', permission_key: '', is_granted: 'true' });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const canTarget = (id: string) => { const e = employees.find(e => e.id === id); return canEdit && !!e && id !== employee?.id && !e.roles?.includes("owner") && (employee?.roles.includes("owner") || !e.roles?.includes("admin")); };
  const load = () => {
    setLoading(true);
    Promise.all([fetchPermissionOverrides(), fetchAllEmployees(), fetchPermissionCatalog()])
      .then(([po, emp, keys]) => { setRows(po); setEmployees(emp); setPermissionKeys(keys); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const handleSave = async () => {
    if (!canTarget(form.employee_id) || !permissionKeys.includes(form.permission_key)) return;
    setSaving(true);
    try {
      await upsertPermissionOverride({ employee_id: form.employee_id, permission_key: form.permission_key, is_granted: form.is_granted === 'true' });
      setAddOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !canTarget(deleteTarget.employee_id)) return;
    try { await deletePermissionOverride(deleteTarget.employee_id, `${deleteTarget.resource}.${deleteTarget.action}`); setDeleteTarget(null); load(); }
    catch (e: any) { setMsg(e.message); }
  };

  const columns: Column<PermissionOverride>[] = [
    { key: 'employee_id', header: lang === 'ar' ? 'الموظف' : 'Employee', render: r => { const e = employees.find(e => e.id === r.employee_id); return e?.full_name || r.employee_id; } },
    { key: 'resource', header: lang === 'ar' ? 'الصلاحية' : 'Permission', render: r => <code className="text-xs bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded">{`${r.resource}.${r.action}`}</code> },
    { key: 'is_granted', header: lang === 'ar' ? 'النوع' : 'Type', render: r => (
      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${r.is_granted ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300'}`}>
        {r.is_granted ? (lang === 'ar' ? 'منح' : 'Grant') : (lang === 'ar' ? 'منع' : 'Deny')}
      </span>
    ) },
    { key: 'id', header: '', render: r => (
      <button disabled={!canTarget(r.employee_id)} onClick={e => { e.stopPropagation(); setDeleteTarget(r); }} className="text-gray-400 hover:text-red-500"><Trash2 size={14} /></button>
    ) },
  ];

  return (
    <Shell title={lang === 'ar' ? 'صلاحيات الموظفين' : 'Permission Overrides'}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-3 text-xs text-blue-700 dark:text-blue-300">
          {lang === 'ar' ? 'تتجاوز هذه الإعدادات الصلاحيات المحددة للدور. المنع يتجاوز المنح دائماً.' : 'These overrides take precedence over role-based permissions. Deny always beats Grant.'}
        </div>
        <div className="flex justify-end">
          <button disabled={!canEdit || loading || !permissionKeys.length} onClick={() => { setForm({ employee_id: '', permission_key: '', is_granted: 'true' }); setAddOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {lang === 'ar' ? 'إضافة استثناء' : 'Add Override'}
          </button>
        </div>
        <DataTable data={rows as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} defaultPageSize={25} lang={lang} />
      </div>

      <ConfirmDialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={handleDelete}
        title={lang === 'ar' ? 'حذف الاستثناء' : 'Remove Override'}
        message={lang === 'ar' ? `هل تريد حذف الاستثناء "${deleteTarget?.resource ?? ''}.${deleteTarget?.action ?? ''}"؟` : `Remove override "${deleteTarget?.resource ?? ''}.${deleteTarget?.action ?? ''}"?`} />

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title={lang === 'ar' ? 'إضافة استثناء' : 'Add Permission Override'} size="sm"
        footer={<>
          <button onClick={() => setAddOpen(false)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleSave} disabled={saving} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : t('common.save', lang)}</button>
        </>}>
        <div className="space-y-3">
          <FormField as="select" label={lang === 'ar' ? 'الموظف' : 'Employee'} required value={form.employee_id} onChange={e => setForm(p => ({ ...p, employee_id: e.target.value }))}>
            <option value="">—</option>
            {employees.filter(e => canTarget(e.id)).map(e => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </FormField>
          <FormField as="select" label={lang === 'ar' ? 'الصلاحية' : 'Permission'} required value={form.permission_key} onChange={e => setForm(p => ({ ...p, permission_key: e.target.value }))}>
            <option value="">—</option>
            {permissionKeys.map(k => <option key={k} value={k}>{k}</option>)}
          </FormField>
          <FormField as="select" label={lang === 'ar' ? 'النوع' : 'Type'} value={form.is_granted} onChange={e => setForm(p => ({ ...p, is_granted: e.target.value }))}>
            <option value="true">{lang === 'ar' ? 'منح' : 'Grant'}</option>
            <option value="false">{lang === 'ar' ? 'منع' : 'Deny'}</option>
          </FormField>
        </div>
      </Modal>
    </Shell>
  );
}
