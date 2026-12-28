import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { ArrowLeft, Truck, Package, Hash, Calendar } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StatusPill } from '../../components/ui/StatusPill';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { fetchDeliveryNote, dispatchDeliveryNote } from '../../api/sales';

export default function DeliveryNoteDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { lang } = useLang();
  const ar = lang === 'ar';
  const { hasPermission } = useAuth();

  const [dn, setDn] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dispatching, setDispatching] = useState(false);
  const [showDispatchConfirm, setShowDispatchConfirm] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchDeliveryNote(id)
      .then(setDn)
      .catch(() => setError(ar ? 'فشل تحميل مذكرة التسليم' : 'Failed to load delivery note'))
      .finally(() => setLoading(false));
  }, [id]);

  const handleDispatch = async () => {
    if (!dn) return;
    setDispatching(true);
    try {
      await dispatchDeliveryNote(dn.id);
      const updated = await fetchDeliveryNote(dn.id);
      setDn(updated);
    } catch {
      setError(ar ? 'فشل الإرسال' : 'Dispatch failed');
    } finally {
      setDispatching(false);
      setShowDispatchConfirm(false);
    }
  };

  const items: any[] = dn?.delivery_note_items ?? [];
  const customer = dn?.customers;
  const totalQtyDispatched = items.reduce((s: number, i: any) => s + (i.quantity_dispatched ?? 0), 0);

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
            <div className="text-xs text-erp-muted">{row.description}</div>
          </div>
        );
      },
    },
    { key: 'sku', header: 'SKU', render: (row) => <span className="font-mono text-xs">{row.product_variants?.sku ?? '—'}</span> },
    { key: 'qty_ordered', header: ar ? 'الكمية المطلوبة' : 'Qty Ordered', className: 'text-end', render: (row) => row.quantity_ordered },
    {
      key: 'qty_dispatched',
      header: ar ? 'الكمية المرسلة' : 'Qty Dispatched',
      className: 'text-end',
      render: (row) => {
        const pct = row.quantity_ordered > 0 ? row.quantity_dispatched / row.quantity_ordered : 0;
        const color = pct >= 1 ? 'text-green-600' : pct > 0 ? 'text-yellow-600' : 'text-erp-muted';
        return <span className={`font-medium ${color}`}>{row.quantity_dispatched}</span>;
      },
    },
  ];

  if (loading) return <Shell title={ar ? 'مذكرة التسليم' : 'Delivery Note'}><div className="p-6 text-erp-muted text-sm">{ar ? 'جارٍ التحميل...' : 'Loading...'}</div></Shell>;
  if (!dn) return <Shell title={ar ? 'مذكرة التسليم' : 'Delivery Note'}><div className="p-6 text-red-500 text-sm">{error || (ar ? 'غير موجود' : 'Not found')}</div></Shell>;

  return (
    <Shell title={`${ar ? 'مذكرة تسليم' : 'Delivery Note'} ${dn.dn_number}`}>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate('/erp/sales/delivery-notes')} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
              <ArrowLeft className="w-5 h-5 text-erp-muted" />
            </button>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold text-erp-text">{dn.dn_number}</h1>
                <StatusPill status={dn.status} lang={lang} />
              </div>
              <p className="text-sm text-erp-muted mt-1">{customer?.name ?? dn.customer_name}</p>
            </div>
          </div>
          {dn.status === 'draft' && hasPermission('sales', 'edit') && (
            <button
              onClick={() => setShowDispatchConfirm(true)}
              className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
            >
              <Truck className="w-4 h-4" />
              {ar ? 'إرسال' : 'Dispatch'}
            </button>
          )}
        </div>

        {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-sm">{error}</div>}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <StatCard title={ar ? 'الحالة' : 'Status'} value={dn.status} icon={Truck} />
          <StatCard title={ar ? 'عدد الأصناف' : 'Line Items'} value={items.length.toString()} icon={Package} />
          <StatCard title={ar ? 'إجمالي الكميات' : 'Total Dispatched'} value={totalQtyDispatched.toString()} icon={Hash} />
          <StatCard title={ar ? 'تاريخ الإرسال' : 'Dispatch Date'} value={dn.dispatch_date?.slice(0, 10) ?? '—'} icon={Calendar} />
        </div>

        {/* Details */}
        <div className="bg-white rounded-xl border border-erp-border p-6">
          <h2 className="text-lg font-semibold text-erp-text mb-4">{ar ? 'تفاصيل مذكرة التسليم' : 'Delivery Note Details'}</h2>
          <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <dt className="text-xs text-erp-muted mb-1">{ar ? 'العميل' : 'Customer'}</dt>
              <dd className="text-sm font-medium text-erp-text">{customer?.name ?? dn.customer_name}</dd>
            </div>
            {dn.sales_orders?.order_number && (
              <div>
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'أمر البيع' : 'Sales Order'}</dt>
                <dd className="text-sm text-erp-text">
                  <button onClick={() => navigate(`/erp/sales/orders/${dn.order_id}`)} className="text-erp-primary hover:underline text-xs font-mono">
                    {dn.sales_orders.order_number}
                  </button>
                </dd>
              </div>
            )}
            {dn.shipping_address && (
              <div className="col-span-2">
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'عنوان الشحن' : 'Shipping Address'}</dt>
                <dd className="text-sm text-erp-text">{dn.shipping_address}</dd>
              </div>
            )}
            {dn.notes && (
              <div className="col-span-2">
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'ملاحظات' : 'Notes'}</dt>
                <dd className="text-sm text-erp-text">{dn.notes}</dd>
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
        </div>
      </div>

      <ConfirmDialog
        open={showDispatchConfirm}
        title={ar ? 'إرسال مذكرة التسليم' : 'Dispatch Delivery Note'}
        message={ar ? 'هل تريد تأكيد إرسال هذه المذكرة؟' : 'Are you sure you want to dispatch this delivery note?'}
        onConfirm={handleDispatch}
        onClose={() => setShowDispatchConfirm(false)}
        loading={dispatching}
      />
    </Shell>
  );
}
