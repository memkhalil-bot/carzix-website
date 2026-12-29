import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Plus, Paperclip, Pencil, Trash2 } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { FormField } from '../../components/ui/FormField';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchExpenseCategories, fetchExpenses, createExpense, fetchChartOfAccounts, uploadExpenseReceipt, validateExpenseReceipt, expenseError, editUnpostedExpense, deleteUnpostedExpense, isUnpostedExpenseEditable } from '../../api/finance';
import { fetchCostCenters } from '../../api/budgets';
import { fetchSuppliers } from '../../api/suppliers';
import type { Expense } from '../../api/types';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';

export function ExpenseList() {
  const [, navigate] = useLocation();
  const { lang } = useLang();
  const isAr = lang === 'ar';
  const { hasPermission } = useAuth();
  const [rows, setRows] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [costCenters, setCostCenters] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing,setEditing]=useState<Expense|null>(null);
  const [deleting,setDeleting]=useState<Expense|null>(null);
  const [form, setForm] = useState({ category_id: '', amount_qar: '', description: '', expense_date: todayISO(), receipt_reference: '', account_id: '', cost_center_id: '', supplier_id: '', currency: 'QAR' as 'QAR' | 'USD', method: '' as '' | 'cash' | 'bank_transfer' });
  const [receipt, setReceipt] = useState<File | null>(null);
  const [receiptPath, setReceiptPath] = useState<string | null>(null);
  const [requestId, setRequestId] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([fetchExpenseCategories(), fetchExpenses(), fetchChartOfAccounts(), fetchCostCenters().catch(() => []), fetchSuppliers().catch(() => [])])
      .then(([cats, exp, accts, ccs, sups]) => { setCategories(cats); setRows(exp); setAccounts(accts); setCostCenters(ccs); setSuppliers(sups); })
      .catch(e => setMsg(expenseError(e,isAr)))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    const matchSearch = !q || r.description?.toLowerCase().includes(q) || r.reference?.toLowerCase().includes(q);
    const matchCat = !categoryFilter || r.category_id === categoryFilter;
    const matchStatus = !statusFilter || r.status === statusFilter;
    const matchFrom = !dateFrom || r.expense_date >= dateFrom;
    const matchTo = !dateTo || r.expense_date <= dateTo;
    return matchSearch && matchCat && matchStatus && matchFrom && matchTo;
  });

  const openEdit=(row:Expense)=>{
    setEditing(row);setReceipt(null);setReceiptPath(null);setMsg('');
    setForm({category_id:row.category_id??'',amount_qar:String(row.amount),description:row.description,expense_date:row.expense_date,receipt_reference:row.reference??'',account_id:row.account_id??'',cost_center_id:row.cost_center_id??'',supplier_id:row.supplier_id??'',currency:row.currency==='USD'?'USD':'QAR',method:row.method==='cash'||row.method==='bank_transfer'?row.method:''});
    setDrawerOpen(true);
  };
  const handleDelete=async()=>{
    if(!deleting||saving)return;setSaving(true);setMsg('');
    try{await deleteUnpostedExpense(deleting.id);setDeleting(null);load();}catch(e){setMsg(expenseError(e,isAr));setDeleting(null);}finally{setSaving(false);}
  };
  const handleCreate = async () => {
    if (!form.category_id || !form.account_id || !form.description.trim() || !Number.isFinite(Number(form.amount_qar)) || Number(form.amount_qar) <= 0 || !form.expense_date || !form.method) {
      setMsg(expenseError(new Error('EXPENSE_INVALID'),isAr)); return;
    }
    setSaving(true);
    setMsg('');
    try {
      let path = receiptPath;
      if (receipt && !path) { path = await uploadExpenseReceipt(receipt); setReceiptPath(path); }
      if(editing){
        await editUnpostedExpense(editing.id,{category_id:form.category_id,account_id:form.account_id,cost_center_id:form.cost_center_id||undefined,supplier_id:form.supplier_id||undefined,amount:Number(form.amount_qar),method:form.method,expense_date:form.expense_date,description:form.description,reference:form.receipt_reference||undefined,receipt_object_path:path||undefined});
      }else await createExpense({
        request_id: requestId, currency: form.currency, method: form.method, receipt_object_path: path || undefined,
        category_id: form.category_id,
        amount: parseFloat(form.amount_qar),
        description: form.description,
        expense_date: form.expense_date,
        reference: form.receipt_reference || undefined,
        account_id: form.account_id,
        cost_center_id: form.cost_center_id || undefined,
        supplier_id: form.supplier_id || undefined,
      });
      setDrawerOpen(false);setEditing(null);
      load();
    } catch (e: unknown) { setMsg(expenseError(e,isAr)); }
    finally { setSaving(false); }
  };

  const columns: Column<Expense>[] = [
    { key: 'expense_date', header: t('finance.date', lang), render: r => fmtDate(r.expense_date), sortable: true },
    { key: 'category_id', header: t('finance.category', lang), render: r => { const c = categories.find(c => c.id === r.category_id); return isAr ? c?.name_ar || c?.name || '—' : c?.name || '—'; } },
    { key: 'description', header: t('common.description', lang) },
    { key: 'account_id', header: isAr ? 'الحساب' : 'Account', render: r => { const a = (r as any).chart_of_accounts; return a ? `${a.code} – ${isAr ? a.name_ar || a.name : a.name}` : '—'; } },
    { key: 'cost_center_id', header: isAr ? 'مركز التكلفة' : 'Cost Center', render: r => { const cc = (r as any).cost_centers; return cc ? (isAr ? cc.name_ar || cc.name : cc.name) : '—'; } },
    { key: 'reference', header: t('common.reference', lang), render: r => r.reference || '—' },
    { key: 'amount_qar', header: isAr ? 'المبلغ' : 'Amount', align: 'right', sortable: true, render: r => fmtQAR(r.amount_qar) },
    { key: 'status', header: t('common.status', lang), render: r => <div className="space-y-1"><StatusPill status={r.journal_entry_id?'approved':r.status || 'pending'} label={r.journal_entry_id?(isAr?'مرحّل':'Posted'):(isAr?'غير مرحّل':'Unposted')} /></div> },
    { key: 'receipt_object_path', header: isAr ? 'المرفق' : 'Receipt', render: r => r.receipt_object_path || r.receipt_url ? <Paperclip size={15} /> : '—' },
    { key: 'id', header: t('common.actions', lang), render: r => <div className="flex items-center gap-2 justify-end whitespace-nowrap">
      <button onClick={e => { e.stopPropagation(); navigate(`/erp/finance/expenses/${r.id}`); }} className="text-sm text-erp-primary hover:underline">{isAr ? 'التفاصيل' : 'Details'}</button>
      {hasPermission('finance','edit')&&<button type="button" disabled={!isUnpostedExpenseEditable(r)} title={isAr?'تعديل المصروف غير المرحّل':'Edit unposted expense'} aria-label={isAr?'تعديل':'Edit'} onClick={e=>{e.stopPropagation();openEdit(r);}} className="p-1.5 rounded hover:bg-gray-100 text-erp-primary disabled:opacity-30"><Pencil size={16}/></button>}
      {hasPermission('finance','delete')&&<button type="button" disabled={!isUnpostedExpenseEditable(r)} title={isAr?'حذف المصروف غير المرحّل':'Delete unposted expense'} aria-label={isAr?'حذف':'Delete'} onClick={e=>{e.stopPropagation();setDeleting(r);}} className="p-1.5 rounded hover:bg-red-50 text-red-600 disabled:opacity-30"><Trash2 size={16}/></button>}
      </div> },

  ];

  return (
    <Shell title={t('finance.expenses', lang)}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex flex-wrap gap-2 items-center justify-between">
          <div className="flex flex-wrap gap-2 items-center">
            <SearchBar value={search} onChange={setSearch} />
            <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary">
              <option value="">{lang === 'ar' ? 'جميع الفئات' : 'All Categories'}</option>
              {categories.map(c => <option key={c.id} value={c.id}>{lang === 'ar' ? c.name_ar || c.name : c.name}</option>)}
            </select>
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary">
              <option value="">{lang === 'ar' ? 'كل الحالات' : 'All Statuses'}</option>
              <option value="pending">{lang === 'ar' ? 'معلق' : 'Pending'}</option>
              <option value="approved">{lang === 'ar' ? 'مُعتمدة' : 'Approved'}</option>
              <option value="rejected">{lang === 'ar' ? 'مرفوضة' : 'Rejected'}</option>
              <option value="paid">{lang === 'ar' ? 'مدفوعة' : 'Paid'}</option>
            </select>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              title={lang === 'ar' ? 'من تاريخ' : 'From date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              title={lang === 'ar' ? 'إلى تاريخ' : 'To date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
          </div>
          {hasPermission('finance','create') && <button onClick={() => { setEditing(null); setRequestId(crypto.randomUUID()); setReceipt(null); setReceiptPath(null); setMsg(''); setForm({ category_id: '', amount_qar: '', description: '', expense_date: todayISO(), receipt_reference: '', account_id: '', cost_center_id: '', supplier_id: '', currency: 'QAR' as 'QAR' | 'USD', method: '' as '' | 'cash' | 'bank_transfer' }); setDrawerOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {lang === 'ar' ? 'إضافة مصروف' : 'Add Expense'}
          </button>}
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="expenses" lang={lang} onRowClick={(row: any) => navigate(`/erp/finance/expenses/${row.id}`)} />
      </div>

      <Drawer open={drawerOpen} onClose={() => { if (!saving) setDrawerOpen(false); }} title={editing?(isAr?'تعديل المصروف':'Edit expense'):(isAr?'إضافة مصروف':'Add Expense')}
        footer={<>
          <button disabled={saving} onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleCreate} disabled={saving} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : t('common.save', lang)}</button>
        </>}>
        <div className="space-y-4">
          {msg && <div role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">{msg}</div>}
          <p className="text-sm text-erp-muted">{isAr ? 'للمصروفات التشغيلية المدفوعة بالفعل. مشتريات البضاعة وتسويتها تُسجّل في المشتريات.' : 'For operating expenses already paid. Inventory purchases and settlement belong in Procurement.'}</p>
          <div className="grid grid-cols-2 gap-3">
            <FormField as="select" label={t('finance.category', lang)} required value={form.category_id} onChange={e => { const c = categories.find(c => c.id === e.target.value); setForm(p => ({ ...p, category_id: e.target.value, account_id: c?.account_id || '' })); }}>
              <option value="">—</option>
              {categories.filter(c => c.is_active && c.code !== 'purchases').map(c => <option key={c.id} value={c.id}>{isAr ? c.name_ar || c.name : c.name}</option>)}
            </FormField>
            <FormField label={`${isAr ? 'المبلغ' : 'Amount'} (${form.currency})`} type="number" min="0" step="0.01" required value={form.amount_qar} onChange={e => setForm(p => ({ ...p, amount_qar: e.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField as="select" label={isAr ? 'العملة' : 'Currency'} disabled={!!editing} value={form.currency} onChange={e => setForm(p => ({...p,currency:e.target.value as 'QAR'|'USD'}))}>
              <option value="QAR">QAR</option><option value="USD">USD</option>
            </FormField>
            <FormField as="select" label={isAr ? 'طريقة الدفع الفعلية' : 'Actual payment method'} value={form.method} onChange={e => setForm(p => ({...p,method:e.target.value as 'cash'|'bank_transfer'}))}>
              <option value="">—</option><option value="cash">{isAr ? 'نقدي' : 'Cash'}</option><option value="bank_transfer">{isAr ? 'تحويل بنكي' : 'Bank transfer'}</option>
            </FormField>
          </div>
          <FormField label={t('common.description', lang)} required value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} />
          <div className="grid grid-cols-2 gap-3">
            <FormField label={t('finance.date', lang)} type="date" value={form.expense_date} onChange={e => setForm(p => ({ ...p, expense_date: e.target.value }))} />
            <FormField label={isAr ? 'مرجع الإيصال' : 'Receipt Reference'} value={form.receipt_reference} onChange={e => setForm(p => ({ ...p, receipt_reference: e.target.value }))} />
          </div>
          <FormField as="select" required label={isAr ? 'حساب المصروف' : 'Expense account'} value={form.account_id} onChange={e => setForm(p => ({ ...p, account_id: e.target.value }))}>
            <option value="">—</option>
            {accounts.filter(a => a.is_active && a.account_type === 'expense' && !a.is_control && a.code !== '5000').map(a => <option key={a.id} value={a.id}>{a.code} – {isAr ? a.name_ar || a.name : a.name}</option>)}
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField as="select" label={isAr ? 'مركز التكلفة' : 'Cost Center'} value={form.cost_center_id} onChange={e => setForm(p => ({ ...p, cost_center_id: e.target.value }))}>
              <option value="">—</option>
              {costCenters.filter(cc=>cc.is_active).map(cc => <option key={cc.id} value={cc.id}>{isAr ? cc.name_ar || cc.name : cc.name}</option>)}
            </FormField>
            <FormField as="select" label={isAr ? 'المورد / الجهة' : 'Supplier / Payee'} value={form.supplier_id} onChange={e => setForm(p => ({ ...p, supplier_id: e.target.value }))}>
              <option value="">—</option>
              {suppliers.map(s => <option key={s.id} value={s.id}>{isAr ? s.name_ar || s.name : s.name}</option>)}
            </FormField>
          </div>
          <FormField type="file" label={isAr ? 'إرفاق فاتورة أو إيصال' : 'Attach invoice or receipt'} accept="application/pdf,image/jpeg,image/png,image/webp" disabled={saving || !!receiptPath} onChange={e => {
            const file = e.target.files?.[0]; setReceipt(null);
            if (!file) return; try { validateExpenseReceipt(file); setReceipt(file); setMsg(''); } catch (err) { setMsg(expenseError(err,isAr)); e.target.value = ''; }
          }} hint={editing?.receipt_object_path?(isAr?'يوجد مرفق محفوظ؛ ارفع ملفًا فقط إذا أردت استبداله.':'Receipt already saved; upload only to replace it.'):(isAr ? 'ملف خاص؛ PDF أو صورة، حتى 10 ميغابايت' : 'Private PDF or image, up to 10 MB')} />
        </div>
      </Drawer>
      <ConfirmDialog open={!!deleting} onClose={()=>{if(!saving)setDeleting(null);}} onConfirm={handleDelete} loading={saving} title={isAr?'حذف المصروف':'Delete expense'} message={isAr?'سيتم حذف المصروف غير المرحّل من القائمة مع حفظ نسخة في سجل التدقيق. هل تريد المتابعة؟':'Delete the unposted expense from the list? An audit snapshot will be retained.'}/>
    </Shell>
  );
}
