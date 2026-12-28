import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { ArrowLeft, DollarSign, CheckCircle, AlertCircle, Calendar } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StatusPill } from '../../components/ui/StatusPill';
import { StatCard } from '../../components/ui/StatCard';
import { useLang } from '../../contexts/LangContext';
import { fetchCreditNote } from '../../api/finance';
import { fmtQAR } from '../../lib/format';
import type { CreditNote } from '../../api/types';

const REASON_LABELS: Record<string, { en: string; ar: string }> = {
  return: { en: 'Return', ar: 'مرتجع' },
  price_correction: { en: 'Price Correction', ar: 'تصحيح سعر' },
  damaged_goods: { en: 'Damaged Goods', ar: 'بضاعة تالفة' },
  billing_error: { en: 'Billing Error', ar: 'خطأ في الفاتورة' },
  discount_adjustment: { en: 'Discount Adjustment', ar: 'تعديل خصم' },
  other: { en: 'Other', ar: 'أخرى' },
};

export default function CreditNoteDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { lang } = useLang();
  const ar = lang === 'ar';

  const [cn, setCn] = useState<CreditNote | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchCreditNote(id)
      .then(setCn)
      .catch(() => setError(ar ? 'فشل تحميل الإشعار الدائن' : 'Failed to load credit note'))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <Shell title={ar ? 'الإشعار الدائن' : 'Credit Note'}><div className="p-6 text-erp-muted text-sm">{ar ? 'جارٍ التحميل...' : 'Loading...'}</div></Shell>;
  if (!cn) return <Shell title={ar ? 'الإشعار الدائن' : 'Credit Note'}><div className="p-6 text-red-500 text-sm">{error || (ar ? 'غير موجود' : 'Not found')}</div></Shell>;

  const reason = REASON_LABELS[cn.reason_code];
  const customer = (cn as any).customers;

  return (
    <Shell title={`${ar ? 'إشعار دائن' : 'Credit Note'} ${cn.cn_number}`}>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-start gap-3">
          <button onClick={() => navigate('/erp/finance/credit-notes')} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
            <ArrowLeft className="w-5 h-5 text-erp-muted" />
          </button>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-erp-text">{cn.cn_number}</h1>
              <StatusPill status={cn.status} lang={lang} />
            </div>
            <p className="text-sm text-erp-muted mt-1">{cn.customer_name}</p>
          </div>
        </div>

        {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-sm">{error}</div>}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <StatCard title={ar ? 'المبلغ الإجمالي' : 'Total Amount'} value={fmtQAR(cn.total_amount)} icon={DollarSign} />
          <StatCard title={ar ? 'المطبق' : 'Applied'} value={fmtQAR(cn.amount_applied)} icon={CheckCircle} />
          <StatCard title={ar ? 'المتبقي' : 'Remaining'} value={fmtQAR(cn.amount_remaining)} icon={AlertCircle} />
          <StatCard title={ar ? 'تاريخ الإصدار' : 'Issue Date'} value={cn.issue_date?.slice(0, 10)} icon={Calendar} />
        </div>

        {/* Details */}
        <div className="bg-white rounded-xl border border-erp-border p-6">
          <h2 className="text-lg font-semibold text-erp-text mb-4">{ar ? 'تفاصيل الإشعار الدائن' : 'Credit Note Details'}</h2>
          <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <dt className="text-xs text-erp-muted mb-1">{ar ? 'العميل' : 'Customer'}</dt>
              <dd className="text-sm font-medium text-erp-text">{cn.customer_name}</dd>
            </div>
            {customer?.customer_number && (
              <div>
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'رقم العميل' : 'Customer #'}</dt>
                <dd className="text-sm font-mono text-erp-text">{customer.customer_number}</dd>
              </div>
            )}
            <div>
              <dt className="text-xs text-erp-muted mb-1">{ar ? 'سبب الإصدار' : 'Reason'}</dt>
              <dd className="text-sm text-erp-text">{reason ? (ar ? reason.ar : reason.en) : cn.reason_code}</dd>
            </div>
            {cn.invoice_id && (
              <div>
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'الفاتورة المرجعية' : 'Invoice'}</dt>
                <dd className="text-sm text-erp-text">
                  <button onClick={() => navigate(`/erp/sales/invoices/${cn.invoice_id}`)} className="text-erp-primary hover:underline text-xs">
                    {ar ? 'عرض الفاتورة' : 'View Invoice'}
                  </button>
                </dd>
              </div>
            )}
            {cn.reason_detail && (
              <div className="col-span-2">
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'تفاصيل السبب' : 'Reason Details'}</dt>
                <dd className="text-sm text-erp-text">{cn.reason_detail}</dd>
              </div>
            )}
          </dl>
        </div>

        {/* Applied Usage Summary */}
        <div className="bg-white rounded-xl border border-erp-border p-6">
          <h2 className="text-lg font-semibold text-erp-text mb-4">{ar ? 'ملخص الاستخدام' : 'Usage Summary'}</h2>
          <div className="space-y-3">
            <div className="flex justify-between items-center py-2 border-b border-erp-border">
              <span className="text-sm text-erp-muted">{ar ? 'الإجمالي' : 'Total Amount'}</span>
              <span className="text-sm font-medium tabular-nums">{fmtQAR(cn.total_amount)}</span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-erp-border">
              <span className="text-sm text-erp-muted">{ar ? 'المطبق على فواتير' : 'Applied to Invoices'}</span>
              <span className="text-sm text-green-700 font-medium tabular-nums">- {fmtQAR(cn.amount_applied)}</span>
            </div>
            <div className="flex justify-between items-center py-2">
              <span className="text-sm font-semibold text-erp-text">{ar ? 'الرصيد المتاح' : 'Available Balance'}</span>
              <span className="text-sm font-bold tabular-nums text-erp-primary">{fmtQAR(cn.amount_remaining)}</span>
            </div>
          </div>
        </div>
      </div>
    </Shell>
  );
}
