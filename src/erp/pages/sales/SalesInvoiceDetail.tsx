import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { ArrowLeft, Printer, CheckCircle, CreditCard, FileText, Clock } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { Modal } from '../../components/ui/Modal';
import { FormField } from '../../components/ui/FormField';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import {
  fetchSalesInvoice, confirmInvoice, recordPayment, fetchInvoicePrintData,
} from '../../api/sales';
import { fetchCompanySettings, type CompanySettings } from '../../api/settings';
import { buildInvoicePrint, type InvoicePrintData, type InvoicePrintLine } from '../../lib/invoicePrint';
import { printDocument } from '../../lib/print';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';
import type { PaymentMethod } from '../../api/types';

type TabId = 'lines' | 'payments';

interface LineItem {
  id: string; variant_id: string; quantity: number;
  unit_price: number; discount_pct: number; line_total: number;
  product_variants?: { size: string; sku: string; products?: { name: string; name_ar: string | null } };
}

interface PaymentSub {
  id: string; amount: number; method: PaymentMethod; payment_date: string;
  status: string; bank_reference: string | null; notes: string | null; created_at: string;
}

interface InvoiceDetail {
  id: string; invoice_number: string; customer_id: string; customer_name: string;
  status: string; issue_date: string; due_date: string;
  subtotal: number; vat_amount: number; total_amount: number;
  amount_paid: number; amount_due: number;
  order_id: string | null; dn_id: string | null; created_at: string;
  customers?: { name: string; name_ar: string | null; customer_number: string };
  sales_invoice_items?: LineItem[];
  payment_submissions?: PaymentSub[];
}

