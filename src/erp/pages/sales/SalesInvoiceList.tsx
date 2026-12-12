import { useEffect, useState } from 'react';
import { Plus, CheckCircle, CreditCard, Printer, List } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchSalesInvoices, createSalesInvoice, confirmInvoice, recordPayment } from '../../api/sales';
import { fetchCustomers } from '../../api/customers';
import { fetchAllVariants } from '../../api/products';
import type { SalesInvoice } from '../../api/types';
import { fmtQAR, fmtDate, todayISO, uuid } from '../../lib/format';
import { printReceiptVoucher } from '../../lib/vouchers';
import { buildTableHTML } from '../../lib/export';
import { printDocument } from '../../lib/print';
import { fetchCompanySettings, getCompanyDisplayName, type CompanySettings } from '../../api/settings';

interface LineItem { variant_id: string; quantity: number; unit_price: number; discount_pct: number; line_total: number; }

export function SalesInvoiceList() {
  const { lang, isAr } = useLang();
  const [rows, setRows] = useState<SalesInvoice[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [variants, setVariants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [companySettings, setCompanySettings] = useState<CompanySettings | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [payModal, setPayModal] = useState<SalesInvoice | null>(null);
  const [form, setForm] = useState({ customer_id: '', issue_date: todayISO(), due_date: '', tax_qar: '0' });
  const [items, setItems] = useState<LineItem[]>([{ variant_id: '', quantity: 1, unit_price: 0, discount_pct: 0, line_total: 0 }]);
  const [payForm, setPayForm] = useState({ amount: '', method: 'bank_transfer', payment_date: todayISO(), bank_reference: '' });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([fetchSalesInvoices(), fetchCustomers(), fetchAllVariants(), fetchCompanySettings().catch(() => null)])
      .then(([inv, cust, vars, settings]) => { setRows(inv); setCustomers(cust); setVariants(vars); setCompanySettings(settings as CompanySettings | null); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    if (q && !r.invoice_number.toLowerCase().includes(q) && !(r.customers as any)?.name?.toLowerCase().includes(q)) return false;
    if (statusFilter && r.status !== statusFilter) return false;
    if (dateFrom && r.issue_date < dateFrom) return false;
    if (dateTo && r.issue_date > dateTo) return false;
    return true;
  });

  const handlePrintList = async () => {
    const companyName = getCompanyDisplayName(companySettings, lang);
    const ar = lang === 'ar';
    const html = buildTableHTML({
      title: ar ? 'قائمة الفواتير' : 'Sales Invoices',
      subtitle: statusFilter ? `${ar ? 'الحالة:' : 'Status:'} ${statusFilter}` : undefined,
      companyName,
      lang,
      headers: [
        ar ? 'رقم الفاتورة' : 'Invoice #',
        ar ? 'العميل' : 'Customer',
        ar ? 'تاريخ الإصدار' : 'Issue Date',
        ar ? 'تاريخ الاستحقاق' : 'Due Date',
        ar ? 'الحالة' : 'Status',
        ar ? 'الإجمالي' : 'Total',
        ar ? 'المستحق' : 'Due',
      ],
      rows: filtered.map(r => {
        const c = r.customers as any;
        return [
          r.invoice_number,
          ar ? c?.name_ar || c?.name || '—' : c?.name || '—',
          fmtDate(r.issue_date),
          fmtDate(r.due_date),
          r.status,
          fmtQAR(r.total_amount),
          fmtQAR(r.amount_due),
        ];
      }),
      totalsRow: ['', '', '', '', ar ? 'الإجمالي' : 'Total', fmtQAR(filtered.reduce((s, r) => s + (r.total_amount ?? 0), 0)), fmtQAR(filtered.reduce((s, r) => s + (r.amount_due ?? 0), 0))],
    });
    printDocument(html, ar ? 'فواتير المبيعات' : 'Sales Invoices', lang);
  };

  const calcLine = (item: LineItem): LineItem => {
    const lt = item.quantity * item.unit_price * (1 - item.discount_pct / 100);
    return { ...item, line_total: Math.round(lt * 100) / 100 };
  };
  const updateLine = (i: number, patch: Partial<LineItem>) => {
    setItems(prev => prev.map((l, idx) => idx === i ? calcLine({ ...l, ...patch }) : l));
  };
  const addLine = () => setItems(prev => [...prev, { variant_id: '', quantity: 1, unit_price: 0, discount_pct: 0, line_total: 0 }]);
  const removeLine = (i: number) => setItems(prev => prev.filter((_, idx) => idx !== i));

  const subtotal = items.reduce((s, i) => s + i.line_total, 0);

  const handleCreate = async () => {
    if (!form.customer_id || !form.due_date) return;
    const validItems = items.filter(i => i.variant_id && i.quantity > 0);
    if (validItems.length === 0) return;
    setSaving(true);
    try {
      const customerRec = customers.find(c => c.id === form.customer_id);
      const customerName = customerRec ? (isAr ? customerRec.name_ar || customerRec.name : customerRec.name) : '';
      await createSalesInvoice({ customer_id: form.customer_id, customer_name: customerName, issue_date: form.issue_date, due_date: form.due_date, vat_amount: parseFloat(form.tax_qar) || 0, items: validItems });
      setDrawerOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleConfirm = async (inv: SalesInvoice) => {
    try {
      await confirmInvoice(inv.id);
      load();
    } catch (e: any) { setMsg(e.message); }
  };

  const handlePay = async () => {
    if (!payModal || !payForm.amount) return;
    setSaving(true);
    try {
      await recordPayment({ invoice_id: payModal.id, amount: parseFloat(payForm.amount), currency: 'QAR', method: payForm.method as any, payment_date: payForm.payment_date, bank_reference: payForm.bank_reference || undefined, idempotency_key: uuid() });
      setPayModal(null);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const columns: Column<SalesInvoice>[] = [
    { key: 'invoice_number', header: t('sales.invoiceNumber', lang), sortable: true },
    { key: 'customer_id', header: t('sales.customer', lang), render: r => { const c = r.customers as any; return isAr ? c?.name_ar || c?.name || '—' : c?.name || '—'; } },
    { key: 'issue_date', header: t('sales.issueDate', lang), render: r => fmtDate(r.issue_date) },
    { key: 'due_date', header: t('sales.dueDate', lang), render: r => fmtDate(r.due_date) },
    { key: 'status', header: t('common.status', lang), render: r => <StatusPill status={r.status} label={r.status} /> },
    { key: 'total_amount', header: t('common.total', lang), align: 'right', sortable: true, render: r => fmtQAR(r.total_amount) },
    { key: 'amount_due', header: t('sales.amountDue', lang), align: 'right', render: r => <span className={r.amount_due > 0 ? 'text-orange-600 dark:text-orange-400 font-semibold' : ''}>{fmtQAR(r.amount_due)}</span> },
    { key: 'id', header: t('common.actions', lang), render: r => (
      <div className="flex gap-2 items-center">
        {r.status === 'draft' && <button onClick={e => { e.stopPropagation(); handleConfirm(r); }} className="inline-flex items-center gap-1 text-xs text-green-600 hover:underline"><CheckCircle size={12} />{t('sales.confirmInvoice', lang)}</button>}
        {r.status === 'confirmed' && r.amount_due > 0 && <button onClick={e => { e.stopPropagation(); setPayModal(r); setPayForm({ amount: String(r.amount_due), method: 'bank_transfer', payment_date: todayISO(), bank_reference: '' }); }} className="inline-flex items-center gap-1 text-xs text-erp-primary hover:underline"><CreditCard size={12} />{t('sales.recordPayment', lang)}</button>}
        <button onClick={e => {
          e.stopPropagation();
          printReceiptVoucher({
            number: r.invoice_number,
            date: r.issue_date,
            receivedFrom: (r.customers as any)?.name || '—',
            amount: r.amount_paid ?? 0,
            currency: 'QAR',
            method: '—',
            reference: null,
            invoiceNumber: r.invoice_number,
            notes: null,
            companyName: getCompanyDisplayName(companySettings, lang),
          });
        }} className="inline-flex items-center gap-1 text-xs text-gray-400 hover:text-gray-700 dark:hover:text-gray-200" title={lang === 'ar' ? 'طباعة' : 'Print'}>
          <Printer size={12} />
        </button>
      </div>
    ) },
  ];

  return (
    <Shell title={t('sales.invoices', lang)}>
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
              <option value="paid">{isAr ? 'مدفوعة' : 'Paid'}</option>
              <option value="overdue">{isAr ? 'متأخرة' : 'Overdue'}</option>
            </select>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              title={isAr ? 'من تاريخ' : 'From date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              title={isAr ? 'إلى تاريخ' : 'To date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            <button onClick={handlePrintList} title={isAr ? 'طباعة القائمة' : 'Print list'}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-erp-border dark:border-gray-600 text-erp-muted hover:text-erp-text dark:hover:text-white text-sm">
              <List size={15} /> {isAr ? 'طباعة' : 'Print'}
            </button>
          </div>
          <button onClick={() => { setForm({ customer_id: '', issue_date: todayISO(), due_date: '', tax_qar: '0' }); setItems([{ variant_id: '', quantity: 1, unit_price: 0, discount_pct: 0, line_total: 0 }]); setDrawerOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {t('sales.addInvoice', lang)}
          </button>
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="sales-invoices" lang={lang} />
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={t('sales.addInvoice', lang)} width="w-[600px]"
        footer={<>
          <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleCreate} disabled={saving} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : t('common.save', lang)}</button>
        </>}>
        <div className="space-y-4">
          <FormField as="select" label={t('sales.customer', lang)} required value={form.customer_id} onChange={e => setForm(p => ({ ...p, customer_id: e.target.value }))}>
            <option value="">—</option>
            {customers.map(c => <option key={c.id} value={c.id}>{isAr ? c.name_ar || c.name : c.name}</option>)}
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label={t('sales.issueDate', lang)} type="date" value={form.issue_date} onChange={e => setForm(p => ({ ...p, issue_date: e.target.value }))} />
            <FormField label={t('sales.dueDate', lang)} type="date" required value={form.due_date} onChange={e => setForm(p => ({ ...p, due_date: e.target.value }))} />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{lang === 'ar' ? 'الأصناف' : 'Line Items'}</p>
              <button onClick={addLine} className="text-xs text-erp-primary hover:underline">+ {lang === 'ar' ? 'إضافة' : 'Add'}</button>
            </div>
            <div className="space-y-2">
              {items.map((item, i) => (
                <div key={i} className="grid grid-cols-[1fr_60px_90px_60px_80px_24px] gap-1.5 items-center text-xs">
                  <select value={item.variant_id} onChange={e => updateLine(i, { variant_id: e.target.value })}
                    className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5">
                    <option value="">—</option>
                    {variants.map(v => { const name = isAr ? v.products?.name_ar || v.products?.name : v.products?.name; return <option key={v.id} value={v.id}>{name} {v.size_ml}mL</option>; })}
                  </select>
                  <input type="number" min="1" value={item.quantity} onChange={e => updateLine(i, { quantity: parseInt(e.target.value) || 1 })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-center" />
                  <input type="number" min="0" step="0.01" value={item.unit_price} onChange={e => updateLine(i, { unit_price: parseFloat(e.target.value) || 0 })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-right" />
                  <input type="number" min="0" max="100" step="0.1" value={item.discount_pct} onChange={e => updateLine(i, { discount_pct: parseFloat(e.target.value) || 0 })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-center" />
                  <span className="text-right text-gray-700 dark:text-gray-300 font-medium tabular-nums">{fmtQAR(item.line_total)}</span>
                  <button onClick={() => removeLine(i)} className="text-gray-400 hover:text-red-500">×</button>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-gray-100 dark:border-gray-700 pt-3 space-y-1">
            <div className="flex justify-between text-sm text-gray-500"><span>{t('sales.subtotal', lang)}</span><span>{fmtQAR(subtotal)}</span></div>
            <div className="flex items-center gap-2 justify-between text-sm text-gray-500">
              <span>{t('sales.tax', lang)}</span>
              <input type="number" min="0" step="0.01" value={form.tax_qar} onChange={e => setForm(p => ({ ...p, tax_qar: e.target.value }))}
                className="w-28 text-right rounded border border-erp-border dark:border-gray-700 px-2 py-1 text-sm bg-transparent focus:outline-none focus:ring-1 focus:ring-erp-primary" />
            </div>
            <div className="flex justify-between text-sm font-semibold text-gray-900 dark:text-white"><span>{t('common.total', lang)}</span><span>{fmtQAR(subtotal + (parseFloat(form.tax_qar) || 0))}</span></div>
          </div>
        </div>
      </Drawer>

      <Modal open={!!payModal} onClose={() => setPayModal(null)} title={t('sales.recordPayment', lang)} size="sm"
        footer={<>
          <button onClick={() => setPayModal(null)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handlePay} disabled={saving} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : t('common.confirm', lang)}</button>
        </>}>
        <div className="space-y-3">
          <p className="text-xs text-gray-500">{lang === 'ar' ? 'المستحق:' : 'Due:'} <strong>{fmtQAR(payModal?.amount_due)}</strong></p>
          <FormField label={lang === 'ar' ? 'مبلغ الدفع (ريال)' : 'Amount (QAR)'} type="number" min="0" step="0.01" value={payForm.amount} onChange={e => setPayForm(p => ({ ...p, amount: e.target.value }))} />
          <FormField as="select" label={t('common.method', lang)} value={payForm.method} onChange={e => setPayForm(p => ({ ...p, method: e.target.value }))}>
            <option value="bank_transfer">{t('common.bank_transfer', lang)}</option>
            <option value="cheque">{t('common.cheque', lang)}</option>
            <option value="cash">{t('common.cash', lang)}</option>
            <option value="card">{t('common.card', lang)}</option>
          </FormField>
          <FormField label={lang === 'ar' ? 'تاريخ الدفع' : 'Payment Date'} type="date" value={payForm.payment_date} onChange={e => setPayForm(p => ({ ...p, payment_date: e.target.value }))} />
          <FormField label={t('common.reference', lang)} value={payForm.bank_reference} onChange={e => setPayForm(p => ({ ...p, bank_reference: e.target.value }))} />
        </div>
      </Modal>
    </Shell>
  );
}
