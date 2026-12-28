import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { ArrowLeft, Package, Hash, Calendar, CalendarDays } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { useLang } from '../../contexts/LangContext';
import { fetchGoodsReceipt } from '../../api/procurement';

export default function GoodsReceiptDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { lang } = useLang();
  const ar = lang === 'ar';

  const [grn, setGrn] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchGoodsReceipt(id)
      .then(setGrn)
      .catch(() => setError(ar ? 'فشل تحميل إيصال الاستلام' : 'Failed to load goods receipt'))
      .finally(() => setLoading(false));
  }, [id]);

  const lines: any[] = grn?.goods_receipt_lines ?? [];
  const totalQty = lines.reduce((s: number, l: any) => s + (l.quantity_received ?? 0), 0);

  const columns: Column<any>[] = [
    {
      key: 'name',
      header: ar ? 'المنتج' : 'Product',
      render: (row) => {
        const pv = row.product_variants ?? {};
        const prod = pv.products ?? {};
        return (
          <div>
            <div className="font-medium text-erp-text text-sm">{(ar ? (prod.name_ar || prod.name) : prod.name) ?? row.description ?? '—'}</div>
            <div className="text-xs text-erp-muted font-mono">{pv.sku ?? (ar ? 'غير مربوط بالمخزون' : 'Not linked to stock')}</div>
          </div>
        );
      },
    },
    { key: 'size', header: ar ? 'الحجم' : 'Size', render: (row) => row.product_variants?.size ?? '—' },
    { key: 'qty_received', header: ar ? 'الكمية المستلمة' : 'Qty Received', className: 'text-end', render: (row) => <span className="font-medium text-green-700">{row.quantity_received}</span> },
    { key: 'unit_cost', header: ar ? 'تكلفة الوحدة' : 'Unit Cost', className: 'text-end tabular-nums', render: (row) => row.unit_cost_usd != null ? 'USD ' + Number(row.unit_cost_usd).toFixed(2) : '—' },
    { key: 'notes', header: ar ? 'ملاحظات' : 'Notes', render: (row) => row.notes ?? '—' },
  ];

  if (loading) return <Shell title={ar ? 'إيصال الاستلام' : 'Goods Receipt'}><div className="p-6 text-erp-muted text-sm">{ar ? 'جارٍ التحميل...' : 'Loading...'}</div></Shell>;
  if (!grn) return <Shell title={ar ? 'إيصال الاستلام' : 'Goods Receipt'}><div className="p-6 text-red-500 text-sm">{error || (ar ? 'غير موجود' : 'Not found')}</div></Shell>;

  return (
    <Shell title={`${ar ? 'إيصال استلام' : 'Goods Receipt'} ${grn.grn_number}`}>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-start gap-3">
          <button onClick={() => navigate('/erp/procurement/goods-receipts')} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
            <ArrowLeft className="w-5 h-5 text-erp-muted" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-erp-text">{grn.grn_number}</h1>
            <p className="text-sm text-erp-muted mt-1">{grn.suppliers?.name ?? '—'}</p>
          </div>
        </div>

        {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-sm">{error}</div>}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <StatCard title={ar ? 'عدد الأصناف' : 'Line Items'} value={lines.length.toString()} icon={Package} />
          <StatCard title={ar ? 'إجمالي الكميات' : 'Total Qty'} value={totalQty.toString()} icon={Hash} />
          <StatCard title={ar ? 'تاريخ الاستلام' : 'Receipt Date'} value={grn.receipt_date?.slice(0, 10) ?? '—'} icon={Calendar} />
          <StatCard title={ar ? 'تاريخ الإنشاء' : 'Created'} value={grn.created_at?.slice(0, 10) ?? '—'} icon={CalendarDays} />
        </div>

        {/* Details */}
        <div className="bg-white rounded-xl border border-erp-border p-6">
          <h2 className="text-lg font-semibold text-erp-text mb-4">{ar ? 'تفاصيل إيصال الاستلام' : 'Receipt Details'}</h2>
          <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <dt className="text-xs text-erp-muted mb-1">{ar ? 'المورد' : 'Supplier'}</dt>
              <dd className="text-sm font-medium text-erp-text">{grn.suppliers?.name ?? '—'}</dd>
            </div>
            {grn.purchase_orders?.po_number && (
              <div>
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'أمر الشراء' : 'Purchase Order'}</dt>
                <dd className="text-sm text-erp-text">
                  <button onClick={() => navigate(`/erp/procurement/purchase-orders/${grn.po_id}`)} className="text-erp-primary hover:underline text-xs font-mono">
                    {grn.purchase_orders.po_number}
                  </button>
                </dd>
              </div>
            )}
            {grn.notes && (
              <div className="col-span-2">
                <dt className="text-xs text-erp-muted mb-1">{ar ? 'ملاحظات' : 'Notes'}</dt>
                <dd className="text-sm text-erp-text">{grn.notes}</dd>
              </div>
            )}
          </dl>
        </div>

        {/* Line Items */}
        <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
          <div className="p-4 border-b border-erp-border">
            <h2 className="font-semibold text-erp-text">{ar ? 'الأصناف المستلمة' : 'Received Items'}</h2>
          </div>
          <DataTable columns={columns} data={lines} loading={false} keyField="id" lang={lang} emptyMessage={ar ? 'لا توجد أصناف' : 'No items'} />
        </div>
      </div>
    </Shell>
  );
}
