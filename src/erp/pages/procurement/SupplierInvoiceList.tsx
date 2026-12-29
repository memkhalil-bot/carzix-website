import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Plus, CreditCard, Paperclip, Trash2 } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { canSettleSupplierInvoice, validSupplierPayment, supplierPaymentRate, procurementError } from '../../lib/procurementValidation';
import { t } from '../../i18n';
import {
  fetchSupplierInvoices,
  createSupplierInvoice,
  deleteSupplierInvoice,
  fetchGoodsReceipts,
  fetchPurchaseOrders,
  recordSupplierPayment,
  uploadPaymentAttachment,
  CURRENCIES,
  type CurrencyCode,
} from '../../api/procurement';
import { fetchCurrentUsdRate } from '../../api/settings';
import { fetchSuppliers } from '../../api/suppliers';
import type { SupplierInvoice, PurchaseOrder } from '../../api/types';
import { fmtQAR, fmtDate, todayISO, uuid } from '../../lib/format';


function fmtAmount(amount: number, currency: string): string {
  if (currency === 'QAR') return fmtQAR(amount);
  return `${currency} ${Number(amount).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function SupplierInvoiceList() {
  const [, navigate] = useLocation();
  const { lang, isAr } = useLang();
  const { hasPermission } = useAuth();
  const [rows, setRows] = useState<SupplierInvoice[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [orders,setOrders]=useState<PurchaseOrder[]>([]);
  const [grns, setGrns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paymentKey, setPaymentKey] = useState('');
  const [payModal, setPayModal] = useState<SupplierInvoice | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SupplierInvoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState('');
  const [attachFile, setAttachFile] = useState<File | null>(null);

  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [form, setForm] = useState({
    supplier_id: '',
    po_id: '',
    grn_id: '',
    supplier_ref: '',
    invoice_date: todayISO(),
    due_date: '',
    currency: 'USD' as CurrencyCode,
    exchange_rate: '',
    total_amount: '',
    freight_cost: '',
    notes: '',
  });

  const [payForm, setPayForm] = useState({
    amount: '',
    method: 'bank_transfer',
    payment_date: todayISO(),
    bank_reference: '',
    bank_name: '',
  });

  const load = () => {
    setLoading(true);
    Promise.all([fetchSupplierInvoices(), fetchSuppliers(), fetchGoodsReceipts(), fetchPurchaseOrders()])
      .then(([si, sup, grn, po]) => { setRows(si); setSuppliers(sup); setGrns(grn); setOrders(po); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);
  useEffect(() => {
    if (!drawerOpen) return;
    fetchCurrentUsdRate().then(rate => {
      setUsdRate(rate); setForm(p => p.currency === 'USD' ? {...p,exchange_rate:String(rate)} : p);
    }).catch(() => { setUsdRate(null); setForm(p => p.currency === 'USD' ? {...p,exchange_rate:''} : p); });
  }, [drawerOpen]);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    if (q && !r.si_number.toLowerCase().includes(q) && !(r.suppliers as any)?.name?.toLowerCase().includes(q)) return false;
    if (statusFilter && r.status !== statusFilter) return false;
    if (dateFrom && r.invoice_date < dateFrom) return false;
    if (dateTo && r.invoice_date > dateTo) return false;
    return true;
  });

  const resetForm = () => setForm({
    supplier_id: '', po_id: '', grn_id: '', supplier_ref: '',
    invoice_date: todayISO(), due_date: '',
    currency: 'USD', exchange_rate: usdRate ? String(usdRate) : '',
    total_amount: '', freight_cost: '', notes: '',
  });

  const handleCurrencyChange = (currency: CurrencyCode) => {
    setForm(p => ({ ...p, currency, exchange_rate: currency === 'QAR' ? '1' : currency === 'USD' && usdRate ? String(usdRate) : '' }));
  };

  const handleCreate = async () => {
    if (!form.supplier_id || !form.total_amount) return;
    if (!Number.isFinite(Number(form.exchange_rate)) || Number(form.exchange_rate) <= 0) { setMsg(isAr ? 'اضبط سعر الصرف الصحيح أولًا؛ الدولار من إعدادات الشركة.' : 'Set a valid rate first; USD comes from company settings.'); return; }
    setSaving(true);
    try {
      await createSupplierInvoice({
        supplier_id: form.supplier_id,
        grn_id: form.grn_id || undefined,
        po_id: form.po_id || undefined,
        supplier_ref: form.supplier_ref || undefined,
        invoice_date: form.invoice_date,
        due_date: form.due_date || undefined,
        currency: form.currency,
        exchange_rate: Number(form.exchange_rate),
        total_amount: parseFloat(form.total_amount),
        freight_cost: parseFloat(form.freight_cost) || 0,
        notes: form.notes || undefined,
      });
      setDrawerOpen(false);
      resetForm();
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handlePay = async () => {
    if (!payModal || !payForm.amount) return;
    const amount = Number(payForm.amount);
    if(['cheque','bank_transfer'].includes(payForm.method)&&(!payForm.bank_name.trim()||!payForm.bank_reference.trim())) {setMsg(isAr?'ادخل اسم البنك ورقم الشيك أو الحوالة.':'Enter bank name and cheque/transfer number.');return;}
    if (!canSettleSupplierInvoice(payModal) || !hasPermission('finance','create')) { setMsg(procurementError({message:'SUPPLIER_PAYMENT_INVOICE_NOT_POSTED'},isAr)); return; }
    if (!validSupplierPayment(amount, Number(payModal.total_amount)-Number(payModal.amount_paid))) { setMsg(procurementError({message:'SUPPLIER_PAYMENT_EXCEEDS_DUE'},isAr)); return; }
    const currency = payModal.currency ?? 'USD';
    const exchangeRate = supplierPaymentRate(currency, payModal.exchange_rate);
    setSaving(true);
    if (attachFile) setUploading(true);
    try {
      let evidenceUrl: string | undefined;
      if (attachFile) {
        evidenceUrl = await uploadPaymentAttachment(attachFile, payModal.id);
        setUploading(false);
      }
      await recordSupplierPayment({
        si_id: payModal.id,
        amount,
        currency,
        exchange_rate: exchangeRate,
        method: payForm.method as any,
        payment_date: payForm.payment_date,
        bank_reference: [payForm.bank_name.trim(),payForm.bank_reference.trim()].filter(Boolean).join(' — ') || undefined,
        evidence_url: evidenceUrl,
        idempotency_key: paymentKey,
      });
      setPayModal(null);
      setAttachFile(null);
      load();
    } catch (e: unknown) { setMsg(procurementError(e,isAr)); setUploading(false); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteSupplierInvoice(deleteTarget.id);
      setDeleteTarget(null);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const openPayModal = (r: SupplierInvoice) => {
    const due = r.total_amount - (r.amount_paid ?? 0);
    setMsg('');
    setPaymentKey(uuid());
    setPayModal(r);
    setPayForm({ amount: String(due > 0 ? due : 0), method: 'bank_transfer', payment_date: todayISO(), bank_reference: '', bank_name:'' });
    setAttachFile(null);
  };

  const columns: Column<SupplierInvoice>[] = [
    { key: 'si_number', header: t('procurement.siNumber', lang), sortable: true },
    {
      key: 'supplier_id',
      header: t('procurement.supplier', lang),
      render: r => { const s = r.suppliers as any; return isAr ? s?.name_ar || s?.name || '—' : s?.name || '—'; },
    },
    {
      key: 'invoice_date',
      header: isAr ? 'تاريخ الفاتورة' : 'Invoice Date',
      render: r => fmtDate(r.invoice_date),
    },
    { key: 'status', header: t('common.status', lang), render: r => <StatusPill status={r.status} lang={lang} /> },
    {
      key: 'total_amount',
      header: isAr ? 'الإجمالي' : 'Total',
      align: 'right',
      render: r => (
        <span className="tabular-nums">
          {fmtAmount(r.total_amount, r.currency ?? 'USD')}
        </span>
      ),
    },
    {
      key: 'amount_paid',
      header: isAr ? 'المدفوع' : 'Paid',
      align: 'right',
      render: r => (
        <span className="tabular-nums">
          {fmtAmount(r.amount_paid ?? 0, r.currency ?? 'USD')}
        </span>
      ),
    },
    {
      key: 'id',
      header: t('common.actions', lang),
      render: r => (
        <div className="flex gap-2 items-center">
          {canSettleSupplierInvoice(r) && hasPermission('finance','create') && (
            <button
              onClick={e => { e.stopPropagation(); openPayModal(r); }}
              className="inline-flex items-center gap-1 text-xs text-erp-primary hover:underline font-medium">
              <CreditCard size={12} /> {isAr ? 'دفع' : 'Pay'}
            </button>
          )}
          {r.status === 'draft' && !r.journal_entry_id && hasPermission('procurement','delete') && <button
            onClick={e => { e.stopPropagation(); setDeleteTarget(r); }}
            className="inline-flex items-center gap-1 text-xs text-red-500 hover:text-red-700"
            title={isAr ? 'حذف' : 'Delete'}>
            <Trash2 size={12} />
          </button>}
        </div>
      ),
    },
  ];

  return (
    <Shell title={t('procurement.si', lang)}>
      <div className="space-y-4">
        {msg && (
          <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg flex justify-between">
            <span>{msg}</span>
            <button onClick={() => setMsg('')} className="text-red-400 hover:text-red-600 ms-2">×</button>
          </div>
        )}

        <div className="flex flex-wrap gap-2 items-center justify-between">
          <div className="flex flex-wrap gap-2 items-center">
            <SearchBar value={search} onChange={setSearch} placeholder={`${t('common.search', lang)}…`} />
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary">
              <option value="">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
              <option value="draft">{isAr ? 'مسودة' : 'Draft'}</option>
              <option value="pending">{isAr ? 'معلق' : 'Pending'}</option>
              <option value="partially_paid">{isAr ? 'مدفوع جزئياً' : 'Partially Paid'}</option>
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
          <button
            onClick={() => { resetForm(); setDrawerOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {t('procurement.addSI', lang)}
          </button>
        </div>

        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading}
          emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25}
          exportFilename="supplier-invoices" lang={lang} onRowClick={(row: any) => navigate(`/erp/procurement/supplier-invoices/${row.id}`)} />
      </div>

      {/* New SI Drawer */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={t('procurement.addSI', lang)}
        footer={
          <>
            <button onClick={() => setDrawerOpen(false)}
              className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">
              {t('common.cancel', lang)}
            </button>
            <button onClick={handleCreate} disabled={saving || !form.supplier_id || !form.total_amount}
              className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">
              {saving ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  {t('common.loading', lang)}
                </span>
              ) : t('common.save', lang)}
            </button>
          </>
        }>
        <div className="space-y-4">
          <FormField as="select" label={t('procurement.supplier', lang)} required
            value={form.supplier_id} onChange={e => setForm(p => ({ ...p, supplier_id: e.target.value, po_id:'', grn_id:'' }))}>
            <option value="">— {isAr ? 'اختر المورد' : 'Select Supplier'} —</option>
            {suppliers.map(s => <option key={s.id} value={s.id}>{isAr ? s.name_ar || s.name : s.name}</option>)}
          </FormField>

          <FormField as="select" label={isAr ? 'أمر الشراء' : 'Purchase order'} value={form.po_id} onChange={e => {
            const po = orders.find(o=>o.id===e.target.value);
            setForm(p=>({...p,po_id:e.target.value,grn_id:'',supplier_id:po?.supplier_id||p.supplier_id,currency:po?.currency||p.currency,
              exchange_rate:po?.currency==='QAR'?'1':po?.currency==='USD'?String(usdRate??''):p.exchange_rate,total_amount:po?String(po.total_amount):'',freight_cost:''}));
          }}>
            <option value="">{isAr?'بدون أمر شراء':'Without PO'}</option>
            {orders.filter(o=>!['draft','cancelled'].includes(o.status)&&(!form.supplier_id||o.supplier_id===form.supplier_id)).map(o=><option key={o.id} value={o.id}>{o.po_number} — {fmtAmount(o.total_amount,o.currency)}</option>)}
          </FormField>
          <FormField as="select" label={t('procurement.grnNumber', lang)}
            value={form.grn_id} onChange={e => setForm(p => ({ ...p, grn_id: e.target.value }))}>
            <option value="">— {isAr ? 'بدون وصل استلام' : 'Without GRN'} —</option>
            {grns.filter(g=>(!form.supplier_id||g.supplier_id===form.supplier_id)&&(!form.po_id||g.po_id===form.po_id)).map(g => <option key={g.id} value={g.id}>{g.grn_number} — {fmtDate(g.receipt_date)}</option>)}
          </FormField>

          <FormField label={isAr ? 'رقم فاتورة المورد' : 'Supplier Invoice Ref.'}
            value={form.supplier_ref} onChange={e => setForm(p => ({ ...p, supplier_ref: e.target.value }))}
            placeholder={isAr ? 'اختياري' : 'Optional'} />

          <div className="grid grid-cols-2 gap-3">
            <FormField label={isAr ? 'تاريخ الفاتورة' : 'Invoice Date'} type="date"
              value={form.invoice_date} onChange={e => setForm(p => ({ ...p, invoice_date: e.target.value }))} />
            <FormField label={t('sales.dueDate', lang)} type="date"
              value={form.due_date} onChange={e => setForm(p => ({ ...p, due_date: e.target.value }))} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <FormField as="select" label={isAr ? 'العملة' : 'Currency'}
              value={form.currency} onChange={e => handleCurrencyChange(e.target.value as CurrencyCode)}>
              {CURRENCIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </FormField>
            {['EUR','GBP'].includes(form.currency) && (
              <FormField
                label={isAr ? `سعر الصرف (${form.currency}/ر.ق)` : `Rate (${form.currency}/QAR)`}
                type="number" min="0.01" step="0.0001"
                value={form.exchange_rate} readOnly={form.currency === 'USD'}
                hint={form.currency === 'USD' ? (isAr ? 'من إعدادات الشركة' : 'From Company Settings') : undefined}
                onChange={e => setForm(p => ({ ...p, exchange_rate: e.target.value }))} />
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <FormField
              label={`${isAr ? 'الإجمالي' : 'Total Amount'} (${form.currency})`}
              type="number" min="0" step="0.01" required
              value={form.total_amount}
              onChange={e => setForm(p => ({ ...p, total_amount: e.target.value }))} />
            <FormField
              label={`${isAr ? 'تكلفة الشحن' : 'Freight'} (${form.currency})`}
              type="number" min="0" step="0.01"
              value={form.freight_cost}
              onChange={e => setForm(p => ({ ...p, freight_cost: e.target.value }))} />
          </div>

          {form.currency !== 'QAR' && form.total_amount && (
            <div className="text-xs text-erp-muted bg-gray-50 dark:bg-gray-800 rounded-lg px-3 py-2">
              {isAr ? 'ما يعادل بالريال:' : 'QAR equivalent:'}{' '}
              <span className="font-medium text-erp-text">
                {Number(form.exchange_rate)>0 ? fmtQAR((parseFloat(form.total_amount) || 0) * Number(form.exchange_rate)) : '—'}
              </span>
            </div>
          )}

          <FormField as="textarea" label={t('common.notes', lang)}
            value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
        </div>
      </Drawer>

      {/* Record Payment Modal */}
      <Modal open={!!payModal} onClose={() => { setPayModal(null); setAttachFile(null); }}
        title={isAr ? 'تسجيل دفعة' : 'Record Payment'} size="sm"
        footer={
          <>
            <button onClick={() => { setPayModal(null); setAttachFile(null); }}
              className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">
              {t('common.cancel', lang)}
            </button>
            <button onClick={handlePay} disabled={saving || uploading}
              className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">
              {uploading ? (isAr ? 'جاري الرفع...' : 'Uploading...') : saving ? t('common.loading', lang) : t('common.confirm', lang)}
            </button>
          </>
        }>
        {payModal && (
          <div className="space-y-3">
            {msg && <div role="alert" className="rounded bg-red-50 p-2 text-sm text-red-700">{msg}</div>}
            <div className="text-xs text-erp-muted bg-gray-50 dark:bg-gray-800 rounded-lg px-3 py-2 space-y-1">
              <div className="flex justify-between">
                <span>{isAr ? 'الفاتورة:' : 'Invoice:'}</span>
                <span className="font-medium text-erp-text">{payModal.si_number}</span>
              </div>
              <div className="flex justify-between">
                <span>{isAr ? 'المتبقي:' : 'Due:'}</span>
                <span className="font-medium text-erp-text">
                  {fmtAmount(payModal.total_amount - (payModal.amount_paid ?? 0), payModal.currency ?? 'USD')}
                </span>
              </div>
              {payModal.currency !== 'QAR' && (
                <div className="flex justify-between">
                  <span>{isAr ? 'سعر الصرف:' : 'Rate:'}</span>
                  <span className="font-medium text-erp-text">
                    1 {payModal.currency} = {payModal.exchange_rate ?? '—'} QAR
                  </span>
                </div>
              )}
            </div>

            <FormField
              label={`${isAr ? 'المبلغ' : 'Amount'} (${payModal.currency ?? 'USD'})`}
              type="number" min="0" step="0.01" required
              value={payForm.amount} onChange={e => setPayForm(p => ({ ...p, amount: e.target.value }))} />

            <FormField as="select" label={t('common.method', lang)}
              value={payForm.method} onChange={e => setPayForm(p => ({ ...p, method: e.target.value }))}>
              <option value="bank_transfer">{t('common.bank_transfer', lang)}</option>
              <option value="cheque">{t('common.cheque', lang)}</option>
              <option value="cash">{t('common.cash', lang)}</option>
            </FormField>

            <FormField label={isAr ? 'تاريخ الدفع' : 'Payment Date'} type="date"
              value={payForm.payment_date} onChange={e => setPayForm(p => ({ ...p, payment_date: e.target.value }))} />

            {['cheque','bank_transfer'].includes(payForm.method)&&<FormField label={isAr?'اسم البنك':'Bank name'} required value={payForm.bank_name} onChange={e=>setPayForm(p=>({...p,bank_name:e.target.value}))}/>}
            <FormField label={payForm.method==='cheque'?(isAr?'رقم الشيك':'Cheque number'):payForm.method==='bank_transfer'?(isAr?'رقم الحوالة':'Transfer reference'):t('common.reference',lang)}
              value={payForm.bank_reference} onChange={e => setPayForm(p => ({ ...p, bank_reference: e.target.value }))} />

            <div>
              <label className="block text-xs font-medium text-erp-muted mb-1">
                {isAr ? 'إيصال الدفع (صورة أو PDF)' : 'Payment receipt (image or PDF)'}
              </label>
              <label className="flex items-center gap-2 cursor-pointer border border-dashed border-erp-border rounded-lg px-3 py-2 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
                <Paperclip size={14} className="text-erp-muted shrink-0" />
                <span className="text-sm text-erp-muted truncate">
                  {attachFile ? attachFile.name : (isAr ? 'اختر ملفًا...' : 'Choose file...')}
                </span>
                <input type="file" accept="image/jpeg,image/jpg,image/png,image/webp,application/pdf"
                  className="hidden" onChange={e => setAttachFile(e.target.files?.[0] ?? null)} />
              </label>
              {attachFile && (
                <button type="button" onClick={() => setAttachFile(null)}
                  className="mt-1 text-xs text-red-500 hover:underline">
                  {isAr ? 'حذف' : 'Remove'}
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirm */}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title={isAr ? 'حذف فاتورة المورد' : 'Delete Supplier Invoice'}
        message={isAr
          ? `هل أنت متأكد من حذف الفاتورة ${deleteTarget?.si_number}؟ لا يمكن التراجع.`
          : `Delete invoice ${deleteTarget?.si_number}? This cannot be undone.`}
        confirmLabel={isAr ? 'حذف' : 'Delete'}
        confirmClass="bg-red-600 hover:bg-red-700"
      />
    </Shell>
  );
}
