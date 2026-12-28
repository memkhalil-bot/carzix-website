import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Plus, ArrowLeft } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchCreditNotes, createCreditNote, applyCreditNote } from '../../api/finance';
import { fetchSalesInvoices } from '../../api/sales';
import { fetchCustomers } from '../../api/customers';
import type { CreditNote } from '../../api/types';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';

export function CreditNoteList() {
  const [, navigate] = useLocation();
  const { lang, isAr } = useLang();
  const [rows, setRows] = useState<CreditNote[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [applyTarget, setApplyTarget] = useState<CreditNote | null>(null);
  const [applyForm, setApplyForm] = useState({ invoice_id: '', amount: '' });
  const [form, setForm] = useState({ customer_id: '', invoice_id: '', amount_qar: '', reason: '', issue_date: todayISO() });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([fetchCreditNotes(), fetchSalesInvoices(), fetchCustomers()])
      .then(([cn, inv, cust]) => { setRows(cn); setInvoices(inv); setCustomers(cust); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    const rr = r as any;
    if (q && !rr.cn_number?.toLowerCase().includes(q) && !(r.customers as any)?.name?.toLowerCase().includes(q)) return false;
    if (statusFilter && r.status !== statusFilter) return false;
    if (dateFrom && r.issue_date < dateFrom) return false;
    if (dateTo && r.issue_date > dateTo) return false;
    return true;
  });

  const handleCreate = async () => {
    if (!form.customer_id || !form.amount_qar) return;
    setSaving(true);
    const customerRec = customers.find(c => c.id === form.customer_id);
    const customerName = customerRec ? (isAr ? customerRec.name_ar || customerRec.name : customerRec.name) : '';
    try {
      await createCreditNote({ customer_id: form.customer_id, customer_name: customerName, invoice_id: form.invoice_id || undefined, total_amount: parseFloat(form.amount_qar), reason_code: 'other', reason_detail: form.reason, issue_date: form.issue_date });
      setDrawerOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleApply = async () => {
    if (!applyTarget || !applyForm.invoice_id || !applyForm.amount) return;
    setSaving(true);
    try {
      await applyCreditNote({ credit_note_id: applyTarget.id, invoice_id: applyForm.invoice_id, amount: parseFloat(applyForm.amount) });
      setApplyTarget(null);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const columns: Column<CreditNote>[] = [
    { key: 'id', header: lang === 'ar' ? 'رقم الإشعار' : 'CN #', sortable: false, render: r => (r as any).cn_number || '—' },
    { key: 'customer_id', header: t('sales.customer', lang), render: r => { const c = r.customers as any; return isAr ? c?.name_ar || c?.name || '—' : c?.name || '—'; } },
    { key: 'issue_date', header: t('sales.issueDate', lang), render: r => fmtDate(r.issue_date) },
    { key: 'total_amount', header: lang === 'ar' ? 'المبلغ الأصلي' : 'Amount', align: 'right', render: r => fmtQAR(r.total_amount) },
    { key: 'amount_remaining', header: lang === 'ar' ? 'الرصيد المتبقي' : 'Balance', align: 'right', render: r => <span className={(r.amount_remaining || 0) > 0 ? 'text-green-600 font-semibold' : 'text-gray-400'}>{fmtQAR(r.amount_remaining || 0)}</span> },
    { key: 'status', header: t('common.status', lang), render: r => <StatusPill status={r.status} label={r.status} /> },
    { key: 'reason_code', header: lang === 'ar' ? 'السبب' : 'Reason', render: r => r.reason_code || '—' },
    { key: 'id', header: t('common.actions', lang), render: r => r.status === 'confirmed' && (r.amount_remaining || 0) > 0 ? (
      <button onClick={e => { e.stopPropagation(); setApplyTarget(r); setApplyForm({ invoice_id: '', amount: String(r.amount_remaining || '') }); }} className="inline-flex items-center gap-1 text-xs text-erp-primary hover:underline">
        <ArrowLeft size={12} />{lang === 'ar' ? 'تطبيق' : 'Apply'}
      </button>
    ) : null },
  ];

  return (
    <Shell title={lang === 'ar' ? 'إشعارات الدائنية' : 'Credit Notes'}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex flex-wrap gap-2 items-center justify-between">
          <div className="flex flex-wrap gap-2 items-center">
            <SearchBar value={search} onChange={setSearch} />
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary">
              <option value="">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
              <option value="draft">{isAr ? 'مسودة' : 'Draft'}</option>
              <option value="confirmed">{isAr ? 'مؤكدة' : 'Confirmed'}</option>
              <option value="applied">{isAr ? 'مُطبَّقة' : 'Applied'}</option>
              <option value="cancelled">{isAr ? 'ملغاة' : 'Cancelled'}</option>
            </select>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              title={isAr ? 'من تاريخ' : 'From date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              title={isAr ? 'إلى تاريخ' : 'To date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
          </div>
          <button onClick={() => { setForm({ customer_id: '', invoice_id: '', amount_qar: '', reason: '', issue_date: todayISO() }); setDrawerOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {lang === 'ar' ? 'إشعار دائنية جديد' : 'New Credit Note'}
          </button>
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="credit-notes" lang={lang} onRowClick={(row: any) => navigate(`/erp/finance/credit-notes/${row.id}`)} />
      </div>

      <Modal open={!!applyTarget} onClose={() => setApplyTarget(null)} title={lang === 'ar' ? 'تطبيق إشعار الدائنية' : 'Apply Credit Note'} size="sm"
        footer={<>
          <button onClick={() => setApplyTarget(null)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleApply} disabled={saving} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : lang === 'ar' ? 'تطبيق' : 'Apply'}</button>
        </>}>
        <div className="space-y-3">
          <p className="text-xs text-gray-500">{lang === 'ar' ? 'الرصيد المتاح:' : 'Available balance:'} <strong>{fmtQAR(applyTarget?.amount_remaining || 0)}</strong></p>
          <FormField as="select" label={lang === 'ar' ? 'الفاتورة' : 'Invoice'} required value={applyForm.invoice_id} onChange={e => setApplyForm(p => ({ ...p, invoice_id: e.target.value }))}>
            <option value="">—</option>
            {invoices.filter(i => i.amount_due > 0).map(i => <option key={i.id} value={i.id}>{i.invoice_number} — {fmtQAR(i.amount_due)}</option>)}
          </FormField>
          <FormField label={lang === 'ar' ? 'المبلغ (ريال)' : 'Amount (QAR)'} type="number" min="0.01" step="0.01" value={applyForm.amount} onChange={e => setApplyForm(p => ({ ...p, amount: e.target.value }))} />
        </div>
      </Modal>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={lang === 'ar' ? 'إشعار دائنية جديد' : 'New Credit Note'}
        footer={<>
          <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleCreate} disabled={saving} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : t('common.save', lang)}</button>
        </>}>
        <div className="space-y-4">
          <FormField as="select" label={t('sales.customer', lang)} required value={form.customer_id} onChange={e => setForm(p => ({ ...p, customer_id: e.target.value }))}>
            <option value="">—</option>
            {customers.map(c => <option key={c.id} value={c.id}>{isAr ? c.name_ar || c.name : c.name}</option>)}
          </FormField>
          <FormField as="select" label={lang === 'ar' ? 'الفاتورة المرتبطة (اختياري)' : 'Related Invoice (optional)'} value={form.invoice_id} onChange={e => setForm(p => ({ ...p, invoice_id: e.target.value }))}>
            <option value="">—</option>
            {invoices.filter(i => !form.customer_id || i.customer_id === form.customer_id).map(i => <option key={i.id} value={i.id}>{i.invoice_number}</option>)}
          </FormField>
          <FormField label={lang === 'ar' ? 'المبلغ (ريال)' : 'Amount (QAR)'} type="number" min="0.01" step="0.01" required value={form.amount_qar} onChange={e => setForm(p => ({ ...p, amount_qar: e.target.value }))} />
          <FormField label={lang === 'ar' ? 'السبب' : 'Reason'} as="textarea" required value={form.reason} onChange={e => setForm(p => ({ ...p, reason: e.target.value }))} rows={2} />
          <FormField label={t('sales.issueDate', lang)} type="date" value={form.issue_date} onChange={e => setForm(p => ({ ...p, issue_date: e.target.value }))} />
        </div>
      </Drawer>
    </Shell>
  );
}