export function SalesInvoiceDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { lang, isAr } = useLang();
  const ar = isAr;
  const { hasPermission } = useAuth();

  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabId>('lines');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const [confirming, setConfirming] = useState(false);
  const [printLoading, setPrintLoading] = useState(false);
  const [companySettings, setCompanySettings] = useState<CompanySettings | null>(null);

  /* Payment modal state */
  const [payModal, setPayModal] = useState(false);
  const [payForm, setPayForm] = useState({
    amount: '', method: 'bank_transfer' as PaymentMethod,
    payment_date: todayISO(), bank_reference: '',
  });
  const [paying, setPaying] = useState(false);

  const load = () => {
    if (!id) return;
    setLoading(true);
    Promise.all([fetchSalesInvoice(id), fetchCompanySettings().catch(() => null)])
      .then(([inv, settings]) => {
        setInvoice(inv as InvoiceDetail);
        setCompanySettings(settings as CompanySettings | null);
      })
      .catch(e => setErr(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, [id]);

  const handleConfirm = async () => {
    if (!invoice) return;
    setConfirming(true); setMsg('');
    try {
      await confirmInvoice(invoice.id);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setConfirming(false); }
  };

  const handlePrint = async () => {
    if (!invoice) return;
    setPrintLoading(true); setMsg('');
    try {
      const data = await fetchInvoicePrintData(invoice.id);
      if (!data.lines.length) throw new Error(ar ? 'لا توجد أصناف في الفاتورة.' : 'No invoice items.');
      const html = buildInvoicePrint(
        data.invoice as InvoicePrintData,
        data.lines as InvoicePrintLine[],
        companySettings,
        lang,
        data.payments,
      );
      printDocument(html, `Invoice-${invoice.invoice_number}`, lang);
    } catch (e: any) { setMsg(e.message); }
    finally { setPrintLoading(false); }
  };

  const handleRecordPayment = async () => {
    if (!invoice) return;
    const amount = parseFloat(payForm.amount);
    if (!amount || amount <= 0) { setMsg(ar ? 'أدخل مبلغًا صحيحًا' : 'Enter a valid amount'); return; }
    if (amount > invoice.amount_due + 0.01) { setMsg(ar ? 'المبلغ يتجاوز الرصيد المستحق' : 'Amount exceeds outstanding balance'); return; }
    setPaying(true); setMsg('');
    try {
      await recordPayment({
        invoice_id: invoice.id, amount, method: payForm.method,
        payment_date: payForm.payment_date,
        bank_reference: payForm.bank_reference || undefined,
        idempotency_key: `${invoice.id}-${Date.now()}`,
      });
      setPayModal(false);
      setPayForm({ amount: '', method: 'bank_transfer', payment_date: todayISO(), bank_reference: '' });
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setPaying(false); }
  };

  const tabs: { id: TabId; labelEn: string; labelAr: string }[] = [
    { id: 'lines', labelEn: 'Line Items', labelAr: 'الأصناف' },
    { id: 'payments', labelEn: 'Payments', labelAr: 'المدفوعات' },
  ];

  if (loading) {
    return (
      <Shell title={ar ? 'تفاصيل الفاتورة' : 'Invoice Detail'}>
        <div className="flex items-center justify-center h-64 text-erp-muted">
          {ar ? 'جاري التحميل...' : 'Loading...'}
        </div>
      </Shell>
    );
  }

  if (err || !invoice) {
    return (
      <Shell title={ar ? 'تفاصيل الفاتورة' : 'Invoice Detail'}>
        <div className="text-red-600 text-sm p-4">{err || (ar ? 'الفاتورة غير موجودة' : 'Invoice not found')}</div>
      </Shell>
    );
  }

  const lines: LineItem[] = invoice.sales_invoice_items ?? [];
  const payments: PaymentSub[] = invoice.payment_submissions ?? [];
  const isOverdue = invoice.status === 'confirmed' && invoice.amount_due > 0 && invoice.due_date < todayISO();
  const canConfirm = invoice.status === 'draft' && hasPermission('sales', 'edit');
  const canPay = invoice.status === 'confirmed' && invoice.amount_due > 0.01 && hasPermission('sales', 'edit');

  const methodLabel = (m: PaymentMethod) => ({
    bank_transfer: ar ? 'تحويل بنكي' : 'Bank Transfer',
    cheque: ar ? 'شيك' : 'Cheque',
    cash: ar ? 'نقد' : 'Cash',
    card: ar ? 'بطاقة' : 'Card',
  }[m] ?? m);

  const payStatusConfig = (s: string) => ({
    pending: { label: ar ? 'بانتظار التحقق' : 'Pending', cls: 'bg-yellow-100 text-yellow-700' },
    verified: { label: ar ? 'محقق' : 'Verified', cls: 'bg-blue-100 text-blue-700' },
    approved: { label: ar ? 'معتمد' : 'Approved', cls: 'bg-green-100 text-green-700' },
    rejected: { label: ar ? 'مرفوض' : 'Rejected', cls: 'bg-red-100 text-red-700' },
    voided: { label: ar ? 'ملغى' : 'Voided', cls: 'bg-gray-100 text-gray-500' },
  }[s] ?? { label: s, cls: 'bg-gray-100 text-gray-500' });

  /* ------------------------------------------------------------------ */
  /* Lines tab                                                            */
  /* ------------------------------------------------------------------ */
  const lineCols: Column<LineItem>[] = [
    {
      key: 'variant_id', header: ar ? 'المنتج' : 'Product',
      render: l => {
        const pv = l.product_variants;
        const name = pv?.products ? (ar ? (pv.products.name_ar ?? pv.products.name) : pv.products.name) : '—';
        return (
          <div>
            <div className="font-medium text-erp-text text-sm">{name}</div>
            <div className="text-xs text-erp-muted font-mono">{pv?.sku ?? ''} · {pv?.size ?? ''}</div>
          </div>
        );
      },
    },
    { key: 'quantity', header: ar ? 'الكمية' : 'Qty', className: 'text-end', render: l => l.quantity.toLocaleString() },
    { key: 'unit_price', header: ar ? 'سعر الوحدة' : 'Unit Price', className: 'text-end', render: l => fmtQAR(l.unit_price) },
    {
      key: 'discount_pct', header: ar ? 'الخصم' : 'Disc.',
      className: 'text-end',
      render: l => l.discount_pct > 0 ? `${l.discount_pct}%` : '—',
    },
    { key: 'line_total', header: ar ? 'الإجمالي' : 'Total', className: 'text-end font-semibold', render: l => fmtQAR(l.line_total) },
  ];

  /* ------------------------------------------------------------------ */
  /* Payments tab                                                         */
  /* ------------------------------------------------------------------ */
  const paymentCols: Column<PaymentSub>[] = [
    { key: 'payment_date', header: ar ? 'التاريخ' : 'Date', render: p => fmtDate(p.payment_date) },
    { key: 'amount', header: ar ? 'المبلغ' : 'Amount', className: 'text-end font-semibold', render: p => fmtQAR(p.amount) },
    { key: 'method', header: ar ? 'طريقة الدفع' : 'Method', render: p => methodLabel(p.method) },
    {
      key: 'status', header: ar ? 'الحالة' : 'Status',
      render: p => {
        const cfg = payStatusConfig(p.status);
        return <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cfg.cls}`}>{cfg.label}</span>;
      },
    },
    {
      key: 'bank_reference', header: ar ? 'المرجع' : 'Reference',
      render: p => p.bank_reference ? <span className="font-mono text-xs">{p.bank_reference}</span> : '—',
    },
    {
      key: 'notes', header: ar ? 'ملاحظات' : 'Notes',
      render: p => p.notes ? <span className="text-sm text-erp-muted">{p.notes}</span> : '—',
    },
  ];

  return (
    <Shell title={`${ar ? 'فاتورة' : 'Invoice'} ${invoice.invoice_number}`}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 px-4 py-2 rounded-lg">{msg}</div>}

        {/* Back + header */}
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={() => navigate('/erp/sales/invoices')}
            className="p-1.5 rounded-lg hover:bg-gray-100 text-erp-muted hover:text-erp-text transition-colors">
            <ArrowLeft size={18} />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold text-erp-text">{invoice.invoice_number}</h1>
            <p className="text-sm text-erp-muted">{invoice.customer_name}</p>
          </div>
          <StatusPill status={invoice.status} lang={lang} />
          {isOverdue && (
            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700">
              {ar ? 'متأخر' : 'Overdue'}
            </span>
          )}

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            <button onClick={handlePrint} disabled={printLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-erp-border text-sm text-erp-text hover:bg-gray-50 disabled:opacity-50">
              <Printer size={14} /> {ar ? 'طباعة' : 'Print'}
            </button>
            {canConfirm && (
              <button onClick={handleConfirm} disabled={confirming}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium disabled:opacity-50">
                <CheckCircle size={14} />
                {confirming ? (ar ? 'جاري...' : 'Processing...') : (ar ? 'تأكيد الفاتورة' : 'Confirm Invoice')}
              </button>
            )}
            {canPay && (
              <button onClick={() => setPayModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-600 hover:bg-green-700 text-white text-sm font-medium">
                <CreditCard size={14} /> {ar ? 'تسجيل دفعة' : 'Record Payment'}
              </button>
            )}
          </div>
        </div>

        {/* Summary cards */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: ar ? 'المجموع قبل الضريبة' : 'Subtotal', value: fmtQAR(invoice.subtotal), cls: '' },
            { label: ar ? 'ضريبة القيمة المضافة' : 'VAT (15%)', value: fmtQAR(invoice.vat_amount), cls: '' },
            { label: ar ? 'الإجمالي' : 'Total', value: fmtQAR(invoice.total_amount), cls: 'font-bold' },
            { label: ar ? 'المدفوع' : 'Paid', value: fmtQAR(invoice.amount_paid), cls: 'text-green-700' },
            { label: ar ? 'المستحق' : 'Outstanding', value: fmtQAR(invoice.amount_due), cls: invoice.amount_due > 0.01 ? 'text-red-600 font-bold' : 'text-green-600' },
          ].map(c => (
            <div key={c.label} className="bg-white rounded-xl border border-erp-border p-3">
              <div className="text-xs text-erp-muted mb-0.5">{c.label}</div>
              <div className={`text-lg font-semibold ${c.cls}`}>{c.value}</div>
            </div>
          ))}
        </div>

        {/* Invoice details panel */}
        <div className="bg-white rounded-xl border border-erp-border p-4 grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div>
            <div className="text-erp-muted text-xs mb-0.5">{ar ? 'العميل' : 'Customer'}</div>
            <div className="font-medium">{invoice.customer_name}</div>
            {invoice.customers?.customer_number && (
              <div className="text-erp-muted text-xs font-mono">{invoice.customers.customer_number}</div>
            )}
          </div>
          <div>
            <div className="text-erp-muted text-xs mb-0.5">{ar ? 'تاريخ الإصدار' : 'Issue Date'}</div>
            <div className="font-medium">{fmtDate(invoice.issue_date)}</div>
          </div>
          <div>
            <div className="text-erp-muted text-xs mb-0.5">{ar ? 'تاريخ الاستحقاق' : 'Due Date'}</div>
            <div className={`font-medium ${isOverdue ? 'text-red-600' : ''}`}>{fmtDate(invoice.due_date)}</div>
          </div>
          <div>
            <div className="text-erp-muted text-xs mb-0.5">{ar ? 'تاريخ الإنشاء' : 'Created'}</div>
            <div className="font-medium">{fmtDate(invoice.created_at)}</div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-erp-border">
          {tabs.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px flex items-center gap-1.5 ${
                tab === t.id
                  ? 'border-erp-primary text-erp-primary'
                  : 'border-transparent text-erp-muted hover:text-erp-text'
              }`}>
              {t.id === 'lines' ? <FileText size={13} /> : <Clock size={13} />}
              {ar ? t.labelAr : t.labelEn}
              <span className={`text-xs rounded-full px-1.5 py-0 ${tab === t.id ? 'bg-erp-primary/10 text-erp-primary' : 'bg-gray-100 text-erp-muted'}`}>
                {t.id === 'lines' ? lines.length : payments.length}
              </span>
            </button>
          ))}
        </div>

        {/* Lines tab */}
        {tab === 'lines' && (
          <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
            <DataTable data={lines} columns={lineCols} keyField="id"
              loading={false} emptyMessage={ar ? 'لا توجد أصناف' : 'No line items'}
              lang={lang} defaultPageSize={25} />
            {/* Totals footer */}
            <div className="border-t border-erp-border px-4 py-3 flex flex-col items-end gap-1 text-sm">
              <div className="flex gap-8">
                <span className="text-erp-muted">{ar ? 'المجموع قبل الضريبة' : 'Subtotal'}</span>
                <span className="font-medium tabular-nums">{fmtQAR(invoice.subtotal)}</span>
              </div>
              <div className="flex gap-8">
                <span className="text-erp-muted">{ar ? 'ضريبة القيمة المضافة (15%)' : 'VAT (15%)'}</span>
                <span className="font-medium tabular-nums">{fmtQAR(invoice.vat_amount)}</span>
              </div>
              <div className="flex gap-8 border-t border-erp-border pt-1 mt-1">
                <span className="font-semibold text-erp-text">{ar ? 'الإجمالي' : 'Total'}</span>
                <span className="font-bold text-erp-text tabular-nums">{fmtQAR(invoice.total_amount)}</span>
              </div>
            </div>
          </div>
        )}

        {/* Payments tab */}
        {tab === 'payments' && (
          <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
            <DataTable data={payments} columns={paymentCols} keyField="id"
              loading={false} emptyMessage={ar ? 'لا توجد مدفوعات مسجلة' : 'No payments recorded'}
              lang={lang} defaultPageSize={25} />
            {payments.length > 0 && (
              <div className="border-t border-erp-border px-4 py-3 flex justify-end text-sm">
                <div className="flex gap-8">
                  <span className="font-semibold text-erp-text">{ar ? 'إجمالي المدفوع' : 'Total Paid'}</span>
                  <span className="font-bold text-green-700 tabular-nums">{fmtQAR(invoice.amount_paid)}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Record Payment Modal */}
      <Modal open={payModal} onClose={() => { setPayModal(false); setMsg(''); }}
        title={ar ? 'تسجيل دفعة' : 'Record Payment'}>
        <div className="space-y-4">
          {msg && <div className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded-lg">{msg}</div>}
          <div className="bg-blue-50 rounded-lg px-3 py-2 text-sm text-blue-700">
            {ar ? 'الرصيد المستحق:' : 'Outstanding balance:'} <span className="font-bold">{fmtQAR(invoice.amount_due)}</span>
          </div>
          <FormField label={ar ? 'المبلغ (QAR)' : 'Amount (QAR)'} required
            value={payForm.amount} type="number"
            onChange={e => setPayForm(p => ({ ...p, amount: e.target.value }))} />
          <FormField as="select" label={ar ? 'طريقة الدفع' : 'Payment Method'} required
            value={payForm.method}
            onChange={e => setPayForm(p => ({ ...p, method: e.target.value as PaymentMethod }))}>
            <option value="bank_transfer">{ar ? 'تحويل بنكي' : 'Bank Transfer'}</option>
            <option value="cheque">{ar ? 'شيك' : 'Cheque'}</option>
            <option value="cash">{ar ? 'نقد' : 'Cash'}</option>
            <option value="card">{ar ? 'بطاقة' : 'Card'}</option>
          </FormField>
          <FormField label={ar ? 'تاريخ الدفع' : 'Payment Date'} required
            value={payForm.payment_date} type="date"
            onChange={e => setPayForm(p => ({ ...p, payment_date: e.target.value }))} />
          <FormField label={ar ? 'المرجع البنكي' : 'Bank Reference'}
            value={payForm.bank_reference}
            onChange={e => setPayForm(p => ({ ...p, bank_reference: e.target.value }))} />
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => { setPayModal(false); setMsg(''); }}
              className="px-4 py-2 text-sm border border-erp-border rounded-lg text-erp-text hover:bg-gray-50">
              {ar ? 'إلغاء' : 'Cancel'}
            </button>
            <button onClick={handleRecordPayment} disabled={paying}
              className="px-4 py-2 text-sm bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium disabled:opacity-50">
              {paying
                ? <span className="flex items-center gap-2"><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /></span>
                : (ar ? 'تسجيل الدفعة' : 'Record Payment')}
            </button>
          </div>
        </div>
      </Modal>
    </Shell>
  );
}
