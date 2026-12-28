import { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, Package } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatCard } from '../../components/ui/StatCard';
import { EmptyState } from '../../components/ui/EmptyState';
import { SearchBar } from '../../components/ui/SearchBar';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../contexts/LangContext';
import { fmtDate } from '../../lib/format';

interface LowStockRow {
  inventory_id: string;
  variant_id: string;
  warehouse_id: string;
  sku: string;
  product_name: string;
  product_name_ar: string;
  size: string | null;
  warehouse_name: string;
  quantity_on_hand: number;
  minimum_stock: number;
  shortage: number;
  updated_at: string;
}

export function ReorderAlerts() {
  const { isAr } = useLang();
  const ar = isAr;

  const [rows, setRows] = useState<LowStockRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [lastRefresh, setLastRefresh] = useState(new Date());

  async function loadAlerts() {
    setLoading(true);
    const { data: allData } = await supabase
      .from('inventory')
      .select(`
        id,
        variant_id,
        warehouse_id,
        quantity_on_hand,
        minimum_stock,
        updated_at,
        warehouses(name),
        product_variants(sku,size,products(name,name_ar))
      `)
      .order('quantity_on_hand', { ascending: true });

    setLoading(false);
    setLastRefresh(new Date());

    if (!allData) return;

    const lowStock: LowStockRow[] = (allData as any[])
      .filter(r => r.quantity_on_hand <= (r.minimum_stock ?? 0))
      .map(r => ({
        inventory_id: r.id,
        variant_id: r.variant_id,
        warehouse_id: r.warehouse_id,
        sku: r.product_variants?.sku ?? '',
        product_name: r.product_variants?.products?.name ?? '',
        product_name_ar: r.product_variants?.products?.name_ar ?? '',
        size: r.product_variants?.size ?? null,
        warehouse_name: r.warehouses?.name ?? '',
        quantity_on_hand: r.quantity_on_hand ?? 0,
        minimum_stock: r.minimum_stock ?? 0,
        shortage: (r.minimum_stock ?? 0) - (r.quantity_on_hand ?? 0),
        updated_at: r.updated_at ?? '',
      }));

    setRows(lowStock);
  }

  useEffect(() => {
    loadAlerts();
  }, []);

  const filtered = rows.filter(r => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      r.sku.toLowerCase().includes(q) ||
      r.product_name.toLowerCase().includes(q) ||
      r.product_name_ar.includes(q) ||
      r.warehouse_name.toLowerCase().includes(q)
    );
  });

  const criticalCount = rows.filter(r => r.quantity_on_hand === 0).length;
  const lowCount = rows.filter(r => r.quantity_on_hand > 0).length;

  const columns: Column<LowStockRow>[] = [
    {
      key: 'sku',
      header: 'SKU',
      render: row => (
        <div>
          <div className="font-mono font-medium text-sm">{row.sku}</div>
          {row.size && <div className="text-xs text-erp-muted">{row.size}</div>}
        </div>
      ),
    },
    {
      key: 'product',
      header: ar ? 'المنتج' : 'Product',
      render: row => (
        <span className="text-sm">{ar ? (row.product_name_ar || row.product_name) : row.product_name}</span>
      ),
    },
    {
      key: 'warehouse',
      header: ar ? 'المستودع' : 'Warehouse',
      render: row => <span className="text-sm">{row.warehouse_name}</span>,
    },
    {
      key: 'quantity_on_hand',
      header: ar ? 'المخزون الحالي' : 'On Hand',
      className: 'text-end',
      render: row => (
        <span className={`font-medium tabular-nums ${row.quantity_on_hand === 0 ? 'text-red-600' : 'text-orange-600'}`}>
          {row.quantity_on_hand}
        </span>
      ),
    },
    {
      key: 'minimum_stock',
      header: ar ? 'الحد الأدنى' : 'Min Stock',
      className: 'text-end',
      render: row => <span className="tabular-nums text-erp-muted">{row.minimum_stock}</span>,
    },
    {
      key: 'shortage',
      header: ar ? 'العجز' : 'Shortage',
      className: 'text-end',
      render: row => (
        <span className="tabular-nums font-medium text-red-600">
          {row.shortage > 0 ? `-${row.shortage}` : '0'}
        </span>
      ),
    },
    {
      key: 'severity',
      header: ar ? 'الأولوية' : 'Priority',
      render: row => (
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
          row.quantity_on_hand === 0
            ? 'bg-red-100 text-red-700'
            : 'bg-orange-100 text-orange-700'
        }`}>
          {row.quantity_on_hand === 0
            ? (ar ? 'نفذ المخزون' : 'Out of Stock')
            : (ar ? 'مخزون منخفض' : 'Low Stock')}
        </span>
      ),
    },
    {
      key: 'updated_at',
      header: ar ? 'آخر تحديث' : 'Last Updated',
      render: row => <span className="text-xs text-erp-muted">{fmtDate(row.updated_at)}</span>,
    },
  ];

  const title = ar ? 'تنبيهات إعادة الطلب' : 'Reorder Alerts';

  return (
    <Shell title={title}>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-erp-text">{title}</h1>
            <p className="text-sm text-erp-muted mt-1">
              {ar
                ? 'المنتجات التي وصلت أو تجاوزت الحد الأدنى للمخزون'
                : 'Products at or below minimum stock level'}
            </p>
          </div>
          <button
            onClick={loadAlerts}
            disabled={loading}
            className="flex items-center gap-2 border border-erp-border hover:bg-gray-50 px-3 py-2 rounded-lg text-sm transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {ar ? 'تحديث' : 'Refresh'}
          </button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <StatCard
            title={ar ? 'إجمالي التنبيهات' : 'Total Alerts'}
            value={rows.length}
            icon={AlertTriangle}
            color={rows.length > 0 ? 'red' : 'green'}
          />
          <StatCard
            title={ar ? 'نفذ المخزون' : 'Out of Stock'}
            value={criticalCount}
            icon={Package}
            color={criticalCount > 0 ? 'red' : 'green'}
          />
          <StatCard
            title={ar ? 'مخزون منخفض' : 'Low Stock'}
            value={lowCount}
            icon={AlertTriangle}
            color={lowCount > 0 ? 'orange' : 'green'}
          />
        </div>

        {/* Search + table */}
        <div className="bg-white rounded-xl border border-erp-border">
          {!loading && rows.length > 0 && (
            <div className="px-6 pt-4">
              <SearchBar
                value={search}
                onChange={setSearch}
                placeholder={ar ? 'بحث بـ SKU أو المنتج أو المستودع...' : 'Search by SKU, product or warehouse...'}
              />
            </div>
          )}

          {!loading && rows.length === 0 ? (
            <EmptyState
              icon={Package}
              title={ar ? 'جميع المنتجات في مستوى جيد' : 'All products are well-stocked'}
              description={ar
                ? 'لا توجد منتجات تحتاج إلى إعادة طلب حاليًا'
                : 'No products require reordering at this time'}
            />
          ) : (
            <DataTable
              columns={columns}
              data={filtered}
              keyField="variant_id"
              loading={loading}
              emptyMessage={ar ? 'لا توجد تنبيهات' : 'No alerts found'}
            />
          )}
        </div>

        {!loading && (
          <p className="text-xs text-erp-muted text-end">
            {ar ? 'آخر تحديث:' : 'Last refreshed:'}{' '}
            {lastRefresh.toLocaleTimeString(ar ? 'ar' : 'en', { hour: '2-digit', minute: '2-digit' })}
          </p>
        )}
      </div>
    </Shell>
  );
}
