import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { ArrowLeft, DollarSign, Calendar, CheckCircle, AlertCircle } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StatusPill } from '../../components/ui/StatusPill';
import { StatCard } from '../../components/ui/StatCard';
import { useLang } from '../../contexts/LangContext';
import { fetchPaymentSubmission } from '../../api/payments';
import { fmtQAR } from '../../lib/format';

export default function PaymentSubmissionDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { lang, isAr } = useLang();
  const ar = isAr;

  const [payment, setPayment] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchPaymentSubmission(id)
      .then(setPayment)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return (
    <Shell title={ar ? 'تفاصيل الدفعة' : 'Payment'}>
      <div className="flex items-center justify-center h-64"><div className="w-6 h-6 border-2 border-erp-primary border-t-transparent rounded-full animate-spin" /></div>
    </Shell>
  );
  if (error || !payment) return (
    <Shell title={ar ? 'تفاصيل الدفعة' : 'Payment'}>
      <div className="p-6 text-red-600 text-sm">{error || (ar ? 'لم يتم العثور على السجل' : 'Record not found')}</div>
    </Shell>
  );

  const amountQAR = payment.exchange_rate ? payment.amount * payment.exchange_rate : payment.amount;
  const relatedDoc = payment.sales_invoices?.invoice_number ?? payment.supplier_invoices?.invoice_number ?? '—';

  return (
    <Shell title={ar ? 'تفاصيل الدفعة' : 'Payment Submission'}>
      <div className="p-6 space-y-6 max-w-3xl">
        {/* Header */}
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/erp/finance/payments')} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
            <ArrowLeft size={18} className={ar ? 'rotate-180' : ''} />
          </button>
          <div>
            <h1 className="text-xl font-bold text-erp-text">{ar ? 'دفعة' : 'Payment'} — {payment.payment_date}</h1>
            <div className="flex items-center gap-2 mt-1">
              <StatusPill status={payment.status} lang={lang} />
              <span className="text-xs text-erp-muted">{payment.method}</span>
            </div>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <StatCard title={ar ? 'المبلغ' : 'Amount'} value={`${payment.currency} ${payment.amount.toFixed(2)}`} icon={DollarSign} />
          <StatCard title={ar ? 'المبلغ (ر.ق)' : 'Amount (QAR)'} value={fmtQAR(amountQAR)} icon={DollarSign} />
          <StatCard title={ar ? 'التاريخ' : 'Date'} value={payment.payment_date} icon={Calendar} />
          <StatCard title={ar ? 'الحالة' : 'Status'} value={payment.status} icon={payment.status === 'approved' ? CheckCircle : AlertCircle} />
        </div>

        {/* Details */}
        <div className="bg-white rounded-xl border border-erp-border p-6">
          <h2 className="text-lg font-semibold text-erp-text mb-4">{ar ? 'تفاصيل الدفعة' : 'Payment Details'}</h2>
          <dl className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'المبلغ' : 'Amount'}</dt><dd className="text-sm font-medium">{payment.currency} {payment.amount.toFixed(2)}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'سعر الصرف' : 'Exchange Rate'}</dt><dd className="text-sm font-medium">{payment.exchange_rate}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'المبلغ (ر.ق)' : 'QAR Amount'}</dt><dd className="text-sm font-medium">{fmtQAR(amountQAR)}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'الطريقة' : 'Method'}</dt><dd className="text-sm font-medium">{payment.method}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'التاريخ' : 'Date'}</dt><dd className="text-sm font-medium">{payment.payment_date}</dd></div>
            <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'المستند المرتبط' : 'Related Doc'}</dt><dd className="text-sm font-medium">{relatedDoc}</dd></div>
            {payment.bank_reference && <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'مرجع البنك' : 'Bank Reference'}</dt><dd className="text-sm font-medium">{payment.bank_reference}</dd></div>}
            {payment.verified_at && <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'تاريخ التحقق' : 'Verified At'}</dt><dd className="text-sm font-medium">{payment.verified_at}</dd></div>}
            {payment.approved_at && <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'تاريخ الاعتماد' : 'Approved At'}</dt><dd className="text-sm font-medium">{payment.approved_at}</dd></div>}
            {payment.notes && <div className="col-span-2"><dt className="text-xs text-erp-muted mb-1">{ar ? 'ملاحظات' : 'Notes'}</dt><dd className="text-sm">{payment.notes}</dd></div>}
            {payment.evidence_url && (
              <div><dt className="text-xs text-erp-muted mb-1">{ar ? 'الإثبات' : 'Evidence'}</dt>
                <dd className="text-sm"><a href={payment.evidence_url} target="_blank" rel="noopener noreferrer" className="text-erp-primary hover:underline">{ar ? 'عرض' : 'View'}</a></dd>
              </div>
            )}
          </dl>
        </div>
      </div>
    </Shell>
  );
}
