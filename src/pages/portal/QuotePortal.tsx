import { useEffect, useState } from 'react';
import { useParams } from 'wouter';
import { CheckCircle, XCircle, Package, FileText, AlertCircle, Loader2 } from 'lucide-react';
import { supabase } from '../../erp/lib/supabase';
import { fmtQAR, fmtDate } from '../../erp/lib/format';

type Lang = 'ar' | 'en';

interface QuoteItem {
  description: string;
  description_ar: string | null;
  quantity: number;
  unit_price: number;
  discount_pct: number;
  line_total: number;
}

interface PortalData {
  quotation: {
    id: string;
    quotation_number: string;
    customer_name: string;
    status: string;
    currency: string;
    subtotal: number;
    discount_amount: number;
    vat_amount: number;
    total_amount: number;
    valid_until: string | null;
    notes: string | null;
    portal_response: 'accepted' | 'rejected' | null;
    portal_rejection_reason: string | null;
    portal_responded_at: string | null;
    portal_viewed_at: string | null;
    created_at: string;
  };
  items: QuoteItem[];
  sales_order: {
    order_number: string;
    status: string;
    expected_delivery: string | null;
    delivery_confirmed_at: string | null;
    delivery_confirmed_via_portal: boolean;
  } | null;
  invoice: {
    invoice_number: string;
    total_amount: number;
    amount_paid: number;
    amount_due: number;
    issue_date: string;
    due_date: string;
    status: string;
  } | null;
}

const t = (ar: string, en: string, lang: Lang) => lang === 'ar' ? ar : en;

const statusColor = (s: string) => {
  if (['approved', 'accepted', 'confirmed', 'paid'].includes(s)) return 'bg-green-100 text-green-800';
  if (['rejected', 'cancelled', 'overdue'].includes(s)) return 'bg-red-100 text-red-700';
  if (['sent', 'in_transit', 'ordered'].includes(s)) return 'bg-blue-100 text-blue-800';
  if (['draft', 'expired', 'inactive'].includes(s)) return 'bg-gray-100 text-gray-600';
  return 'bg-yellow-100 text-yellow-800';
};

const orderStatusLabel = (s: string, lang: Lang) => {
  const map: Record<string, { ar: string; en: string }> = {
    draft:     { ar: 'قيد المعالجة', en: 'Processing' },
    pending:   { ar: 'قيد المراجعة', en: 'Under Review' },
    approved:  { ar: 'مؤكد',         en: 'Confirmed' },
    confirmed: { ar: 'مؤكد',         en: 'Confirmed' },
    cancelled: { ar: 'ملغي',         en: 'Cancelled' },
  };
  return lang === 'ar' ? (map[s]?.ar ?? s) : (map[s]?.en ?? s);
};

