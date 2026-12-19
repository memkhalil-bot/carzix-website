import { useEffect, useRef, useState } from 'react';
import { Plus, CheckCircle, Shield } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchPaymentSubmissions, submitPayment, verifyPaymentSubmission, approvePaymentSubmission } from '../../api/payments';
import { fetchSalesInvoices } from '../../api/sales';
import type { PaymentSubmission, SalesInvoice, PaymentMethod } from '../../api/types';
import { fmtQAR, fmtDate, todayISO, uuid } from '../../lib/format';

export function PaymentSubmissionList() {
  const { lang } = useLang();
  const [rows, setRows] = useState<PaymentSubmission[]>([]);
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState({ invoice_id: '', amount: '', method: 'bank_transfer', payment_date: todayISO(), bank_reference: '', bank_name: '', cheque_date: '', notes: '' });
  const requestId = useRef(uuid());
  const initialInvoice = useRef(new URLSearchParams(window.location.search).get('invoice'));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([fetchPaymentSubmissions(), fetchSalesInvoices()])
      .then(([ps, inv]) => { setRows(ps); setInvoices(inv); const requested = initialInvoice.current; initialInvoice.current=null;
        if(requested){const target=inv.find(i=>i.id===requested&&i.status==='confirmed'&&(i as {currency?:string}).currency==='QAR'&&Number(i.amount_due)>0);if(target){requestId.current=uuid();setForm(p=>({...p,invoice_id:target.id,amount:String(target.amount_due)}));setDrawerOpen(true);}else setMsg(lang==='ar'?'الفاتورة المحددة غير مستحقة للدفع.':'Selected invoice is not eligible for payment.');} })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const payableInvoices=invoices.filter(i=>i.status==='confirmed'&&(i as {currency?:string}).currency==='QAR'&&Number(i.amount_due)>0);
  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    if(!r.invoice_id)return false;
    const inv=invoices.find(i=>i.id===r.invoice_id);
    if(q&&![r.reference_number,r.bank_reference,r.id,inv?.invoice_number,inv?.customer_name].some(v=>v?.toLowerCase().includes(q)))return false;
    if (statusFilter && r.status !== statusFilter) return false;
    if (dateFrom && r.payment_date < dateFrom) return false;
    if (dateTo && r.payment_date > dateTo) return false;
    return true;
  });

  const handleSubmit = async () => {
    if (saving) return;
    const inv=payableInvoices.find(i=>i.id===form.invoice_id);
    const amount=Number(form.amount);
    if(!inv||!Number.isFinite(amount)||amount<=0||amount>Number(inv.amount_due)||!form.payment_date){setMsg(lang==='ar'?'اختر فاتورة وأدخل مبلغًا صحيحًا لا يتجاوز الرصيد.':'Select an invoice and enter a valid amount within its balance.');return;}
    if(form.method!=='cash'&&!form.bank_reference.trim()){setMsg(lang==='ar'?'رقم المعاملة مطلوب.':'Transaction reference is required.');return;}
    if(['bank_transfer','cheque'].includes(form.method)&&!form.bank_name.trim()){setMsg(lang==='ar'?'اسم البنك مطلوب.':'Bank name is required.');return;}
    if(form.method==='cheque'&&!form.cheque_date){setMsg(lang==='ar'?'تاريخ استحقاق الشيك مطلوب.':'Cheque due date is required.');return;}
    const details=[form.method==='fawran'?'Rail: Fawran':null,form.bank_name.trim()?'Bank: '+form.bank_name.trim():null,form.method==='cheque'?'Cheque due: '+form.cheque_date:null,form.notes.trim()].filter(Boolean).join('\n');
    setSaving(true);
    try {
      await submitPayment({ invoice_id: form.invoice_id, amount, method: (form.method==='fawran'?'bank_transfer':form.method) as PaymentMethod, payment_date: form.payment_date, bank_reference: form.bank_reference.trim() || undefined, notes: details || undefined, idempotency_key: requestId.current });
      setDrawerOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleVerify = async (id: string) => {
    try { await verifyPaymentSubmission(id); load(); }
    catch (e: any) { setMsg(e.message); }
  };

  const handleApprove = async (id: string) => {
    try { await approvePaymentSubmission(id); load(); }
    catch (e: any) { setMsg(e.message); }
  };

  const columns: Column<PaymentSubmission>[] = [
    {key:'reference_number',header:lang==='ar'?'رقم سند الدفع':'Payment reference',render:r=>r.reference_number||r.id.slice(0,8)},
    { key: 'payment_date', header: lang === 'ar' ? 'تاريخ الدفع' : 'Date', render: r => fmtDate(r.payment_date) },
    { key: 'invoice_id', header: lang === 'ar' ? 'الفاتورة' : 'Invoice', render: r => { const inv = invoices.find(i => i.id === r.invoice_id); return inv?.invoice_number || r.invoice_id?.slice(0, 8) || '—'; } },
    { key: 'amount', header: lang === 'ar' ? 'المبلغ' : 'Amount', align: 'right', render: r => fmtQAR(r.amount) },
    { key: 'method', header: t('common.method', lang), render: r => r.method==='bank_transfer'&&r.notes?.includes('Rail: Fawran')?(lang==='ar'?'فورًا':'Fawran'):r.method==='pos'?(lang==='ar'?'بطاقة / POS':'Card / POS'):t('common.'+r.method,lang) },
    { key: 'bank_reference', header: t('common.reference', lang), render: r => <div>{r.bank_reference || '—'}{r.notes&&<div className="text-xs text-erp-muted whitespace-pre-line">{r.notes}</div>}</div> },
    { key: 'status', header: t('common.status', lang), render: r => <StatusPill status={r.status} label={r.status} /> },
    { key: 'id', header: t('common.actions', lang), render: r => (
      <div className="flex gap-2">
        {r.status === 'pending' && <button onClick={e => { e.stopPropagation(); handleVerify(r.id); }} className="inline-flex items-center gap-1 text-xs text-erp-primary hover:underline"><CheckCircle size={12} />{lang === 'ar' ? 'تحقق' : 'Verify'}</button>}
        {r.status === 'verified' && <button onClick={e => { e.stopPropagation(); handleApprove(r.id); }} className="inline-flex items-center gap-1 text-xs text-green-600 hover:underline"><Shield size={12} />{lang === 'ar' ? 'اعتماد' : 'Approve'}</button>}
      </div>
    ) },
  ];

  return (
    <Shell title={lang === 'ar' ? 'تقديم المدفوعات' : 'Payment Submissions'}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}

        <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-3 text-xs text-blue-700 dark:text-blue-300">
          {lang === 'ar'
            ? 'سير العمل: تقديم → تحقق → اعتماد → تسجيل محاسبي'
            : 'Workflow: Submit → Verify → Approve → Post to accounting'}
        </div>

        <div className="flex flex-wrap gap-2 items-center justify-between">
          <div className="flex flex-wrap gap-2 items-center">
            <SearchBar value={search} onChange={setSearch} />
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary">
              <option value="">{lang === 'ar' ? 'كل الحالات' : 'All Statuses'}</option>
              <option value="pending">{lang === 'ar' ? 'معلق' : 'Pending'}</option>
              <option value="verified">{lang === 'ar' ? 'محقق' : 'Verified'}</option>
              <option value="approved">{lang === 'ar' ? 'مؤكد' : 'Approved'}</option>
              <option value="rejected">{lang === 'ar' ? 'مرفوض' : 'Rejected'}</option>
            </select>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              title={lang === 'ar' ? 'من تاريخ' : 'From date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              title={lang === 'ar' ? 'إلى تاريخ' : 'To date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
          </div>
          <button onClick={() => { requestId.current=uuid(); setMsg(''); setForm({ invoice_id: '', amount: '', method: 'bank_transfer', payment_date: todayISO(), bank_reference: '', bank_name: '', cheque_date: '', notes: '' }); setDrawerOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {lang === 'ar' ? 'تقديم دفعة' : 'Submit Payment'}
          </button>
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="payments" lang={lang} />
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={lang === 'ar' ? 'تقديم دفعة جديدة' : 'Submit Payment'} width="w-[440px]"
        footer={<>
          <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleSubmit} disabled={saving||!form.invoice_id||!payableInvoices.length} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : lang === 'ar' ? 'تقديم' : 'Submit'}</button>
        </>}>
        <div className="space-y-4">
          {msg&&<p role="alert" className="text-sm text-red-700">{msg}</p>}
          {!payableInvoices.length&&<p role="status" className="text-sm text-erp-muted">{lang==='ar'?'لا توجد فواتير مؤكدة مستحقة للدفع.':'No confirmed outstanding invoices.'}</p>}
          <FormField as="select" label={lang === 'ar' ? 'الفاتورة' : 'Invoice'} required value={form.invoice_id} onChange={e => setForm(p => ({ ...p, invoice_id: e.target.value, amount: String(payableInvoices.find(i=>i.id===e.target.value)?.amount_due??'') }))}>
            <option value="">—</option>
            {payableInvoices.map(i => <option key={i.id} value={i.id}>{i.invoice_number} — {fmtQAR(i.amount_due)}</option>)}
          </FormField>
          <FormField label={lang === 'ar' ? 'المبلغ (ريال)' : 'Amount (QAR)'} type="number" min="0" step="0.01" required value={form.amount} onChange={e => setForm(p => ({ ...p, amount: e.target.value }))} />
          <FormField as="select" label={t('common.method', lang)} value={form.method} onChange={e => setForm(p => ({ ...p, method: e.target.value, bank_reference:'', bank_name:'', cheque_date:'' }))}>
            <option value="bank_transfer">{t('common.bank_transfer', lang)}</option>
            <option value="cheque">{t('common.cheque', lang)}</option>
            <option value="cash">{t('common.cash', lang)}</option>
            <option value="pos">{lang==='ar'?'بطاقة / POS':'Card / POS'}</option>
            <option value="fawran">{lang==='ar'?'فورًا (Fawran)':'Fawran'}</option>
          </FormField>
          <FormField label={lang === 'ar' ? 'تاريخ الدفع' : 'Payment Date'} type="date" value={form.payment_date} onChange={e => setForm(p => ({ ...p, payment_date: e.target.value }))} />
          {form.method!=='cash'&&<FormField required label={form.method==='cheque'?(lang==='ar'?'رقم الشيك':'Cheque number'):(lang==='ar'?'رقم المعاملة / الحوالة':'Transaction reference')} value={form.bank_reference} onChange={e=>setForm(p=>({...p,bank_reference:e.target.value}))}/>}
          {['bank_transfer','cheque'].includes(form.method)&&<FormField required label={lang==='ar'?'اسم البنك':'Bank name'} value={form.bank_name} onChange={e=>setForm(p=>({...p,bank_name:e.target.value}))}/>}
          {form.method==='cheque'&&<FormField required type="date" label={lang==='ar'?'تاريخ استحقاق الشيك':'Cheque due date'} value={form.cheque_date} onChange={e=>setForm(p=>({...p,cheque_date:e.target.value}))}/>}
          <p className="text-xs text-erp-muted">{lang==='ar'?'التحصيل لا يعتبر مؤكدًا إلا بعد التحقق والاعتماد. لا تدخل بيانات البطاقة السرية.':'Collection is not confirmed until verified and approved. Do not enter sensitive card details.'}</p>
          <FormField as="textarea" label={t('common.notes', lang)} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} rows={2} />
        </div>
      </Drawer>
    </Shell>
  );
}
