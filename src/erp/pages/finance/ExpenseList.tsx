import { useEffect, useState } from 'react';
import { Plus, CheckCircle } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchExpenseCategories, fetchExpenses, createExpense, approveExpense } from '../../api/finance';
import type { Expense } from '../../api/types';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';

export function ExpenseList() {
  const { lang } = useLang();
  const [rows, setRows] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState({ category_id: '', amount_qar: '', description: '', expense_date: todayISO(), receipt_reference: '' });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([fetchExpenseCategories(), fetchExpenses()])
      .then(([cats, exp]) => { setCategories(cats); setRows(exp); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    const matchSearch = !q || r.description?.toLowerCase().includes(q) || r.reference?.toLowerCase().includes(q);
    const matchCat = !categoryFilter || r.category_id === categoryFilter;
    return matchSearch && matchCat;
  });

  const handleCreate = async () => {
    if (!form.category_id || !form.amount_qar) return;
    setSaving(true);
    try {
      await createExpense({ category_id: form.category_id, amount: parseFloat(form.amount_qar), description: form.description, expense_date: form.expense_date, reference: form.receipt_reference || undefined });
      setDrawerOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleApprove = async (id: string) => {
    try { await approveExpense(id); load(); }
    catch (e: any) { setMsg(e.message); }
  };

  const columns: Column<Expense>[] = [
    { key: 'expense_date', header: t('finance.date', lang), render: r => fmtDate(r.expense_date), sortable: true },
    { key: 'category_id', header: t('finance.category', lang), render: r => { const c = categories.find(c => c.id === r.category_id); return lang === 'ar' ? c?.name_ar || c?.name || '—' : c?.name || '—'; } },
    { key: 'description', header: t('common.description', lang) },
    { key: 'reference', header: t('common.reference', lang), render: r => r.reference || '—' },
    { key: 'amount_qar', header: lang === 'ar' ? 'المبلغ' : 'Amount', align: 'right', sortable: true, render: r => fmtQAR(r.amount_qar) },
    { key: 'status', header: t('common.status', lang), render: r => <StatusPill status={r.status || 'pending'} label={r.status || 'pending'} /> },
    { key: 'id', header: t('common.actions', lang), render: r => r.status === 'pending' ? (
      <button onClick={e => { e.stopPropagation(); handleApprove(r.id); }} className="inline-flex items-center gap-1 text-xs text-green-600 hover:underline">
        <CheckCircle size={12} />{lang === 'ar' ? 'اعتماد' : 'Approve'}
      </button>
    ) : null },
  ];

  return (
    <Shell title={t('finance.expenses', lang)}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex gap-3 items-center justify-between">
          <div className="flex gap-2 flex-1">
            <SearchBar value={search} onChange={setSearch} />
            <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-erp-border dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-700 dark:text-gray-200">
              <option value="">{lang === 'ar' ? 'جميع الفئات' : 'All Categories'}</option>
              {categories.map(c => <option key={c.id} value={c.id}>{lang === 'ar' ? c.name_ar || c.name : c.name}</option>)}
            </select>
          </div>
          <button onClick={() => { setForm({ category_id: '', amount_qar: '', description: '', expense_date: todayISO(), receipt_reference: '' }); setDrawerOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {lang === 'ar' ? 'إضافة مصروف' : 'Add Expense'}
          </button>
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="expenses" lang={lang} />
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={lang === 'ar' ? 'إضافة مصروف' : 'Add Expense'}
        footer={<>
          <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleCreate} disabled={saving} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : t('common.save', lang)}</button>
        </>}>
        <div className="space-y-4">
          <FormField as="select" label={t('finance.category', lang)} required value={form.category_id} onChange={e => setForm(p => ({ ...p, category_id: e.target.value }))}>
            <option value="">—</option>
            {categories.map(c => <option key={c.id} value={c.id}>{lang === 'ar' ? c.name_ar || c.name : c.name}</option>)}
          </FormField>
          <FormField label={lang === 'ar' ? 'المبلغ (ريال)' : 'Amount (QAR)'} type="number" min="0" step="0.01" required value={form.amount_qar} onChange={e => setForm(p => ({ ...p, amount_qar: e.target.value }))} />
          <FormField label={t('common.description', lang)} required value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} />
          <FormField label={t('finance.date', lang)} type="date" value={form.expense_date} onChange={e => setForm(p => ({ ...p, expense_date: e.target.value }))} />
          <FormField label={lang === 'ar' ? 'مرجع الإيصال' : 'Receipt Reference'} value={form.receipt_reference} onChange={e => setForm(p => ({ ...p, receipt_reference: e.target.value }))} />
        </div>
      </Drawer>
    </Shell>
  );
}
