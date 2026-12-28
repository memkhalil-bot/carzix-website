import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import {
  ArrowLeft, Building2, Phone, FileText,
  TrendingDown, DollarSign, AlertCircle, Calendar, ShoppingCart, Download,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StatusPill } from '../../components/ui/StatusPill';
import { useLang } from '../../contexts/LangContext';
import { fmtQAR } from '../../lib/format';
import { exportCsv } from '../../lib/export';
import {
  fetchSupplierById, fetchSupplierFinancials,
  type SupplierFinancialSummary,
} from '../../api/suppliers';
import type { Supplier } from '../../api/types';

type TabId = 'profile' | 'orders' | 'financials';

export function SupplierDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { lang } = useLang();
  const ar = lang === 'ar';

  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>('profile');

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchSupplierById(id)
      .then(setSupplier)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  const tabs: { id: TabId; labelEn: string; labelAr: string }[] = [
    { id: 'profile',    labelEn: 'Profile',          labelAr: 'الملف الشخصي' },
    { id: 'orders',     labelEn: 'Purchase Orders',  labelAr: 'أوامر الشراء' },
    { id: 'financials', labelEn: 'Financials',       labelAr: 'المالية' },
  ];

  return (
    <Shell title={ar ? 'تفاصيل المورد' : 'Supplier Details'}>
      <div className="space-y-6">
        {/* Back + header */}
        <div className="flex items-start gap-4">
          <button
            onClick={() => navigate('/erp/suppliers')}
            className="mt-0.5 p-1.5 rounded-lg border border-erp-border hover:bg-gray-50 text-erp-muted hover:text-erp-text transition-colors"
            aria-label={ar ? 'رجوع' : 'Back'}
          >
            <ArrowLeft size={16} className={ar ? 'rotate-180' : ''} />
          </button>
          <div className="flex-1 min-w-0">
            {loading ? (
              <div className="h-7 w-48 bg-gray-200 rounded animate-pulse" />
            ) : supplier ? (
              <div className="flex items-center gap-3 flex-wrap">
                <h1 className="text-xl font-bold text-erp-text truncate">
                  {ar ? (supplier.name_ar || supplier.name) : supplier.name}
                </h1>
                <span className="text-sm font-mono text-erp-muted">{supplier.supplier_number}</span>
                <StatusPill status={supplier.is_active ? 'active' : 'inactive'} lang={lang} />
              </div>
            ) : (
              <p className="text-sm text-red-600">{error}</p>
            )}
          </div>
        </div>

        {supplier && (
          <>
            {/* Tabs */}
            <div className="border-b border-erp-border">
              <div className="flex gap-0">
                {tabs.map(tb => (
                  <button
                    key={tb.id}
                    onClick={() => setTab(tb.id)}
                    className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                      tab === tb.id
                        ? 'border-erp-primary text-erp-primary'
                        : 'border-transparent text-erp-muted hover:text-erp-text'
                    }`}
                  >
                    {ar ? tb.labelAr : tb.labelEn}
                  </button>
                ))}
              </div>
            </div>

            {tab === 'profile'    && <ProfileTab    supplier={supplier} ar={ar} />}
            {tab === 'orders'     && <OrdersTab     supplierId={id!} ar={ar} />}
            {tab === 'financials' && <FinancialsTab supplierId={id!} supplier={supplier} ar={ar} />}
          </>
        )}
      </div>
    </Shell>
  );
}

// ─── Profile Tab ──────────────────────────────────────────────────────────────
function ProfileTab({ supplier, ar }: { supplier: Supplier; ar: boolean }) {
  const field = (label: string, value: React.ReactNode) => (
    <div className="space-y-1">
      <dt className="text-xs text-erp-muted">{label}</dt>
      <dd className="text-sm font-medium text-erp-text">{value || '—'}</dd>
    </div>
  );

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div className="bg-white rounded-xl border border-erp-border p-6 space-y-5">
        <div className="flex items-center gap-2 pb-3 border-b border-erp-border">
          <Building2 size={16} className="text-erp-primary" />
          <h3 className="font-semibold text-erp-text text-sm">{ar ? 'معلومات المورد' : 'Supplier Info'}</h3>
        </div>
        <dl className="grid grid-cols-2 gap-4">
          {field(ar ? 'رقم المورد' : 'Supplier #', supplier.supplier_number)}
          {field(ar ? 'الاسم (إنجليزي)' : 'Name (EN)', supplier.name)}
          {field(ar ? 'الاسم (عربي)' : 'Name (AR)', supplier.name_ar)}
          {field(ar ? 'الدولة' : 'Country', supplier.country)}
          {field(ar ? 'اسم جهة الاتصال' : 'Contact Person', supplier.contact_name)}
        </dl>
      </div>

      <div className="bg-white rounded-xl border border-erp-border p-6 space-y-5">
        <div className="flex items-center gap-2 pb-3 border-b border-erp-border">
          <Phone size={16} className="text-erp-primary" />
          <h3 className="font-semibold text-erp-text text-sm">{ar ? 'بيانات الاتصال والتعاملات' : 'Contact & Terms'}</h3>
        </div>
        <dl className="grid grid-cols-2 gap-4">
          {field(ar ? 'الهاتف' : 'Phone', supplier.phone ? (
            <a href={`tel:${supplier.phone}`} className="text-erp-primary hover:underline">{supplier.phone}</a>
          ) : null)}
          {field(ar ? 'البريد الإلكتروني' : 'Email', supplier.email ? (
            <span className="text-erp-primary text-xs break-all">{supplier.email}</span>
          ) : null)}
          {field(ar ? 'العملة' : 'Currency', supplier.currency)}
          {field(ar ? 'شروط الدفع' : 'Payment Terms', supplier.payment_terms ? `${supplier.payment_terms} ${ar ? 'يوم' : 'days'}` : '—')}
          {field(ar ? 'الحالة' : 'Status', <StatusPill status={supplier.is_active ? 'active' : 'inactive'} lang={ar ? 'ar' : 'en'} />)}
        </dl>
        {supplier.notes && (
          <div className="pt-3 border-t border-erp-border">
            <p className="text-xs text-erp-muted mb-1">{ar ? 'ملاحظات' : 'Notes'}</p>
            <p className="text-sm text-erp-text whitespace-pre-wrap">{supplier.notes}</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Orders Tab ───────────────────────────────────────────────────────────────
function OrdersTab({ supplierId, ar }: { supplierId: string; ar: boolean }) {
  const [summary, setSummary] = useState<SupplierFinancialSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchSupplierFinancials(supplierId)
      .then(setSummary)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [supplierId]);

  const statusColor: Record<string, string> = {
    draft:     'bg-gray-100 text-gray-600',
    confirmed: 'bg-sky-100 text-sky-700',
    partial:   'bg-yellow-100 text-yellow-700',
    received:  'bg-green-100 text-green-700',
    cancelled: 'bg-gray-100 text-gray-400',
    closed:    'bg-gray-100 text-gray-500',
  };
  const statusLabel: Record<string, { en: string; ar: string }> = {
    draft:     { en: 'Draft',      ar: 'مسودة' },
    confirmed: { en: 'Confirmed',  ar: 'مؤكد' },
    partial:   { en: 'Partial',    ar: 'جزئي' },
    received:  { en: 'Received',   ar: 'مستلم' },
    cancelled: { en: 'Cancelled',  ar: 'ملغى' },
    closed:    { en: 'Closed',     ar: 'مغلق' },
  };

  if (loading) return (
    <div className="flex justify-center py-16">
      <div className="w-6 h-6 border-2 border-erp-primary border-t-transparent rounded-full animate-spin" />
    </div>
  );
  if (error) return <p className="text-sm text-red-600 py-4">{error}</p>;

  const orders = summary?.purchaseOrders ?? [];

  return (
    <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4 border-b border-erp-border">
        <div className="flex items-center gap-2">
          <ShoppingCart size={15} className="text-erp-primary" />
          <h3 className="font-semibold text-erp-text text-sm">{ar ? 'سجل أوامر الشراء' : 'Purchase Order History'}</h3>
        </div>
        <span className="text-xs text-erp-muted">{ar ? `${orders.length} أمر` : `${orders.length} orders`}</span>
      </div>
      {orders.length === 0 ? (
        <div className="py-12 text-center text-erp-muted text-sm">
          {ar ? 'لا توجد أوامر شراء لهذا المورد' : 'No purchase orders for this supplier'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-erp-border bg-gray-50">
                <th className="px-4 py-3 text-start text-xs font-medium text-erp-muted">{ar ? 'رقم الأمر' : 'PO #'}</th>
                <th className="px-4 py-3 text-start text-xs font-medium text-erp-muted">{ar ? 'تاريخ الأمر' : 'Order Date'}</th>
                <th className="px-4 py-3 text-start text-xs font-medium text-erp-muted">{ar ? 'الاستلام المتوقع' : 'Expected'}</th>
                <th className="px-4 py-3 text-start text-xs font-medium text-erp-muted">{ar ? 'العملة' : 'Currency'}</th>
                <th className="px-4 py-3 text-end text-xs font-medium text-erp-muted">{ar ? 'الإجمالي' : 'Total'}</th>
                <th className="px-4 py-3 text-start text-xs font-medium text-erp-muted">{ar ? 'الحالة' : 'Status'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-erp-border">
              {orders.map(po => {
                const st = po.status;
                const label = statusLabel[st] ?? { en: st, ar: st };
                const cls = statusColor[st] ?? 'bg-gray-100 text-gray-600';
                return (
                  <tr key={po.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-mono text-xs text-erp-primary">{po.po_number}</td>
                    <td className="px-4 py-3 text-erp-muted tabular-nums">
                      {new Date(po.order_date).toLocaleDateString(ar ? 'ar-QA' : 'en-GB')}
                    </td>
                    <td className="px-4 py-3 text-erp-muted tabular-nums">
                      {po.expected_date ? new Date(po.expected_date).toLocaleDateString(ar ? 'ar-QA' : 'en-GB') : '—'}
                    </td>
                    <td className="px-4 py-3 text-erp-muted text-xs">{po.currency}</td>
                    <td className="px-4 py-3 text-end tabular-nums text-erp-text">{fmtQAR(po.total_amount)}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>
                        {ar ? label.ar : label.en}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-erp-border bg-gray-50">
                <td colSpan={4} className="px-4 py-3 text-xs font-semibold text-erp-muted text-end">
                  {ar ? 'الإجمالي' : 'Total'}
                </td>
                <td className="px-4 py-3 text-end tabular-nums font-semibold text-erp-text">
                  {fmtQAR(orders.reduce((s, o) => s + (o.total_amount ?? 0), 0))}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Financials Tab ───────────────────────────────────────────────────────────
function FinancialsTab({ supplierId, supplier, ar }: { supplierId: string; supplier: Supplier; ar: boolean }) {
  const [summary, setSummary] = useState<SupplierFinancialSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchSupplierFinancials(supplierId)
      .then(setSummary)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [supplierId]);

  const handleExport = () => {
    if (!summary) return;
    const headers = [
      ar ? 'رقم الفاتورة' : 'Invoice #',
      ar ? 'تاريخ الفاتورة' : 'Invoice Date',
      ar ? 'تاريخ الاستحقاق' : 'Due Date',
      ar ? 'العملة' : 'Currency',
      ar ? 'الإجمالي' : 'Total',
      ar ? 'المدفوع' : 'Paid',
      ar ? 'الرصيد' : 'Balance',
      ar ? 'الحالة' : 'Status',
    ];
    const rows = summary.invoices.map(inv => [
      inv.si_number,
      inv.invoice_date,
      inv.due_date ?? '',
      inv.currency,
      inv.total_amount,
      inv.amount_paid,
      inv.total_amount - inv.amount_paid,
      inv.status,
    ]);
    exportCsv(headers, rows, `ap-statement-${supplier.supplier_number}`);
  };

  const statusColor: Record<string, string> = {
    paid:      'bg-green-100 text-green-700',
    partial:   'bg-yellow-100 text-yellow-700',
    overdue:   'bg-red-100 text-red-700',
    draft:     'bg-gray-100 text-gray-600',
    approved:  'bg-sky-100 text-sky-700',
    cancelled: 'bg-gray-100 text-gray-400',
  };
  const statusLabel: Record<string, { en: string; ar: string }> = {
    paid:      { en: 'Paid',      ar: 'مدفوعة' },
    partial:   { en: 'Partial',   ar: 'جزئي' },
    overdue:   { en: 'Overdue',   ar: 'متأخرة' },
    draft:     { en: 'Draft',     ar: 'مسودة' },
    approved:  { en: 'Approved',  ar: 'معتمدة' },
    cancelled: { en: 'Cancelled', ar: 'ملغاة' },
  };

  if (loading) return (
    <div className="flex justify-center py-16">
      <div className="w-6 h-6 border-2 border-erp-primary border-t-transparent rounded-full animate-spin" />
    </div>
  );
  if (error) return <p className="text-sm text-red-600 py-4">{error}</p>;

  const outstanding = summary?.totalOutstanding ?? 0;

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-erp-border p-5 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-erp-muted">{ar ? 'إجمالي المشتريات' : 'Total Purchases'}</span>
            <TrendingDown size={16} className="text-erp-muted" />
          </div>
          <div className="text-xl font-bold text-erp-text tabular-nums">{fmtQAR(summary?.totalPurchases ?? 0)}</div>
          <div className="text-xs text-erp-muted">{ar ? `${summary?.invoiceCount ?? 0} فاتورة` : `${summary?.invoiceCount ?? 0} invoices`}</div>
        </div>

        <div className="bg-white rounded-xl border border-erp-border p-5 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-erp-muted">{ar ? 'إجمالي المدفوع' : 'Total Paid'}</span>
            <DollarSign size={16} className="text-erp-muted" />
          </div>
          <div className="text-xl font-bold text-green-700 tabular-nums">{fmtQAR(summary?.totalPaid ?? 0)}</div>
        </div>

        <div className="bg-white rounded-xl border border-erp-border p-5 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-erp-muted">{ar ? 'الرصيد المستحق (AP)' : 'Outstanding AP'}</span>
            <AlertCircle size={16} className="text-erp-muted" />
          </div>
          <div className={`text-xl font-bold tabular-nums ${outstanding > 0 ? 'text-orange-600' : 'text-green-600'}`}>
            {fmtQAR(outstanding)}
          </div>
          {(summary?.overdueCount ?? 0) > 0 && (
            <div className="text-xs text-red-600">{ar ? `${summary!.overdueCount} فاتورة متأخرة` : `${summary!.overdueCount} overdue`}</div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-erp-border p-5 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-erp-muted">{ar ? 'شروط الدفع' : 'Payment Terms'}</span>
            <Calendar size={16} className="text-erp-muted" />
          </div>
          <div className="text-xl font-bold text-erp-text tabular-nums">{supplier.payment_terms ?? 0}</div>
          <div className="text-xs text-erp-muted">{ar ? 'يوم' : 'days net'}</div>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-erp-border">
          <div className="flex items-center gap-2">
            <FileText size={15} className="text-erp-primary" />
            <h3 className="font-semibold text-erp-text text-sm">{ar ? 'سجل فواتير الموردين' : 'Supplier Invoice History'}</h3>
          </div>
          {summary && summary.invoices.length > 0 && (
            <button
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 text-xs text-erp-muted hover:text-erp-primary px-3 py-1.5 rounded border border-erp-border hover:bg-gray-50"
            >
              <Download size={13} />
              {ar ? 'تصدير كشف AP' : 'Export AP Statement'}
            </button>
          )}
        </div>
        {!summary || summary.invoices.length === 0 ? (
          <div className="py-12 text-center text-erp-muted text-sm">
            {ar ? 'لا توجد فواتير لهذا المورد' : 'No invoices for this supplier'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-erp-border bg-gray-50">
                  <th className="px-4 py-3 text-start text-xs font-medium text-erp-muted">{ar ? 'رقم الفاتورة' : 'Invoice #'}</th>
                  <th className="px-4 py-3 text-start text-xs font-medium text-erp-muted">{ar ? 'التاريخ' : 'Date'}</th>
                  <th className="px-4 py-3 text-start text-xs font-medium text-erp-muted">{ar ? 'الاستحقاق' : 'Due'}</th>
                  <th className="px-4 py-3 text-start text-xs font-medium text-erp-muted">{ar ? 'العملة' : 'Cur.'}</th>
                  <th className="px-4 py-3 text-end text-xs font-medium text-erp-muted">{ar ? 'الإجمالي' : 'Total'}</th>
                  <th className="px-4 py-3 text-end text-xs font-medium text-erp-muted">{ar ? 'المدفوع' : 'Paid'}</th>
                  <th className="px-4 py-3 text-end text-xs font-medium text-erp-muted">{ar ? 'الرصيد' : 'Balance'}</th>
                  <th className="px-4 py-3 text-start text-xs font-medium text-erp-muted">{ar ? 'الحالة' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-erp-border">
                {summary.invoices.map(inv => {
                  const today = new Date().toISOString().slice(0, 10);
                  const balance = inv.total_amount - inv.amount_paid;
                  const isOverdue = balance > 0 && inv.due_date && inv.due_date < today && inv.status !== 'paid' && inv.status !== 'cancelled';
                  const st = isOverdue ? 'overdue' : inv.status;
                  const label = statusLabel[st] ?? { en: st, ar: st };
                  const cls = statusColor[st] ?? 'bg-gray-100 text-gray-600';
                  return (
                    <tr key={inv.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-mono text-xs text-erp-primary">{inv.si_number}</td>
                      <td className="px-4 py-3 text-erp-muted tabular-nums">
                        {new Date(inv.invoice_date).toLocaleDateString(ar ? 'ar-QA' : 'en-GB')}
                      </td>
                      <td className={`px-4 py-3 tabular-nums ${isOverdue ? 'text-red-600 font-medium' : 'text-erp-muted'}`}>
                        {inv.due_date ? new Date(inv.due_date).toLocaleDateString(ar ? 'ar-QA' : 'en-GB') : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-erp-muted">{inv.currency}</td>
                      <td className="px-4 py-3 text-end tabular-nums text-erp-text">{fmtQAR(inv.total_amount)}</td>
                      <td className="px-4 py-3 text-end tabular-nums text-green-700">{fmtQAR(inv.amount_paid)}</td>
                      <td className={`px-4 py-3 text-end tabular-nums font-medium ${balance > 0 ? 'text-orange-600' : 'text-erp-muted'}`}>
                        {fmtQAR(balance)}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>
                          {ar ? label.ar : label.en}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-erp-border bg-gray-50">
                  <td colSpan={4} className="px-4 py-3 text-xs font-semibold text-erp-muted text-end">
                    {ar ? 'الإجمالي' : 'Totals'}
                  </td>
                  <td className="px-4 py-3 text-end tabular-nums font-semibold text-erp-text">{fmtQAR(summary.totalPurchases)}</td>
                  <td className="px-4 py-3 text-end tabular-nums font-semibold text-green-700">{fmtQAR(summary.totalPaid)}</td>
                  <td className="px-4 py-3 text-end tabular-nums font-semibold text-orange-600">{fmtQAR(outstanding)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
