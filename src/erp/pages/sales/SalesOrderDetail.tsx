import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { ArrowLeft, FileText, Truck, DollarSign, Package, Calendar, CalendarDays } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StatusPill } from '../../components/ui/StatusPill';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { fetchSalesOrder, convertOrderToInvoice, createDnFromOrder } from '../../api/sales';
import { fmtQAR } from '../../lib/format';

export default function SalesOrderDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { lang } = useLang();
  const ar = lang === 'ar';
  const { hasPermission } = useAuth();

  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [converting, setConverting] = useState(false);
  const [creatingDN, setCreatingDN] = useState(false);
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [showInvoiceForm, setShowInvoiceForm] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchSalesOrder(id)
      .then(setOrder)
      .catch(() => setError(ar ? 'فشل تحميل أمر البيع' : 'Failed to load sales order'))
      .finally(() => setLoading(false));
  }, [id]);

  const handleConvertToInvoice = async () => {
    if (!order) return;
    setConverting(true);
    try {
      const invoiceId = await convertOrderToInvoice(order.id, dueDate);
      navigate(`/erp/sales/invoices/${invoiceId}`);
    } catch (e: any) {
      setError(e?.message ?? (ar ? 'فشل إنشاء الفاتورة' : 'Failed to create invoice'));
    } finally {
      setConverting(false);
      setShowInvoiceForm(false);
    }
  };

  const handleCreateDN = async () => {
    if (!order) return;
    setCreatingDN(true);
    try {
      const dnId = await createDnFromOrder(order.id);
      navigate(`/erp/sales/delivery-notes/${dnId}`);
    } catch (e: any) {
      setError(e?.message ?? (ar ? 'فشل إنشاء مذكرة التسليم' : 'Failed to create delivery note'));
    } finally {
      setCreatingDN(false);
    }
  };

  const items: any[] = order?.sales_order_items ?? [];
  const customer = order?.customers;
  const isOpen = order?.status === 'confirmed' || order?.status === 'processing';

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
    { key: 'qty', header: ar ? 'الكمية' : 'Qty', className: 'text-end', render: (row) => row.quantity_ordered },
    { key: 'unit_price', header: ar ? 'سعر الوحدة' : 'Unit Price', className: 'text-end tabular-nums', render: (row) => fmtQAR(row.unit_price) },
    { key: 'discount', header: ar ? 'الخصم %' : 'Disc %', className: 'text-end', render: (row) => row.discount_pct ? `${row.discount_pct}%` : '—' },
    { key: 'line_total', header: ar ? 'الإجمالي' : 'Total', className: 'text-end tabular-nums font-medium', render: (row) => fmtQAR(row.line_total) },
  ];

  if (loading) return <Shell title={ar ? 'أمر البيع' : 'Sales Order'}><div className="p-6 text-erp-muted text-sm">{ar ? 'جارٍ التحميل...' : 'Loading...'}</div></Shell>;
  if (!order) return <Shell title={ar ? 'أمر البيع' : 'Sales Order'}><div className="p-6 text-red-500 text-sm">{error || (ar ? 'غير موجود' : 'Not found')}</div></Shell>;

  return (
    <Shell title={`${ar ? 'أمر بيع' : 'Sales Order'} ${order.order_number}`}>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate('/erp/sales/orders')} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
              <ArrowLeft className="w-5 h-5 text-erp-muted" />
            </button>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold text-erp-text">{order.order_number}</h1>
                <StatusPill status={order.status} lang={lang} />
              </div>
              <p className="text-sm text-erp-muted mt-1">{customer?.name ?? order.customer_id}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isOpen && hasPermission('sales', 'create') && (
              <>
                <button
                  onClick={() => setShowInvoiceForm(true)}
                  className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                  <FileText className="w-4 h-4" />
                  {ar ? 'إنشاء فاتورة' : 'Create Invoice'}
                </button>
                <button
                  onClick={handleCreateDN}
                  disabled={creatingDN}
                  className="flex items-center gap-2 border border-erp-border text-erp-text hover:bg-gray-50 px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                >
                  <Truck className="w-4 h-4" />
                  {ar ? 'إنشاء مذكرة تسليم' : 'Create Delivery Note'}
                </button>
              </>
            )}
          </div>
        </div>

        {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-sm">{error}</div>}

        {/* Invoice due date form */}
        {showInvoiceForm && (
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-end gap-4">
            <div>
              <label className="block text-xs font-medium text-erp-text mb-1">{ar ? 'تاريخ الاستحقاق' : 'Due Date'}</label>
              <input
                type="date"
                value={dueDate}
                onChange={e => setDueDate(e.target.value)}
                className="border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
              />
            </div>
            <button
              onClick={handleConvertToInvoice}
              disabled={converting}
              className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50"
            >
              {converting ? (ar ? 'جارٍ الإنشاء...' : 'Creating...') : (ar ? 'تأكيد' : 'Confirm')}
            </button>
            <button onClick={() => setShowInvoiceForm(false)} className="border border-erp-border px-4 py-2 rounded-lg text-sm">
              {ar ? 'إلغاء' : 'Cancel'}
            </button>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <StatCard title={ar ? 'الإجمالي' : 'Total'} value={fmtQAR(order.total_amount)} icon={DollarSign} />
          <StatCard title={ar ? 'عدد الأصناف' : 'Line Items'} value={items.length.toString()} icon={Package} />
          <StatCard title={ar ? 'تاريخ الطلب' : 'Order Date'} value={order.order_date?.slice(0, 10) ?? '—'} icon={Calendar} />
          <StatCard title={ar ? 'التسليم المتوقع' : 'Expected Delivery'} value={order.expected_delivery?.slice(0, 10) ?? (ar ? 'غير محدد' : 'Not set')} icon={CalendarDays} />
        </div>

        {/* Details */}
        <div className="bg-white rounded-xl border border-erp-border p-6">
          <h2 className="text-lg font-semibold text-erp-text mb-4">{ar ? 'تفاصيل الطلب' : 'Order Details'}</h2>
          <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <dt className="text-xs text-erp-muted mb-1">{ar ? 'العميل' : 'Customer'}</dt>
              <dd className="text-sm font-medium text-erp-text">{customer?.name ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-erp-muted mb-1">{ar ? 'رقم العميل' : 'Customer #'}</dt>
              <dd className="text-sm font-mono text-erp-text">{customer?.customer_number ?? '—'}</dd>
            </div>
            {order.quotation_id && (
              <div>
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'مصدر العرض' : 'From Quotation'}</dt>
                <dd className="text-sm text-erp-text">
                  <button onClick={() => navigate(`/erp/sales/quotations/${order.quotation_id}`)} className="text-erp-primary hover:underline text-xs">
                    {ar ? 'عرض السعر' : 'View Quotation'}
                  </button>
                </dd>
              </div>
            )}
            {order.notes && (
              <div className="col-span-2">
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'ملاحظات' : 'Notes'}</dt>
                <dd className="text-sm text-erp-text">{order.notes}</dd>
              </div>
            )}
          </dl>
        </div>

        {/* Line Items */}
        <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
          <div className="p-4 border-b border-erp-border">
            <h2 className="font-semibold text-erp-text">{ar ? 'الأصناف' : 'Line Items'}</h2>
          </div>
          <DataTable columns={columns} data={items} loading={false} keyField="id" lang={lang} emptyMessage={ar ? 'لا توجد أصناف' : 'No items'} />
          <div className="p-4 border-t border-erp-border flex justify-end">
            <div className="text-sm font-semibold text-erp-text">
              {ar ? 'الإجمالي: ' : 'Total: '}{fmtQAR(order.total_amount)}
            </div>
          </div>
        </div>
      </div>
    </Shell>
  );
}
