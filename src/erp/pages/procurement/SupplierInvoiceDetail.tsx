import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { ArrowLeft, DollarSign, CheckCircle, AlertCircle, Globe, Printer } from 'lucide-react';
import { SupplierReturnPanel } from './SupplierReturnPanel';
import { SupplierAdvancePanel } from '../../components/procurement/SupplierAdvancePanel';
import { Shell } from '../../components/layout/Shell';
import { StatusPill } from '../../components/ui/StatusPill';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { fetchSupplierInvoice, recordSupplierPayment } from '../../api/procurement';
import { fetchCompanySettings, getCompanyDisplayName } from '../../api/settings';
import { printPaymentVoucher } from '../../lib/vouchers';
import { fmtQAR, uuid } from '../../lib/format';
import { canSettleSupplierInvoice, validSupplierPayment, supplierPaymentRate, procurementError } from '../../lib/procurementValidation';

export default function SupplierInvoiceDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { lang } = useLang();
  const ar = lang === 'ar';
  const { hasPermission } = useAuth();

  const [si, setSi] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Payment modal
  const [paymentKey, setPaymentKey] = useState('');
  const [showPayModal, setShowPayModal] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'bank_transfer' | 'cheque' | 'cash' | 'card'>('bank_transfer');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payRef, setPayRef] = useState('');
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchSupplierInvoice(id)
      .then(setSi)
      .catch(() => setError(ar ? 'فشل تحميل فاتورة المورد' : 'Failed to load supplier invoice'))
      .finally(() => setLoading(false));
  }, [id]);

  const handlePay = async () => {
    if (!si) return;
    const amount = parseFloat(payAmount);
    if (!canSettleSupplierInvoice(si) || !hasPermission('finance','create')) { setError(procurementError({message:'SUPPLIER_PAYMENT_INVOICE_NOT_POSTED'}, ar)); return; }
    if (!validSupplierPayment(amount, outstanding)) { setError(procurementError({message:'SUPPLIER_PAYMENT_EXCEEDS_DUE'}, ar)); return; }
    setPaying(true);
    try {
      await recordSupplierPayment({ si_id: si.id, amount, currency: si.currency ?? 'QAR', exchange_rate: supplierPaymentRate(si.currency ?? 'QAR', si.exchange_rate), method: payMethod, payment_date: payDate, bank_reference: payRef || undefined, idempotency_key: paymentKey });
      const updated = await fetchSupplierInvoice(si.id);
      setSi(updated);
      setShowPayModal(false);
      setPayAmount(''); setPayRef('');
    } catch (e: unknown) {
      setError(procurementError(e, ar));
    } finally {
      setPaying(false);
    }
  };

  const displayAmount = (value: number) => si?.currency === 'QAR' ? fmtQAR(value) : `${si?.currency ?? ''} ${Number(value).toFixed(2)}`;
  const payments: any[] = si?.supplier_payments ?? [];
  const outstanding = si ? Number(si.amount_due ?? (si.total_amount - si.amount_paid)) : 0;

  const printActualPayment = async (row: any) => {
    try {
      const settings = await fetchCompanySettings();
      const escape = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] ?? c));
      printPaymentVoucher({ number: escape(row.sp_number), date: row.payment_date, paidTo: escape(si.supplier_name),
        amount: Number(row.amount), currency: row.currency, exchangeRate: Number(row.exchange_rate),
        amountQar: Number(row.amount_qar), method: escape(row.method), reference: escape(row.bank_reference) || null,
        invoiceNumber: escape(si.si_number), notes: escape(row.notes) || null, companyName: escape(getCompanyDisplayName(settings,lang)) });
    } catch (e) { setError(procurementError(e, ar)); }
  };
  const paymentCols: Column<any>[] = [
    { key: 'payment_date', header: ar ? 'تاريخ الدفع' : 'Date', render: (row) => row.payment_date?.slice(0, 10) },
    { key: 'amount', header: ar ? 'المبلغ' : 'Amount', className: 'text-end tabular-nums', render: (row) => row.currency === 'QAR' ? fmtQAR(row.amount) : `${row.currency} ${Number(row.amount).toFixed(2)}` },
    { key: 'method', header: ar ? 'طريقة الدفع' : 'Method', render: (row) => row.method?.replace('_', ' ') },
    { key: 'reference', header: ar ? 'المرجع' : 'Reference', render: (row) => row.bank_reference ?? '—' },
    { key: 'status', header: ar ? 'الحالة' : 'Status', render: (row) => <StatusPill status={row.journal_entry_id ? 'posted' : 'unverified'} lang={lang} /> },
    { key: 'id', header: ar ? 'الإجراءات' : 'Actions', render: row => row.journal_entry_id ? <button type="button" onClick={() => printActualPayment(row)} className="flex items-center gap-1 text-xs text-erp-primary"><Printer size={14}/>{ar ? 'سند صرف' : 'Voucher'}</button> : '—' },
  ];

  if (loading) return <Shell title={ar ? 'فاتورة المورد' : 'Supplier Invoice'}><div className="p-6 text-erp-muted text-sm">{ar ? 'جارٍ التحميل...' : 'Loading...'}</div></Shell>;
  if (!si) return <Shell title={ar ? 'فاتورة المورد' : 'Supplier Invoice'}><div className="p-6 text-red-500 text-sm">{error || (ar ? 'غير موجود' : 'Not found')}</div></Shell>;

  return (
    <Shell title={`${ar ? 'فاتورة مورد' : 'Supplier Invoice'} ${si.si_number}`}>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate('/erp/procurement/supplier-invoices')} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
              <ArrowLeft className="w-5 h-5 text-erp-muted" />
            </button>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold text-erp-text">{si.si_number}</h1>
                <StatusPill status={si.status} lang={lang} />
              </div>
              <p className="text-sm text-erp-muted mt-1">{si.suppliers?.name ?? si.supplier_name}</p>
            </div>
          </div>
          {canSettleSupplierInvoice(si) && hasPermission('finance', 'create') && (
            <button
              onClick={() => { setPaymentKey(uuid()); setPayAmount(String(outstanding)); setShowPayModal(true); }}
              className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
            >
              {ar ? 'تسجيل دفعة' : 'Record Payment'}
            </button>
          )}
        </div>

        {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-sm">{error}</div>}

        {!si.journal_entry_id && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{ar ? 'الفاتورة غير مرحلة. يمكن تسجيل دفعة مقدمة من أمر الشراء المرتبط.' : 'Invoice not posted. Record an advance from the linked purchase order.'}</p>}
        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <StatCard title={ar ? 'صافي الفاتورة بعد خصم المرتجعات' : 'Invoice net of AP credits'} value={displayAmount(si.total_amount)} icon={DollarSign} />
          <StatCard title={ar ? 'المدفوع' : 'Paid'} value={displayAmount(si.amount_paid)} icon={CheckCircle} />
          <StatCard title={ar ? 'المتبقي' : 'Outstanding'} value={displayAmount(outstanding)} icon={AlertCircle} />
          <StatCard title={ar ? 'العملة' : 'Currency'} value={si.currency} icon={Globe} />
        </div>

        <SupplierAdvancePanel poId={si.po_id} grnId={si.grn_id} invoiceId={si.id} eligible={canSettleSupplierInvoice(si)} outstanding={outstanding} onApplied={() => { fetchSupplierInvoice(si.id).then(setSi).catch(e=>setError(procurementError(e,ar))); }} />
        {hasPermission('finance','view')&&hasPermission('procurement','view')&&<SupplierReturnPanel invoice={si} onPosted={()=>{fetchSupplierInvoice(si.id).then(setSi).catch(e=>setError(procurementError(e,ar)));}}/>}
        {/* Details */}
        <div className="bg-white rounded-xl border border-erp-border p-6">
          <h2 className="text-lg font-semibold text-erp-text mb-4">{ar ? 'تفاصيل الفاتورة' : 'Invoice Details'}</h2>
          <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <dt className="text-xs text-erp-muted mb-1">{ar ? 'المورد' : 'Supplier'}</dt>
              <dd className="text-sm font-medium text-erp-text">{si.suppliers?.name ?? si.supplier_name}</dd>
            </div>
            <div>
              <dt className="text-xs text-erp-muted mb-1">{ar ? 'مرجع المورد' : 'Supplier Ref'}</dt>
              <dd className="text-sm font-mono text-erp-text">{si.supplier_ref ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-erp-muted mb-1">{ar ? 'تاريخ الفاتورة' : 'Invoice Date'}</dt>
              <dd className="text-sm text-erp-text">{si.invoice_date?.slice(0, 10)}</dd>
            </div>
            <div>
              <dt className="text-xs text-erp-muted mb-1">{ar ? 'تاريخ الاستحقاق' : 'Due Date'}</dt>
              <dd className="text-sm text-erp-text">{si.due_date?.slice(0, 10) ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-erp-muted mb-1">{ar ? 'الإجمالي الفرعي' : 'Subtotal'}</dt>
              <dd className="text-sm tabular-nums text-erp-text">{fmtQAR(si.subtotal)}</dd>
            </div>
            {si.freight_cost > 0 && (
              <div>
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'الشحن' : 'Freight'}</dt>
                <dd className="text-sm tabular-nums text-erp-text">{fmtQAR(si.freight_cost)}</dd>
              </div>
            )}
            {si.other_costs > 0 && (
              <div>
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'تكاليف أخرى' : 'Other Costs'}</dt>
                <dd className="text-sm tabular-nums text-erp-text">{fmtQAR(si.other_costs)}</dd>
              </div>
            )}
            {si.po_id && (
              <div>
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'أمر الشراء' : 'Purchase Order'}</dt>
                <dd className="text-sm text-erp-text">
                  <button onClick={() => navigate(`/erp/procurement/purchase-orders/${si.po_id}`)} className="text-erp-primary hover:underline text-xs">
                    {ar ? 'عرض' : 'View PO'}
                  </button>
                </dd>
              </div>
            )}
            {si.notes && (
              <div className="col-span-2">
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'ملاحظات' : 'Notes'}</dt>
                <dd className="text-sm text-erp-text">{si.notes}</dd>
              </div>
            )}
          </dl>
        </div>

        {/* Payments */}
        <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
          <div className="p-4 border-b border-erp-border">
            <h2 className="font-semibold text-erp-text">{ar ? 'المدفوعات' : 'Payments'}</h2>
          </div>
          <DataTable columns={paymentCols} data={payments} loading={false} keyField="id" lang={lang} emptyMessage={ar ? 'لا توجد مدفوعات' : 'No payments recorded'} />
        </div>
      </div>

      {/* Payment Modal */}
      {showPayModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-semibold text-erp-text">{ar ? 'تسجيل دفعة' : 'Record Payment'}</h3>
            {error && <div role="alert" className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</div>}
            <div>
              <label className="block text-xs font-medium text-erp-text mb-1">{ar ? 'المبلغ' : 'Amount'}</label>
              <input type="number" value={payAmount} onChange={e => setPayAmount(e.target.value)} max={outstanding}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary" />
              <p className="text-xs text-erp-muted mt-1">{ar ? `المتبقي: ` : 'Outstanding: '}{displayAmount(outstanding)}</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-erp-text mb-1">{ar ? 'طريقة الدفع' : 'Method'}</label>
              <select value={payMethod} onChange={e => setPayMethod(e.target.value as any)}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary">
                <option value="bank_transfer">{ar ? 'تحويل بنكي' : 'Bank Transfer'}</option>
                <option value="cheque">{ar ? 'شيك' : 'Cheque'}</option>
                <option value="cash">{ar ? 'نقدي' : 'Cash'}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-erp-text mb-1">{ar ? 'التاريخ' : 'Date'}</label>
              <input type="date" value={payDate} onChange={e => setPayDate(e.target.value)}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            </div>
            <div>
              <label className="block text-xs font-medium text-erp-text mb-1">{ar ? 'المرجع البنكي' : 'Bank Reference'}</label>
              <input type="text" value={payRef} onChange={e => setPayRef(e.target.value)}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button onClick={() => setShowPayModal(false)} className="border border-erp-border px-4 py-2 rounded-lg text-sm">{ar ? 'إلغاء' : 'Cancel'}</button>
              <button onClick={handlePay} disabled={paying}
                className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50">
                {paying ? (ar ? 'جارٍ التسجيل...' : 'Saving...') : (ar ? 'تسجيل' : 'Record')}
              </button>
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}
