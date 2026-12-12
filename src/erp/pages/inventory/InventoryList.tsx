import { useEffect, useState } from 'react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';

interface StockRow {
  variant_id: string;
  sku: string;
  product_name: string;
  product_name_ar: string;
  size: string;
  quantity_on_hand: number;
  minimum_stock: number;
  average_cost_usd: number;
  stock_value_usd: number;
  is_low_stock: boolean;
  warehouse_name: string;
}

export function InventoryList() {
  const { lang, isAr } = useLang();
  const [rows, setRows] = useState<StockRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    supabase.rpc('erp_stock_overview').then(({ data }) => {
      if (data) setRows(data as StockRow[]);
      setLoading(false);
    });
  }, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    return (
      r.sku.toLowerCase().includes(q) ||
      r.product_name.toLowerCase().includes(q) ||
      r.product_name_ar?.toLowerCase().includes(q)
    );
  });

  const totalValue = rows.reduce((s, r) => s + (r.stock_value_usd ?? 0), 0);

  const columns: Column<StockRow>[] = [
    { key: 'sku', header: t('inventory.sku', lang), sortable: true },
    {
      key: 'product_name',
      header: t('inventory.product', lang),
      render: r => isAr ? (r.product_name_ar || r.product_name) : r.product_name,
      sortable: true,
    },
    { key: 'size', header: t('inventory.size', lang), sortable: true },
    {
      key: 'quantity_on_hand',
      header: t('inventory.onHand', lang),
      align: 'right',
      sortable: true,
      render: r => (
        <span className={r.is_low_stock ? 'text-red-600 dark:text-red-400 font-semibold' : ''}>
          {r.quantity_on_hand}
        </span>
      ),
    },
    {
      key: 'minimum_stock',
      header: t('inventory.minStock', lang),
      align: 'right',
      render: r => r.minimum_stock,
    },
    {
      key: 'average_cost_usd',
      header: t('inventory.costUSD', lang),
      align: 'right',
      render: r => `$${Number(r.average_cost_usd).toFixed(2)}`,
    },
    {
      key: 'stock_value_usd',
      header: t('inventory.valueUSD', lang),
      align: 'right',
      sortable: true,
      render: r => `$${Number(r.stock_value_usd).toFixed(2)}`,
    },
    {
      key: 'is_low_stock',
      header: t('common.status', lang),
      align: 'center',
      render: r => r.is_low_stock
        ? <StatusPill status="low" label={t('inventory.lowStock', lang)} />
        : <StatusPill status="active" label="OK" />,
    },
  ];

  return (
    <Shell title={t('nav.inventory', lang)}>
      <div className="space-y-4">
        {/* Summary bar */}
        <div className="flex flex-wrap gap-4 items-center justify-between">
          <div className="flex gap-6 text-sm">
            <span className="text-gray-500">
              {lang === 'ar' ? 'إجمالي الأصناف:' : 'Total SKUs:'}{' '}
              <strong className="text-gray-900 dark:text-white">{rows.length}</strong>
            </span>
            <span className="text-gray-500">
              {lang === 'ar' ? 'القيمة الإجمالية:' : 'Total Value:'}{' '}
              <strong className="text-gray-900 dark:text-white">${totalValue.toFixed(2)}</strong>
            </span>
            <span className="text-orange-600 dark:text-orange-400">
              {lang === 'ar' ? 'مخزون منخفض:' : 'Low Stock:'}{' '}
              <strong>{rows.filter(r => r.is_low_stock).length}</strong>
            </span>
          </div>
          <input
            type="search"
            placeholder={t('common.search', lang) + '…'}
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm w-56 focus:outline-none focus:ring-2 focus:ring-erp-primary"
          />
        </div>

        <DataTable
          data={filtered as any[]}
          columns={columns as any}
          keyField="variant_id"
          loading={loading}
          emptyMessage={t('common.noData', lang)}
          stickyHeader
          defaultPageSize={25}
          exportFilename="inventory"
          lang={lang}
        />
      </div>
    </Shell>
  );
}
