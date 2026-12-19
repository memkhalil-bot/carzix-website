import { useEffect, useState } from 'react';
import { Plus, CreditCard, Printer } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchSupplierInvoices, createSupplierInvoice, fetchGoodsReceipts, recordSupplierPayment } from '../../api/procurement';
import { fetchSuppliers } from '../../api/suppliers';
import type { SupplierInvoice } from '../../api/types';
import { fmtQAR, fmtUSD, fmtDate, todayISO, uuid } from '../../lib/format';
import { printPaymentVoucher } from '../../lib/vouchers';
import { getCompanyDisplayName } from '../../api/settings';

export function SupplierInvoiceList() {
  const { lang, isAr } = useLang();
  const [rows, setRows] = useState<SupplierInvoice[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [grns, setGrns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [payModal, setPayModal] = useState<SupplierInvoice | null>(null);
  const [form, setForm] = useState({ supplier_id: '', grn_id: '', invoice_date: todayISO(), due_date: '', amount_usd: '', amount_qar: '', exchange_rate: '3.64', notes: '' });
  const [payForm, setPayForm] = useState({ amount_qar: '', amount_usd: '', exchange_rate: '3.64', method: 'bank_transfer', payment_date: todayISO(), bank_reference: '' });
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([fetchSupplierInvoices(), fetchSuppliers(), fetchGoodsReceipts()])
      .then(([si, sup, grn]) => { setRows(si); setSuppliers(sup); setGrns(grn); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    if (q && !r.si_number.toLowerCase().includes(q) && !(r.suppliers as any)?.name?.toLowerCase().includes(q)) return false;
    if (statusFilter && r.status !== statusFilter) return false;
    if (dateFrom && r.invoice_date < dateFrom) return false;
    if (dateTo && r.invoice_date > dateTo) return false;
    return true;
  });

  const handleCreate = async () => {
    if (!form.supplier_id || !form.amount_usd) return;
    setSaving(true);
    try {
      await createSupplierInvoice({
        ...form, grn_id: form.grn_id || undefined,
        amount_usd: parseFloat(form.amount_usd), amount_qar: parseFloat(form.amount_qar) || parseFloat(form.amount_usd) * parseFloat(form.exchange_rate),
        exchange_rate: parseFloat(form.exchange_rate) || 3.64,
        items: [],
      });
      setDrawerOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handlePay = async () => {
    if (!payModal || !payForm.amount_qar) return;
    setSaving(true);
    try {
      await recordSupplierPayment({
        si_id: payModal.id,
        amount_qar: parseFloat(payForm.amount_qar),
        amount_usd: parseFloat(payForm.amount_usd) || parseFloat(payForm.amount_qar) / parseFloat(payForm.exchange_rate),
        exchange_rate: parseFloat(payForm.exchange_rate) || 3.64,
        method: payForm.method as any,
        payment_date: payForm.payment_date,
        bank_reference: payForm.bank_reference || undefined,
        idempotency_key: uuid(),
      });
      setPayModal(null);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const columns: Column<SupplierInvoice>[] = [
    { key: 'si_number', header: t('procurement.siNumber', lang), sortable: true },
    { key: 'supplier_id', header: t('procurement.supplier', lang), render: r => { const s = r.suppliers as any; return isAr ? s?.name_ar || s?.name || '—' : s?.name || '—'; } },
    { key: 'invoice_date', header: lang === 'ar' ? 'تاريخ الفاتورة' : 'Invoice Date', render: r => fmtDate(r.invoice_date) },
    { key: 'status', header: t('common.status', lang), render: r => <StatusPill status={r.status} label={r.status} /> },
    { key: 'amount_usd', header: t('procurement.amountUSD', lang), align: 'right', render: r => fmtUSD(r.amount_usd) },
    { key: 'amount_qar', header: t('procurement.amountQAR', lang), align: 'right', render: r => fmtQAR(r.amount_qar) },
    { key: 'id', header: t('common.actions', lang), render: r => (
      <div className="flex gap-2 items-center">
        {r.status !== 'paid' && (
          <button onClick={e => { e.stopPropagation(); setPayModal(r); setPayForm({ amount_qar: String(r.amount_qar), amount_usd: String(r.amount_usd), exchange_rate: String(r.exchange_rate), method: 'bank_transfer', payment_date: todayISO(), bank_reference: '' }); }}
            className="inline-flex items-center gap-1 text-xs text-erp-primary hover:underline">
            <CreditCard size={12} /> {lang === 'ar' ? 'دفع' : 'Pay'}
          </button>
        )}
        <button onClick={e => {
          e.stopPropagation();
          printPaymentVoucher({
            number: r.si_number,
            date: r.invoice_date,
            paidTo: (r.suppliers as any)?.name || (r.suppliers as any)?.name || '—',
            amount: r.amount_usd,
            currency: 'USD',
            exchangeRate: r.exchange_rate,
            amountQar: r.amount_qar,
            method: '—',
            reference: null,
            invoiceNumber: r.si_number,
            notes: r.notes || null,
            companyName: getCompanyDisplayName(null, lang),
          });
        }} className="inline-flex items-center gap-1 text-xs text-gray-400 hover:text-gray-700 dark:hover:text-gray-200" title={lang === 'ar' ? 'سند صرف' : 'Print payment voucher'}>
          <Printer size={12} />
        </button>
      </div>
    ) },
  ];

  return (
    <Shell title={t('procurement.si', lang)}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex flex-wrap gap-2 items-center justify-between">
          <div className="flex flex-wrap gap-2 items-center">
            <SearchBar value={search} onChange={setSearch} />
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary">
              <option value="">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
              <option value="pending">{isAr ? 'معلق' : 'Pending'}</option>
              <option value="paid">{isAr ? 'مدفوع' : 'Paid'}</option>
              <option value="overdue">{isAr ? 'متأخر' : 'Overdue'}</option>
              <option value="cancelled">{isAr ? 'ملغي' : 'Cancelled'}</option>
            </select>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              title={isAr ? 'من تاريخ' : 'From date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              title={isAr ? 'إلى تاريخ' : 'To date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
          </div>
          <button onClick={() => { setForm({ supplier_id: '', grn_id: '', invoice_date: todayISO(), due_date: '', amount_usd: '', amount_qar: '', exchange_rate: '3.64', notes: '' }); setDrawerOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {t('procurement.addSI', lang)}
          </button>
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="supplier-invoices" lang={lang} />
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={t('procurement.addSI', lang)}
        footer={<>
          <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleCreate} disabled={saving} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : t('common.save', lang)}</button>
        </>}>
        <div className="space-y-4">
          <FormField as="select" label={t('procurement.supplier', lang)} required value={form.supplier_id} onChange={e => setForm(p => ({ ...p, supplier_id: e.target.value }))}>
            <option value="">—</option>
            {suppliers.map(s => <option key={s.id} value={s.id}>{isAr ? s.name_ar || s.name : s.name}</option>)}
          </FormField>
          <FormField as="select" label={t('procurement.grnNumber', lang)} value={form.grn_id} onChange={e => setForm(p => ({ ...p, grn_id: e.target.value }))}>
            <option value="">—</option>
            {grns.map(g => <option key={g.id} value={g.id}>{g.grn_number} — {fmtDate(g.received_date)}</option>)}
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label={lang === 'ar' ? 'تاريخ الفاتورة' : 'Invoice Date'} type="date" value={form.invoice_date} onChange={e => setForm(p => ({ ...p, invoice_date: e.target.value }))} />
            <FormField label={t('sales.dueDate', lang)} type="date" value={form.due_date} onChange={e => setForm(p => ({ ...p, due_date: e.target.value }))} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <FormField label={t('procurement.amountUSD', lang)} type="number" min="0" step="0.01" value={form.amount_usd} onChange={e => setForm(p => ({ ...p, amount_usd: e.target.value, amount_qar: String(parseFloat(e.target.value || '0') * parseFloat(p.exchange_rate)) }))} />
            <FormField label={t('common.exchangeRate', lang)} type="number" min="1" step="0.01" value={form.exchange_rate} onChange={e => setForm(p => ({ ...p, exchange_rate: e.target.value, amount_qar: String(parseFloat(p.amount_usd || '0') * parseFloat(e.target.value)) }))} />
            <FormField label={t('procurement.amountQAR', lang)} type="number" min="0" step="0.01" value={form.amount_qar} onChange={e => setForm(p => ({ ...p, amount_qar: e.target.value }))} />
          </div>
          <FormField as="textarea" label={t('common.notes', lang)} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
        </div>
      </Drawer>

      <Modal open={!!payModal} onClose={() => setPayModal(null)} title={lang === 'ar' ? 'تسجيل دفعة' : 'Record Payment'} size="sm"
        footer={<>
          <button onClick={() => setPayModal(null)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handlePay} disabled={saving} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : t('common.confirm', lang)}</button>
        </>}>
        <div className="space-y-3">
          <FormField label={t('procurement.amountQAR', lang)} type="number" min="0" step="0.01" value={payForm.amount_qar} onChange={e => setPayForm(p => ({ ...p, amount_qar: e.target.value }))} />
          <FormField as="select" label={t('common.method', lang)} value={payForm.method} onChange={e => setPayForm(p => ({ ...p, method: e.target.value }))}>
            <option value="bank_transfer">{t('common.bank_transfer', lang)}</option>
            <option value="cheque">{t('common.cheque', lang)}</option>
            <option value="cash">{t('common.cash', lang)}</option>
          </FormField>
          <FormField label={t('sales.issueDate', lang)} type="date" value={payForm.payment_date} onChange={e => setPayForm(p => ({ ...p, payment_date: e.target.value }))} />
          <FormField label={t('common.reference', lang)} value={payForm.bank_reference} onChange={e => setPayForm(p => ({ ...p, bank_reference: e.target.value }))} />
        </div>
      </Modal>
    </Shell>
  );
}
