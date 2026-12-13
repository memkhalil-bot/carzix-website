import { useEffect, useState, useCallback } from 'react';
import { Package, AlertCircle, RefreshCw } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { EmptyState } from '../../components/ui/EmptyState';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';

interface CustodyRow {
  variant_id: string;
  quantity_held: number;
  quantity_reserved: number;
  updated_at: string;
  product_name: string;
  product_name_ar: string | null;
  sku: string;
}

export function RepStockView() {
  const { lang } = useLang();
  const { user } = useAuth();
  const ar = lang === 'ar';

  const [rows, setRows] = useState<CustodyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [totalItems, setTotalItems] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setMsg('');
    try {
      // Resolve employee
      const { data: empRow } = await supabase
        .from('employees')
        .select('id')
        .eq('auth_user_id', user?.id ?? '')
        .single();
      if (!empRow) return;

      const { data, error } = await supabase
        .from('rep_stock_custody')
        .select('variant_id,quantity_held,quantity_reserved,updated_at,product_variants(sku_suffix,products(name,name_ar))')
        .eq('employee_id', empRow.id)
        .order('quantity_held', { ascending: false });
      if (error) { setMsg(error.message); return; }

      const mapped = (data ?? []).map((r: any) => ({
        variant_id: r.variant_id,
        quantity_held: r.quantity_held,
        quantity_reserved: r.quantity_reserved,
        updated_at: r.updated_at,
        product_name: r.product_variants?.products?.name ?? '',
        product_name_ar: r.product_variants?.products?.name_ar ?? null,
        sku: r.product_variants?.sku_suffix ?? '',
      }));
      setRows(mapped);
      setTotalItems(mapped.reduce((s, r) => s + r.quantity_held, 0));
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const columns: Column<CustodyRow>[] = [
    {
      key: 'sku',
      header: ar ? 'الكود' : 'SKU',
      render: r => <span className="font-mono text-xs">{r.sku}</span>,
    },
    {
      key: 'product_name',
      header: ar ? 'المنتج' : 'Product',
      render: r => <span className="text-sm">{ar ? (r.product_name_ar || r.product_name) : r.product_name}</span>,
    },
    {
      key: 'quantity_held',
      header: ar ? 'المتاح' : 'Available',
      className: 'text-end',
      render: r => {
        const avail = r.quantity_held - r.quantity_reserved;
        return (
          <span className={`font-semibold tabular-nums ${avail < 5 ? 'text-orange-600' : 'text-green-600'}`}>
            {avail}
          </span>
        );
      },
    },
    {
      key: 'quantity_reserved',
      header: ar ? 'محجوز' : 'Reserved',
      className: 'text-end',
      render: r => <span className="text-erp-muted text-sm tabular-nums">{r.quantity_reserved}</span>,
    },
    {
      key: 'quantity_held',
      header: ar ? 'الإجمالي' : 'Total Held',
      className: 'text-end',
      render: r => <span className="font-bold tabular-nums">{r.quantity_held}</span>,
    },
  ];

  return (
    <Shell title={ar ? 'مخزون العهدة' : 'My Custody Stock'}>
      <div className="space-y-4">
        {msg && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{msg}</span>
          </div>
        )}

        {/* Summary card */}
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-white rounded-xl border border-erp-border p-4">
            <div className="flex items-center gap-2 mb-1">
              <Package className="w-4 h-4 text-orange-500" />
              <span className="text-xs text-erp-muted">{ar ? 'إجمالي الوحدات' : 'Total Units'}</span>
            </div>
            <p className="text-2xl font-bold text-erp-text">{totalItems}</p>
          </div>
          <div className="bg-white rounded-xl border border-erp-border p-4">
            <div className="flex items-center gap-2 mb-1">
              <Package className="w-4 h-4 text-blue-500" />
              <span className="text-xs text-erp-muted">{ar ? 'عدد الأصناف' : 'SKU Count'}</span>
            </div>
            <p className="text-2xl font-bold text-erp-text">{rows.length}</p>
          </div>
        </div>

        {/* Low stock warning */}
        {rows.some(r => (r.quantity_held - r.quantity_reserved) < 5 && r.quantity_held > 0) && (
          <div className="bg-orange-50 border border-orange-200 rounded-lg px-4 py-3 text-sm text-orange-700">
            {ar ? '⚠️ بعض الأصناف وصلت للحد الأدنى. يُنصح بطلب تجديد المخزون.' : '⚠️ Some items are running low. Consider requesting a stock replenishment.'}
          </div>
        )}

        <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
          {rows.length === 0 && !loading ? (
            <EmptyState
              icon={Package}
              title={ar ? 'لا يوجد مخزون في العهدة' : 'No stock in custody'}
              description={ar ? 'تواصل مع المدير لطلب نقل مخزون إليك' : 'Contact your manager to request a stock transfer'}
              action={
                <button onClick={load} className="flex items-center gap-1 text-sm text-erp-primary hover:underline">
                  <RefreshCw className="w-3.5 h-3.5" /> {ar ? 'تحديث' : 'Refresh'}
                </button>
              }
            />
          ) : (
            <DataTable
              columns={columns}
              data={rows}
              keyField="variant_id"
              loading={loading}
              emptyMessage={ar ? 'لا يوجد مخزون' : 'No stock'}
            />
          )}
        </div>
      </div>
    </Shell>
  );
}
