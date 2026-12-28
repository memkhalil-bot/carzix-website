import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { ArrowLeft, Trash2, FileCheck, DollarSign, Package, CalendarDays } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StatusPill } from '../../components/ui/StatusPill';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { fetchQuotation, deleteQuotation, convertQuotationToOrder } from '../../api/sales';
import { fmtQAR } from '../../lib/format';

export default function QuotationDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { lang } = useLang();
  const ar = lang === 'ar';
  const { hasPermission } = useAuth();

  const [quotation, setQuotation] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [converting, setConverting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchQuotation(id)
      .then(setQuotation)
      .catch(() => setError(ar ? 'فشل تحميل عرض السعر' : 'Failed to load quotation'))
      .finally(() => setLoading(false));
  }, [id]);

  const handleConvert = async () => {
    if (!quotation) return;
    setConverting(true);
    try {
      const orderId = await convertQuotationToOrder(quotation.id);
      navigate(`/erp/sales/orders/${orderId}`);
    } catch {
      setError(ar ? 'فشل تحويل عرض السعر' : 'Failed to convert quotation');
    } finally {
      setConverting(false);
    }
  };

  const handleDelete = async () => {
    if (!quotation) return;
    setDeleting(true);
    try {
      await deleteQuotation(quotation.id);
      navigate('/erp/sales/quotations');
    } catch {
      setError(ar ? 'فشل حذف عرض السعر' : 'Failed to delete quotation');
      setDeleting(false);
    }
  };

  const items: any[] = quotation?.quotation_items ?? [];
  const customer = quotation?.customers;

  const columns: Column<any>[] = [
    {
      key: 'name',
      header: ar ? 'المنتج' : 'Product',
      render: (row) => {
        const pv = row.product_variants ?? {};
        const prod = pv.products ?? {};
        return (
          <div>
            <div className="font-medium text-erp-text text-sm">{ar ? (prod.name_ar || prod.name) : prod.name}</div>
            <div className="text-xs text-erp-muted font-mono">{pv.sku}</div>
          </div>
        );
      },
    },
    { key: 'size', header: ar ? 'الحجم' : 'Size', render: (row) => row.product_variants?.size ?? '—' },
    { key: 'quantity', header: ar ? 'الكمية' : 'Qty', className: 'text-end', render: (row) => row.quantity },
    { key: 'unit_price', header: ar ? 'سعر الوحدة' : 'Unit Price', className: 'text-end tabular-nums', render: (row) => fmtQAR(row.unit_price) },
    { key: 'discount', header: ar ? 'الخصم %' : 'Disc %', className: 'text-end', render: (row) => row.discount_pct ? `${row.discount_pct}%` : '—' },
    { key: 'line_total', header: ar ? 'الإجمالي' : 'Total', className: 'text-end tabular-nums font-medium', render: (row) => fmtQAR(row.line_total) },
  ];

  if (loading) return <Shell title={ar ? 'عرض السعر' : 'Quotation'}><div className="p-6 text-erp-muted text-sm">{ar ? 'جارٍ التحميل...' : 'Loading...'}</div></Shell>;
  if (!quotation) return <Shell title={ar ? 'عرض السعر' : 'Quotation'}><div className="p-6 text-red-500 text-sm">{error || (ar ? 'غير موجود' : 'Not found')}</div></Shell>;

  return (
    <Shell title={`${ar ? 'عرض السعر' : 'Quotation'} ${quotation.quotation_number}`}>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate('/erp/sales/quotations')} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
              <ArrowLeft className="w-5 h-5 text-erp-muted" />
            </button>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold text-erp-text">{quotation.quotation_number}</h1>
                <StatusPill status={quotation.status} lang={lang} />
              </div>
              <p className="text-sm text-erp-muted mt-1">{customer?.name ?? quotation.customer_id}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {quotation.status === 'draft' && hasPermission('sales', 'create') && (
              <button
                onClick={handleConvert}
                disabled={converting}
                className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
              >
                <FileCheck className="w-4 h-4" />
                {ar ? 'تحويل لأمر بيع' : 'Convert to Order'}
              </button>
            )}
            {quotation.status === 'draft' && hasPermission('sales', 'delete') && (
              <button
                onClick={() => setShowDeleteConfirm(true)}
                className="flex items-center gap-2 border border-red-300 text-red-600 hover:bg-red-50 px-4 py-2 rounded-lg text-sm font-medium transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                {ar ? 'حذف' : 'Delete'}
              </button>
            )}
          </div>
        </div>

        {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-sm">{error}</div>}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <StatCard title={ar ? 'الإجمالي' : 'Total'} value={fmtQAR(quotation.total_amount)} icon={DollarSign} />
          <StatCard title={ar ? 'عدد الأصناف' : 'Line Items'} value={items.length.toString()} icon={Package} />
          <StatCard title={ar ? 'تاريخ الانتهاء' : 'Expiry Date'} value={quotation.expiry_date ?? (ar ? 'غير محدد' : 'Not set')} icon={CalendarDays} />
        </div>

        {/* Details */}
        <div className="bg-white rounded-xl border border-erp-border p-6">
          <h2 className="text-lg font-semibold text-erp-text mb-4">{ar ? 'تفاصيل عرض السعر' : 'Quotation Details'}</h2>
          <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <dt className="text-xs text-erp-muted mb-1">{ar ? 'العميل' : 'Customer'}</dt>
              <dd className="text-sm font-medium text-erp-text">{customer?.name ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-erp-muted mb-1">{ar ? 'رقم العميل' : 'Customer #'}</dt>
              <dd className="text-sm font-mono text-erp-text">{customer?.customer_number ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-erp-muted mb-1">{ar ? 'تاريخ الإنشاء' : 'Created'}</dt>
              <dd className="text-sm text-erp-text">{quotation.created_at?.slice(0, 10)}</dd>
            </div>
            {quotation.notes && (
              <div className="col-span-2">
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'ملاحظات' : 'Notes'}</dt>
                <dd className="text-sm text-erp-text">{quotation.notes}</dd>
              </div>
            )}
            {quotation.portal_response && (
              <div>
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'رد العميل' : 'Portal Response'}</dt>
                <dd className="text-sm text-erp-text">
                  <StatusPill status={quotation.portal_response} lang={lang} />
                </dd>
              </div>
            )}
          </dl>
        </div>

        {/* Line Items */}
        <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
          <div className="p-4 border-b border-erp-border">
            <h2 className="font-semibold text-erp-text">{ar ? 'الأصناف' : 'Line Items'}</h2>
          </div>
          <DataTable
            columns={columns}
            data={items}
            loading={false}
            keyField="id"
            lang={lang}
            emptyMessage={ar ? 'لا توجد أصناف' : 'No items'}
          />
          <div className="p-4 border-t border-erp-border flex justify-end">
            <div className="text-sm font-semibold text-erp-text">
              {ar ? 'الإجمالي: ' : 'Total: '}{fmtQAR(quotation.total_amount)}
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={showDeleteConfirm}
        title={ar ? 'حذف عرض السعر' : 'Delete Quotation'}
        message={ar ? 'هل أنت متأكد من حذف هذا العرض؟ لا يمكن التراجع.' : 'Are you sure you want to delete this quotation? This cannot be undone.'}
        onConfirm={handleDelete}
        onClose={() => setShowDeleteConfirm(false)}
        loading={deleting}
      />
    </Shell>
  );
}
