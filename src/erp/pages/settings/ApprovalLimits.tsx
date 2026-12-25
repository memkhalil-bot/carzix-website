import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { FormField } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchFinancialLimits, upsertFinancialLimit, deleteFinancialLimit, fetchAllEmployees } from '../../api/employees';
import type { FinancialLimit } from '../../api/types';
import { fmtQAR } from '../../lib/format';

const CATEGORIES = ['expense', 'purchase_order', 'sales_discount', 'credit_note', 'payment'];

export function ApprovalLimits() {
  const { lang } = useLang();
  const [rows, setRows] = useState<FinancialLimit[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<FinancialLimit | null>(null);
  const [form, setForm] = useState({ employee_id: '', category: '', max_amount_qar: '', requires_approval_above: '' });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([fetchFinancialLimits(), fetchAllEmployees()])
      .then(([fl, emp]) => { setRows(fl); setEmployees(emp); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const handleSave = async () => {
    if (!form.employee_id || !form.category || !form.max_amount_qar) return;
    setSaving(true);
    try {
      await upsertFinancialLimit({
        employee_id: form.employee_id,
        category: form.category,
        max_amount_qar: parseFloat(form.max_amount_qar),
        requires_approval_above: form.requires_approval_above ? parseFloat(form.requires_approval_above) : null,
      });
      setAddOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try { await deleteFinancialLimit(deleteTarget.employee_id, deleteTarget.category); setDeleteTarget(null); load(); }
    catch (e: any) { setMsg(e.message); }
  };

  const columns: Column<FinancialLimit>[] = [
    { key: 'employee_id', header: lang === 'ar' ? 'الموظف' : 'Employee', render: r => { const e = employees.find(e => e.id === r.employee_id); return e?.full_name || r.employee_id; } },
    { key: 'category', header: lang === 'ar' ? 'الفئة' : 'Category', render: r => <code className="text-xs bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded">{r.category}</code> },
    { key: 'max_amount_qar', header: lang === 'ar' ? 'الحد الأقصى' : 'Max Amount', align: 'right', render: r => fmtQAR(r.max_amount_qar) },
    { key: 'requires_approval_above', header: lang === 'ar' ? 'يتطلب موافقة فوق' : 'Needs Approval Above', align: 'right', render: r => r.requires_approval_above ? fmtQAR(r.requires_approval_above) : '—' },
    { key: 'id', header: '', render: r => (
      <button onClick={e => { e.stopPropagation(); setDeleteTarget(r); }} className="text-gray-400 hover:text-red-500"><Trash2 size={14} /></button>
    ) },
  ];

  return (
    <Shell title={lang === 'ar' ? 'حدود الموافقة المالية' : 'Financial Approval Limits'}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-3 text-xs text-blue-700 dark:text-blue-300">
          {lang === 'ar' ? 'تُحدد هذه الإعدادات الحدود القصوى لكل موظف بحسب الفئة.' : 'These limits define per-employee approval thresholds by transaction category.'}
        </div>
        <div className="flex justify-end">
          <button onClick={() => { setForm({ employee_id: '', category: '', max_amount_qar: '', requires_approval_above: '' }); setAddOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {lang === 'ar' ? 'إضافة حد' : 'Add Limit'}
          </button>
        </div>
        <DataTable data={rows as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} defaultPageSize={25} lang={lang} />
      </div>

      <ConfirmDialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={handleDelete}
        title={lang === 'ar' ? 'حذف الحد' : 'Remove Limit'}
        message={lang === 'ar' ? 'هل تريد حذف هذا الحد المالي؟' : 'Remove this financial limit?'} />

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title={lang === 'ar' ? 'إضافة حد مالي' : 'Add Financial Limit'} size="sm"
        footer={<>
          <button onClick={() => setAddOpen(false)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleSave} disabled={saving} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : t('common.save', lang)}</button>
        </>}>
        <div className="space-y-3">
          <FormField as="select" label={lang === 'ar' ? 'الموظف' : 'Employee'} required value={form.employee_id} onChange={e => setForm(p => ({ ...p, employee_id: e.target.value }))}>
            <option value="">—</option>
            {employees.map(e => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </FormField>
          <FormField as="select" label={lang === 'ar' ? 'الفئة' : 'Category'} required value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value }))}>
            <option value="">—</option>
            {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </FormField>
          <FormField label={lang === 'ar' ? 'الحد الأقصى (ريال)' : 'Max Amount (QAR)'} type="number" min="0" step="0.01" required value={form.max_amount_qar} onChange={e => setForm(p => ({ ...p, max_amount_qar: e.target.value }))} />
          <FormField label={lang === 'ar' ? 'يتطلب موافقة فوق (ريال، اختياري)' : 'Needs Approval Above (QAR, optional)'} type="number" min="0" step="0.01" value={form.requires_approval_above} onChange={e => setForm(p => ({ ...p, requires_approval_above: e.target.value }))} />
        </div>
      </Modal>
    </Shell>
  );
}