export default function QuotePortal() {
  const { token } = useParams<{ token: string }>();
  const [lang, setLang] = useState<Lang>('ar');
  const [data, setData] = useState<PortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [invalid, setInvalid] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [responding, setResponding] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [responseError, setResponseError] = useState('');

  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (!token) { setLoading(false); setInvalid(true); return; }
    supabase.rpc('get_portal_quote', { p_token: token }).then(({ data: result, error }) => {
      setLoading(false);
      if (error || !result) { setInvalid(true); return; }
      setData(result as PortalData);
    });
  }, [token]);

  const handleAccept = async () => {
    setResponding(true); setResponseError('');
    try {
      const { error } = await supabase.rpc('portal_respond_quotation', {
        p_token: token, p_response: 'accepted', p_reason: null,
      });
      if (error) throw new Error(error.message);
      setData(prev => prev ? {
        ...prev,
        quotation: {
          ...prev.quotation,
          portal_response: 'accepted',
          portal_responded_at: new Date().toISOString(),
        },
      } : prev);
    } catch (e) {
      setResponseError(lang === 'ar' ? 'حدث خطأ. حاول مجدداً.' : 'An error occurred. Please try again.');
    }
    setResponding(false);
  };

  const handleReject = async () => {
    setResponding(true); setResponseError('');
    try {
      const { error } = await supabase.rpc('portal_respond_quotation', {
        p_token: token, p_response: 'rejected', p_reason: rejectReason || null,
      });
      if (error) throw new Error(error.message);
      setData(prev => prev ? {
        ...prev,
        quotation: {
          ...prev.quotation,
          portal_response: 'rejected',
          portal_rejection_reason: rejectReason,
          portal_responded_at: new Date().toISOString(),
        },
      } : prev);
      setRejecting(false);
    } catch (e) {
      setResponseError(lang === 'ar' ? 'حدث خطأ. حاول مجدداً.' : 'An error occurred. Please try again.');
    }
    setResponding(false);
  };

  const handleConfirmDelivery = async () => {
    setConfirming(true);
    try {
      const { error } = await supabase.rpc('portal_confirm_delivery', { p_token: token });
      if (!error) {
        setData(prev => prev && prev.sales_order ? {
          ...prev,
          sales_order: {
            ...prev.sales_order,
            delivery_confirmed_at: new Date().toISOString(),
            delivery_confirmed_via_portal: true,
          },
        } : prev);
      }
    } catch { /* ignore */ }
    setConfirming(false);
  };

  const q = data?.quotation;
  const so = data?.sales_order;
  const inv = data?.invoice;
  const isExpired = q?.valid_until ? new Date(q.valid_until) < new Date() : false;
  const canRespond = q && !q.portal_response && q.status !== 'cancelled';
  const showDeliveryConfirm = so && !so.delivery_confirmed_at;

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-erp-primary" />
      </div>
    );
  }

  if (invalid) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center gap-4 p-8 text-center">
        <AlertCircle className="w-12 h-12 text-gray-400" />
        <h1 className="text-xl font-semibold text-gray-700">
          {lang === 'ar' ? 'الرابط غير صالح' : 'Link Not Found'}
        </h1>
        <p className="text-sm text-gray-500">
          {lang === 'ar'
            ? 'هذا الرابط غير صالح أو منتهي الصلاحية. تواصل مع فريق المبيعات.'
            : 'This link is invalid or has expired. Please contact the sales team.'}
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-erp-primary text-white px-6 py-4 flex items-center justify-between">
        <span className="text-xl font-bold tracking-wide">CARZIX</span>
        <button
          onClick={() => setLang(l => l === 'ar' ? 'en' : 'ar')}
          className="text-sm font-medium bg-white/20 hover:bg-white/30 px-3 py-1 rounded-full transition-colors"
        >
          {lang === 'ar' ? 'English' : 'عربي'}
        </button>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-8 space-y-6">

        {/* Quote Summary Card */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="bg-erp-primary/5 border-b border-gray-100 px-6 py-4 flex flex-wrap gap-3 items-start justify-between">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg font-bold text-gray-900">
                  {t('عرض السعر', 'Quotation', lang)} {q?.quotation_number}
                </h1>
                {q?.status && (
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${statusColor(q.status)}`}>
                    {q.status}
                  </span>
                )}
              </div>
              <p className="text-sm text-gray-600 mt-1">{q?.customer_name}</p>
              <p className="text-xs text-gray-500 mt-0.5">
                {t('تاريخ الإصدار', 'Issued', lang)}: {fmtDate(q?.created_at ?? '')}
                {q?.valid_until && (
                  <span className={isExpired ? 'text-red-600 ms-3 font-medium' : 'ms-3'}>
                    · {t('صالح حتى', 'Valid until', lang)}: {fmtDate(q.valid_until)}
                    {isExpired && ` (${t('منتهي', 'Expired', lang)})`}
                  </span>
                )}
              </p>
            </div>
            <div className="text-end">
              <p className="text-2xl font-bold text-gray-900">{fmtQAR(q?.total_amount ?? 0)}</p>
              <p className="text-xs text-gray-500">{t('الإجمالي شامل الضريبة', 'Total incl. VAT', lang)}</p>
            </div>
          </div>

          {/* Line Items */}
          <div className="px-6 py-4">
            <h2 className="text-sm font-semibold text-gray-700 mb-3">{t('الأصناف', 'Items', lang)}</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-gray-500 border-b border-gray-100">
                    <th className="pb-2 text-start font-medium">{t('الوصف', 'Description', lang)}</th>
                    <th className="pb-2 text-end font-medium">{t('الكمية', 'Qty', lang)}</th>
                    <th className="pb-2 text-end font-medium">{t('السعر', 'Unit Price', lang)}</th>
                    {data?.items?.some(i => i.discount_pct > 0) && (
                      <th className="pb-2 text-end font-medium">{t('خصم%', 'Disc%', lang)}</th>
                    )}
                    <th className="pb-2 text-end font-medium">{t('الإجمالي', 'Total', lang)}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {data?.items?.map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-2 text-start text-gray-800">
                        {lang === 'ar' && item.description_ar ? item.description_ar : item.description}
                      </td>
                      <td className="py-2 text-end text-gray-700 tabular-nums">{item.quantity}</td>
                      <td className="py-2 text-end text-gray-700 tabular-nums">{fmtQAR(item.unit_price)}</td>
                      {data?.items?.some(i => i.discount_pct > 0) && (
                        <td className="py-2 text-end text-gray-500 tabular-nums">
                          {item.discount_pct > 0 ? `${item.discount_pct}%` : '—'}
                        </td>
                      )}
                      <td className="py-2 text-end font-medium text-gray-900 tabular-nums">{fmtQAR(item.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals */}
            <div className="mt-4 border-t border-gray-100 pt-4 space-y-1.5">
              <div className="flex justify-between text-sm text-gray-600">
                <span>{t('المجموع قبل الضريبة', 'Subtotal', lang)}</span>
                <span className="tabular-nums">{fmtQAR(q?.subtotal ?? 0)}</span>
              </div>
              {(q?.discount_amount ?? 0) > 0 && (
                <div className="flex justify-between text-sm text-gray-600">
                  <span>{t('الخصم', 'Discount', lang)}</span>
                  <span className="tabular-nums text-red-600">-{fmtQAR(q?.discount_amount ?? 0)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm text-gray-600">
                <span>{t('ضريبة القيمة المضافة', 'VAT', lang)}</span>
                <span className="tabular-nums">{fmtQAR(q?.vat_amount ?? 0)}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-gray-900 border-t border-gray-200 pt-1.5 mt-1.5">
                <span>{t('الإجمالي', 'Total', lang)}</span>
                <span className="tabular-nums">{fmtQAR(q?.total_amount ?? 0)}</span>
              </div>
            </div>
          </div>

          {/* Notes */}
          {q?.notes && (
            <div className="px-6 pb-4">
              <p className="text-xs text-gray-500 font-medium mb-1">{t('ملاحظات', 'Notes', lang)}</p>
              <p className="text-sm text-gray-700 whitespace-pre-wrap">{q.notes}</p>
            </div>
          )}
        </div>

        {/* Customer Response Section */}
        {q?.status === 'cancelled' ? (
          <div className="bg-gray-50 rounded-xl border border-gray-200 px-6 py-4 flex items-center gap-3">
            <XCircle className="w-5 h-5 text-gray-400 shrink-0" />
            <p className="text-sm text-gray-600">{t('تم إلغاء عرض السعر هذا.', 'This quotation has been cancelled.', lang)}</p>
          </div>
        ) : q?.portal_response === 'accepted' ? (
          <div className="bg-green-50 rounded-xl border border-green-200 px-6 py-4 flex items-start gap-3">
            <CheckCircle className="w-5 h-5 text-green-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-green-800">{t('تم قبول العرض', 'Quotation Accepted', lang)}</p>
              <p className="text-xs text-green-700 mt-0.5">
                {t('قبلتَ عرض السعر هذا.', 'You have accepted this quotation.', lang)}
                {q.portal_responded_at && ` ${fmtDate(q.portal_responded_at)}`}
              </p>
            </div>
          </div>
        ) : q?.portal_response === 'rejected' ? (
          <div className="bg-red-50 rounded-xl border border-red-200 px-6 py-4 flex items-start gap-3">
            <XCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-red-800">{t('تم رفض العرض', 'Quotation Rejected', lang)}</p>
              {q.portal_rejection_reason && (
                <p className="text-xs text-red-700 mt-0.5">{q.portal_rejection_reason}</p>
              )}
              <p className="text-xs text-red-600 mt-1">
                {t('تواصل مع فريق المبيعات إذا أردت تعديل العرض.', 'Contact the sales team if you would like to revise the quote.', lang)}
              </p>
            </div>
          </div>
        ) : canRespond ? (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm px-6 py-5">
            <h2 className="text-sm font-semibold text-gray-800 mb-1">
              {t('هل تقبل عرض السعر؟', 'Do you accept this quotation?', lang)}
            </h2>
            <p className="text-xs text-gray-500 mb-4">
              {t('اختر قبول أو رفض العرض. يمكنك التواصل معنا لأي استفسار.', 'Accept or decline this offer. You can contact us for any questions.', lang)}
            </p>
            {responseError && (
              <p className="text-xs text-red-600 mb-3">{responseError}</p>
            )}
            {rejecting ? (
              <div className="space-y-3">
                <label className="block text-xs font-medium text-gray-700">
                  {t('سبب الرفض (اختياري)', 'Reason for declining (optional)', lang)}
                </label>
                <textarea
                  value={rejectReason}
                  onChange={e => setRejectReason(e.target.value)}
                  rows={3}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary resize-none"
                  placeholder={lang === 'ar' ? 'السبب...' : 'Reason...'}
                />
                <div className="flex gap-2">
                  <button
                    onClick={handleReject}
                    disabled={responding}
                    className="flex-1 py-2 px-4 bg-red-600 hover:bg-red-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
                  >
                    {responding && <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                    {t('تأكيد الرفض', 'Confirm Decline', lang)}
                  </button>
                  <button
                    onClick={() => { setRejecting(false); setRejectReason(''); }}
                    className="py-2 px-4 border border-gray-300 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50 transition-colors"
                  >
                    {t('إلغاء', 'Cancel', lang)}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-3 flex-wrap">
                <button
                  onClick={handleAccept}
                  disabled={responding}
                  className="flex-1 min-w-[140px] py-2.5 px-4 bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  {responding && <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                  <CheckCircle size={15} />
                  {t('قبول العرض', 'Accept Quote', lang)}
                </button>
                <button
                  onClick={() => setRejecting(true)}
                  className="flex-1 min-w-[140px] py-2.5 px-4 border border-red-300 text-red-700 hover:bg-red-50 text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5"
                >
                  <XCircle size={15} />
                  {t('رفض العرض', 'Decline Quote', lang)}
                </button>
              </div>
            )}
          </div>
        ) : null}

        {/* Sales Order Status */}
        {so && (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm px-6 py-5">
            <div className="flex items-center gap-2 mb-3">
              <Package className="w-4 h-4 text-erp-primary" />
              <h2 className="text-sm font-semibold text-gray-800">{t('حالة الطلب', 'Order Status', lang)}</h2>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-500">{t('رقم الطلب', 'Order Number', lang)}</span>
                <span className="text-sm font-mono font-medium text-gray-800">{so.order_number}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-500">{t('الحالة', 'Status', lang)}</span>
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${statusColor(so.status)}`}>
                  {orderStatusLabel(so.status, lang)}
                </span>
              </div>
              {so.expected_delivery && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-500">{t('التسليم المتوقع', 'Expected Delivery', lang)}</span>
                  <span className="text-sm text-gray-800">{fmtDate(so.expected_delivery)}</span>
                </div>
              )}
              {so.delivery_confirmed_at && (
                <div className="flex items-center gap-2 mt-2 text-green-700 bg-green-50 rounded-lg px-3 py-2">
                  <CheckCircle size={14} />
                  <span className="text-xs font-medium">
                    {t('تم تأكيد الاستلام', 'Delivery Confirmed', lang)} — {fmtDate(so.delivery_confirmed_at)}
                  </span>
                </div>
              )}
            </div>

            {showDeliveryConfirm && (
              <div className="mt-4 border-t border-gray-100 pt-4">
                <p className="text-xs text-gray-600 mb-3">
                  {t('هل استلمت طلبك؟ قم بتأكيد الاستلام أدناه.', 'Have you received your order? Confirm delivery below.', lang)}
                </p>
                <button
                  onClick={handleConfirmDelivery}
                  disabled={confirming}
                  className="w-full py-2.5 px-4 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  {confirming
                    ? <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    : <CheckCircle size={15} />}
                  {t('تأكيد استلام الطلب', 'Confirm Receipt of Order', lang)}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Invoice Section */}
        {inv && (
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm px-6 py-5">
            <div className="flex items-center gap-2 mb-3">
              <FileText className="w-4 h-4 text-erp-primary" />
              <h2 className="text-sm font-semibold text-gray-800">{t('الفاتورة', 'Invoice', lang)}</h2>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-500">{t('رقم الفاتورة', 'Invoice Number', lang)}</span>
                <span className="text-sm font-mono font-medium text-gray-800">{inv.invoice_number}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-500">{t('الحالة', 'Status', lang)}</span>
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${statusColor(inv.status)}`}>
                  {inv.status}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-500">{t('تاريخ الاستحقاق', 'Due Date', lang)}</span>
                <span className="text-sm text-gray-800">{fmtDate(inv.due_date)}</span>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-gray-100 mt-1">
                <span className="text-xs font-medium text-gray-700">{t('المبلغ المستحق', 'Amount Due', lang)}</span>
                <span className={`text-base font-bold tabular-nums ${inv.amount_due > 0 ? 'text-red-700' : 'text-green-700'}`}>
                  {fmtQAR(inv.amount_due)}
                </span>
              </div>
              {inv.amount_paid > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-500">{t('المدفوع', 'Paid', lang)}</span>
                  <span className="text-sm text-green-700 tabular-nums">{fmtQAR(inv.amount_paid)}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="text-center py-4">
          <p className="text-xs text-gray-400">
            {t('لأي استفسار، تواصل مع فريق مبيعات كارزيكس.', 'For any questions, contact the CARZIX sales team.', lang)}
          </p>
          <p className="text-xs text-gray-400 mt-1">© 2027 CARZIX</p>
        </div>

      </main>
    </div>
  );
}
