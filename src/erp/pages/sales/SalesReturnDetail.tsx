import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { ArrowLeft, DollarSign, Package, AlertCircle, Calendar } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StatusPill } from '../../components/ui/StatusPill';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { useLang } from '../../contexts/LangContext';
import { fetchReturn, fetchReturnItems } from '../../api/returns';
import { fmtQAR } from '../../lib/format';
import type { SalesReturn, SalesReturnItem } from '../../api/returns';

const REASON_LABELS: Record<string, { en: string; ar: string }> = {
  defective: { en: 'Defective', ar: 'معيب' },
  wrong_item: { en: 'Wrong Item', ar: 'صنف خاطئ' },
  customer_changed_mind: { en: 'Changed Mind', ar: 'تغيير رأي العميل' },
  damaged_in_transit: { en: 'Damaged in Transit', ar: 'تلف أثناء الشحن' },
  other: { en: 'Other', ar: 'أخرى' },
};

const DISPOSITION_LABELS: Record<string, { en: string; ar: string }> = {
  restock: { en: 'Restock', ar: 'إعادة للمخزون' },
  damaged: { en: 'Damaged', ar: 'تالف' },
  rejected: { en: 'Rejected', ar: 'مرفوض' },
  pending_inspection: { en: 'Pending Inspection', ar: 'بانتظار الفحص' },
};

export default function SalesReturnDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { lang } = useLang();
  const ar = lang === 'ar';

  const [ret, setRet] = useState<SalesReturn | null>(null);
  const [items, setItems] = useState<SalesReturnItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([fetchReturn(id), fetchReturnItems(id)])
      .then(([r, i]) => { setRet(r); setItems(i); })
      .catch(() => setError(ar ? 'فشل تحميل المرتجع' : 'Failed to load return'))
      .finally(() => setLoading(false));
  }, [id]);

  const columns: Column<SalesReturnItem>[] = [
    {
      key: 'name',
      header: ar ? 'المنتج' : 'Product',
      render: (row) => <div className="text-sm text-erp-text">{row.description}</div>,
    },
    { key: 'qty', header: ar ? 'الكمية' : 'Qty', className: 'text-end', render: (row) => row.quantity_returned },
    { key: 'unit_price', header: ar ? 'سعر الوحدة' : 'Unit Price', className: 'text-end tabular-nums', render: (row) => fmtQAR(row.unit_price) },
    { key: 'line_total', header: ar ? 'الإجمالي' : 'Total', className: 'text-end tabular-nums font-medium', render: (row) => fmtQAR(row.line_total) },
    {
      key: 'disposition',
      header: ar ? 'المصير' : 'Disposition',
      render: (row) => {
        const d = DISPOSITION_LABELS[row.disposition];
        return d ? (ar ? d.ar : d.en) : row.disposition;
      },
    },
    { key: 'condition', header: ar ? 'الحالة' : 'Condition', render: (row) => row.condition_on_return ?? '—' },
    { key: 'notes', header: ar ? 'ملاحظات الفحص' : 'Inspection Notes', render: (row) => row.inspection_notes ?? '—' },
  ];

  if (loading) return <Shell title={ar ? 'مرتجع' : 'Sales Return'}><div className="p-6 text-erp-muted text-sm">{ar ? 'جارٍ التحميل...' : 'Loading...'}</div></Shell>;
  if (!ret) return <Shell title={ar ? 'مرتجع' : 'Sales Return'}><div className="p-6 text-red-500 text-sm">{error || (ar ? 'غير موجود' : 'Not found')}</div></Shell>;

  const reason = REASON_LABELS[ret.reason];

  return (
    <Shell title={`${ar ? 'مرتجع' : 'Return'} ${ret.return_number}`}>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-start gap-3">
          <button onClick={() => navigate('/erp/sales/returns')} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
            <ArrowLeft className="w-5 h-5 text-erp-muted" />
          </button>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-erp-text">{ret.return_number}</h1>
              <StatusPill status={ret.status} lang={lang} />
            </div>
            <p className="text-sm text-erp-muted mt-1">{ret.customer_name}</p>
          </div>
        </div>

        {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-sm">{error}</div>}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <StatCard title={ar ? 'إجمالي المرتجع' : 'Return Total'} value={fmtQAR(ret.total_amount)} icon={DollarSign} />
          <StatCard title={ar ? 'عدد الأصناف' : 'Line Items'} value={items.length.toString()} icon={Package} />
          <StatCard title={ar ? 'سبب المرتجع' : 'Return Reason'} value={reason ? (ar ? reason.ar : reason.en) : ret.reason} icon={AlertCircle} />
          <StatCard title={ar ? 'تاريخ الإنشاء' : 'Created'} value={ret.created_at?.slice(0, 10)} icon={Calendar} />
        </div>

        {/* Details */}
        <div className="bg-white rounded-xl border border-erp-border p-6">
          <h2 className="text-lg font-semibold text-erp-text mb-4">{ar ? 'تفاصيل المرتجع' : 'Return Details'}</h2>
          <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <dt className="text-xs text-erp-muted mb-1">{ar ? 'العميل' : 'Customer'}</dt>
              <dd className="text-sm font-medium text-erp-text">{ret.customer_name}</dd>
            </div>
            <div>
              <dt className="text-xs text-erp-muted mb-1">{ar ? 'الفاتورة المرجعية' : 'Invoice'}</dt>
              <dd className="text-sm font-mono text-erp-text">
                <button onClick={() => navigate(`/erp/sales/invoices/${ret.invoice_id}`)} className="text-erp-primary hover:underline text-xs">
                  {ret.sales_invoices?.invoice_number ?? ret.invoice_id}
                </button>
              </dd>
            </div>
            {ret.credit_notes?.cn_number && (
              <div>
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'إشعار دائن' : 'Credit Note'}</dt>
                <dd className="text-sm font-mono text-erp-text">{ret.credit_notes.cn_number}</dd>
              </div>
            )}
            {ret.reason_notes && (
              <div className="col-span-2">
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'ملاحظات السبب' : 'Reason Notes'}</dt>
                <dd className="text-sm text-erp-text">{ret.reason_notes}</dd>
              </div>
            )}
            {ret.receiving_notes && (
              <div className="col-span-2">
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'ملاحظات الاستلام' : 'Receiving Notes'}</dt>
                <dd className="text-sm text-erp-text">{ret.receiving_notes}</dd>
              </div>
            )}
          </dl>
        </div>

        {/* Line Items */}
        <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
          <div className="p-4 border-b border-erp-border">
            <h2 className="font-semibold text-erp-text">{ar ? 'الأصناف المرتجعة' : 'Returned Items'}</h2>
          </div>
          <DataTable columns={columns} data={items} loading={false} keyField="id" lang={lang} emptyMessage={ar ? 'لا توجد أصناف' : 'No items'} />
          <div className="p-4 border-t border-erp-border flex justify-end">
            <div className="text-sm font-semibold text-erp-text">
              {ar ? 'الإجمالي: ' : 'Total: '}{fmtQAR(ret.total_amount)}
            </div>
          </div>
        </div>
      </div>
    </Shell>
  );
}
