import { useEffect, useState, useRef } from 'react';
import { useParams, useLocation } from 'wouter';
import { ArrowLeft, Package, Tag, Layers, BarChart2, Download } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { useLang } from '../../contexts/LangContext';
import {
  fetchProductById, fetchVariantsByProduct, fetchAllPrices, fetchPriceTiers,
  fetchProductStock,
  type VariantStockRow,
} from '../../api/products';
import { exportCsv } from '../../lib/export';
import { fmtQAR, fmtDate } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { Product, ProductVariant, VariantPrice, PriceTier } from '../../api/types';

type TabId = 'overview' | 'variants' | 'stock';

export function ProductDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { lang, isAr } = useLang();
  const ar = isAr;

  const [product, setProduct] = useState<Product | null>(null);
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [prices, setPrices] = useState<VariantPrice[]>([]);
  const [tiers, setTiers] = useState<PriceTier[]>([]);
  const [stock, setStock] = useState<VariantStockRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabId>('overview');
  const [err, setErr] = useState('');
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const rateRef = useRef(false);

  useEffect(() => {
    if (rateRef.current) return;
    rateRef.current = true;
    supabase.from('company_settings').select('usd_to_qar_rate').single()
      .then(({ data }) => { if (data?.usd_to_qar_rate) setUsdRate(Number(data.usd_to_qar_rate)); });
  }, []);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([
      fetchProductById(id),
      fetchVariantsByProduct(id),
      fetchPriceTiers(),
      fetchProductStock(id),
    ]).then(([prod, vars, trs, stk]) => {
      setProduct(prod);
      setVariants(vars);
      setTiers(trs);
      setStock(stk);
      return fetchAllPrices().then(all => {
        const varIds = new Set(vars.map(v => v.id));
        setPrices(all.filter(p => varIds.has(p.variant_id)));
      });
    }).catch(e => setErr(e.message))
      .finally(() => setLoading(false));
  }, [id]);


  const tabs: { id: TabId; labelEn: string; labelAr: string }[] = [
    { id: 'overview', labelEn: 'Overview', labelAr: 'نظرة عامة' },
    { id: 'variants', labelEn: 'Variants & Pricing', labelAr: 'المتغيرات والأسعار' },
    { id: 'stock', labelEn: 'Stock Levels', labelAr: 'مستويات المخزون' },
  ];

  if (loading) {
    return (
      <Shell title={ar ? 'تفاصيل المنتج' : 'Product Detail'}>
        <div className="flex items-center justify-center h-64 text-erp-muted">
          {ar ? 'جاري التحميل...' : 'Loading...'}
        </div>
      </Shell>
    );
  }

  if (err || !product) {
    return (
      <Shell title={ar ? 'تفاصيل المنتج' : 'Product Detail'}>
        <div className="text-red-600 text-sm p-4">{err || (ar ? 'المنتج غير موجود' : 'Product not found')}</div>
      </Shell>
    );
  }

  const cat = product.product_categories as any;

  // Build variant-price map: variant_id → { tier_id → price }
  const variantPriceMap: Record<string, Record<string, number>> = {};
  for (const p of prices) {
    if (!variantPriceMap[p.variant_id]) variantPriceMap[p.variant_id] = {};
    variantPriceMap[p.variant_id][p.price_tier_id] = p.unit_price;
  }

  const activeTiers = tiers.filter(t => t.is_active !== false);

  /* ------------------------------------------------------------------ */
  /* Overview Tab                                                          */
  /* ------------------------------------------------------------------ */
  const OverviewTab = () => (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      {/* Product Info */}
      <div className="bg-white rounded-xl border border-erp-border p-6 space-y-4">
        <h2 className="text-base font-semibold text-erp-text flex items-center gap-2">
          <Package size={16} className="text-erp-primary" />
          {ar ? 'معلومات المنتج' : 'Product Information'}
        </h2>
        <dl className="space-y-3 text-sm">
          <div className="flex justify-between">
            <dt className="text-erp-muted">{ar ? 'الاسم (إنجليزي)' : 'Name (English)'}</dt>
            <dd className="font-medium text-erp-text">{product.name}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-erp-muted">{ar ? 'الاسم (عربي)' : 'Name (Arabic)'}</dt>
            <dd className="font-medium text-erp-text">{product.name_ar || '—'}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-erp-muted">{ar ? 'الرمز' : 'SKU'}</dt>
            <dd className="font-mono text-erp-text">{product.sku}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-erp-muted">{ar ? 'الفئة' : 'Category'}</dt>
            <dd className="text-erp-text">{cat ? (ar ? cat.name_ar : cat.name) : '—'}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-erp-muted">{ar ? 'الحالة' : 'Status'}</dt>
            <dd><StatusPill status={product.status} lang={lang} /></dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-erp-muted">{ar ? 'منشور' : 'Published'}</dt>
            <dd>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${product.is_published ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-500'}`}>
                {product.is_published ? (ar ? 'نعم' : 'Yes') : (ar ? 'لا' : 'No')}
              </span>
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-erp-muted">{ar ? 'تاريخ الإنشاء' : 'Created'}</dt>
            <dd className="text-erp-text">{fmtDate(product.created_at)}</dd>
          </div>
        </dl>
      </div>

      {/* Features & Summary */}
      <div className="bg-white rounded-xl border border-erp-border p-6 space-y-4">
        <h2 className="text-base font-semibold text-erp-text flex items-center gap-2">
          <Tag size={16} className="text-erp-primary" />
          {ar ? 'المميزات والملخص' : 'Features & Summary'}
        </h2>

        {/* Stats */}
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-erp-workspace rounded-lg p-3 text-center">
            <div className="text-2xl font-bold text-erp-primary">{variants.length}</div>
            <div className="text-xs text-erp-muted mt-0.5">{ar ? 'متغيرات' : 'Variants'}</div>
          </div>
          <div className="bg-erp-workspace rounded-lg p-3 text-center">
            <div className="text-2xl font-bold text-erp-primary">
              {stock.reduce((s, r) => s + r.quantity_on_hand, 0).toLocaleString()}
            </div>
            <div className="text-xs text-erp-muted mt-0.5">{ar ? 'المخزون الكلي' : 'Total Stock'}</div>
          </div>
        </div>

        {/* Features list */}
        {product.features && product.features.length > 0 && (
          <div>
            <h3 className="text-xs font-medium text-erp-muted uppercase tracking-wide mb-2">
              {ar ? 'المميزات' : 'Features'}
            </h3>
            <ul className="space-y-1">
              {product.features.map((f, i) => (
                <li key={i} className="text-sm text-erp-text flex items-start gap-2">
                  <span className="text-erp-primary mt-0.5">•</span>
                  {f}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Image */}
        {product.image_url && (
          <div>
            <img src={product.image_url} alt={product.name}
              className="h-32 w-32 object-contain rounded-lg border border-erp-border" />
          </div>
        )}
      </div>
    </div>
  );

  /* ------------------------------------------------------------------ */
  /* Variants & Pricing Tab                                               */
  /* ------------------------------------------------------------------ */
  const VariantsTab = () => {
    const exportVariants = () => {
      const tierCols = activeTiers.map(t => ar ? (t.name_ar ?? t.name) : t.name);
      const headers = ['SKU', ar ? 'الحجم' : 'Size', ar ? 'وحدات/كرتون' : 'Units/Carton', ...tierCols];
      const rows = variants.map(v => [
        v.sku,
        v.size,
        v.units_per_carton ?? '',
        ...activeTiers.map(t => variantPriceMap[v.id]?.[t.id] ?? ''),
      ]);
      exportCsv(headers, rows, `product-${product.sku}-variants`);
    };

    const cols: Column<ProductVariant>[] = [
      { key: 'sku', header: ar ? 'الرمز' : 'SKU', render: v => <span className="font-mono text-xs">{v.sku}</span> },
      { key: 'size', header: ar ? 'الحجم' : 'Size' },
      { key: 'units_per_carton', header: ar ? 'وحدات/كرتون' : 'Units/Carton', className: 'text-end',
        render: v => v.units_per_carton ?? '—' },
      ...activeTiers.map(t => ({
        key: t.id as keyof ProductVariant,
        header: ar ? (t.name_ar ?? t.name) : t.name,
        className: 'text-end',
        render: (v: ProductVariant) => {
          const price = variantPriceMap[v.id]?.[t.id];
          return price != null ? fmtQAR(price) : <span className="text-erp-muted">—</span>;
        },
      })),
    ];

    return (
      <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-erp-border">
          <h2 className="text-sm font-semibold text-erp-text flex items-center gap-2">
            <Layers size={15} className="text-erp-primary" />
            {ar ? `${variants.length} متغير` : `${variants.length} Variant${variants.length !== 1 ? 's' : ''}`}
          </h2>
          <button onClick={exportVariants}
            className="flex items-center gap-1.5 text-xs text-erp-primary hover:underline">
            <Download size={13} /> {ar ? 'تصدير' : 'Export'}
          </button>
        </div>
        <DataTable data={variants} columns={cols} keyField="id"
          loading={false} emptyMessage={ar ? 'لا توجد متغيرات' : 'No variants'}
          lang={lang} defaultPageSize={25} />
      </div>
    );
  };

  /* ------------------------------------------------------------------ */
  /* Stock Levels Tab                                                      */
  /* ------------------------------------------------------------------ */
  const StockTab = () => {
    const exportStock = () => {
      const headers = [
        ar ? 'الرمز' : 'SKU',
        ar ? 'الحجم' : 'Size',
        ar ? 'المستودع' : 'Warehouse',
        ar ? 'المتاح' : 'On Hand',
        ar ? 'المحجوز' : 'Reserved',
        ar ? 'الحد الأدنى' : 'Min Stock',
        ar ? 'متوسط التكلفة (ر.ق)' : 'Avg Cost (QAR)',
      ];
      const rows = stock.map(r => [
        r.variant_sku, r.variant_size, r.warehouse_name,
        r.quantity_on_hand, r.quantity_reserved, r.minimum_stock,
        usdRate != null ? (r.average_cost_usd * usdRate).toFixed(2) : r.average_cost_usd,
      ]);
      exportCsv(headers, rows, `product-${product.sku}-stock`);
    };

    const totalOnHand = stock.reduce((s, r) => s + r.quantity_on_hand, 0);
    const totalReserved = stock.reduce((s, r) => s + r.quantity_reserved, 0);
    const lowStockCount = stock.filter(r => r.quantity_on_hand <= r.minimum_stock).length;

    const cols: Column<VariantStockRow>[] = [
      { key: 'variant_sku', header: ar ? 'الرمز' : 'SKU', render: r => <span className="font-mono text-xs">{r.variant_sku}</span> },
      { key: 'variant_size', header: ar ? 'الحجم' : 'Size' },
      { key: 'warehouse_name', header: ar ? 'المستودع' : 'Warehouse',
        render: r => <span>{r.warehouse_name} <span className="text-erp-muted text-xs">({r.warehouse_code})</span></span> },
      { key: 'quantity_on_hand', header: ar ? 'المتاح' : 'On Hand', className: 'text-end',
        render: r => (
          <span className={r.quantity_on_hand <= r.minimum_stock ? 'text-red-600 font-semibold' : ''}>
            {r.quantity_on_hand.toLocaleString()}
          </span>
        ) },
      { key: 'quantity_reserved', header: ar ? 'المحجوز' : 'Reserved', className: 'text-end',
        render: r => r.quantity_reserved.toLocaleString() },
      { key: 'minimum_stock', header: ar ? 'الحد الأدنى' : 'Min Stock', className: 'text-end',
        render: r => r.minimum_stock.toLocaleString() },
      { key: 'average_cost_usd', header: ar ? 'متوسط التكلفة (ر.ق)' : 'Avg Cost (QAR)', className: 'text-end',
        render: r => usdRate != null ? fmtQAR(r.average_cost_usd * usdRate) : '—' },
    ];

    return (
      <div className="space-y-4">
        {/* KPI row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-erp-border p-4">
            <div className="text-xs text-erp-muted mb-1">{ar ? 'إجمالي المتاح' : 'Total On Hand'}</div>
            <div className="text-2xl font-bold text-erp-text">{totalOnHand.toLocaleString()}</div>
          </div>
          <div className="bg-white rounded-xl border border-erp-border p-4">
            <div className="text-xs text-erp-muted mb-1">{ar ? 'إجمالي المحجوز' : 'Total Reserved'}</div>
            <div className="text-2xl font-bold text-erp-text">{totalReserved.toLocaleString()}</div>
          </div>
          <div className="bg-white rounded-xl border border-erp-border p-4">
            <div className="text-xs text-erp-muted mb-1">{ar ? 'مستودعات منخفضة' : 'Low Stock Locations'}</div>
            <div className={`text-2xl font-bold ${lowStockCount > 0 ? 'text-red-600' : 'text-green-600'}`}>
              {lowStockCount}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-erp-border">
            <h2 className="text-sm font-semibold text-erp-text flex items-center gap-2">
              <BarChart2 size={15} className="text-erp-primary" />
              {ar ? 'توزيع المخزون' : 'Stock Distribution'}
            </h2>
            <button onClick={exportStock}
              className="flex items-center gap-1.5 text-xs text-erp-primary hover:underline">
              <Download size={13} /> {ar ? 'تصدير' : 'Export'}
            </button>
          </div>
          <DataTable data={stock} columns={cols} keyField="variant_id"
            loading={false} emptyMessage={ar ? 'لا يوجد مخزون' : 'No stock records'}
            lang={lang} defaultPageSize={25} />
        </div>
      </div>
    );
  };

  return (
    <Shell title={ar ? product.name_ar ?? product.name : product.name}>
      <div className="space-y-4">
        {/* Back + header */}
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/erp/products')}
            className="p-1.5 rounded-lg hover:bg-gray-100 text-erp-muted hover:text-erp-text transition-colors">
            <ArrowLeft size={18} />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold text-erp-text truncate">
              {ar ? (product.name_ar ?? product.name) : product.name}
            </h1>
            <p className="text-sm text-erp-muted font-mono">{product.sku}</p>
          </div>
          <StatusPill status={product.status} lang={lang} />
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-erp-border">
          {tabs.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px ${
                tab === t.id
                  ? 'border-erp-primary text-erp-primary'
                  : 'border-transparent text-erp-muted hover:text-erp-text'
              }`}>
              {ar ? t.labelAr : t.labelEn}
            </button>
          ))}
        </div>

        {/* Tab content */}
        {tab === 'overview' && <OverviewTab />}
        {tab === 'variants' && <VariantsTab />}
        {tab === 'stock' && <StockTab />}
      </div>
    </Shell>
  );
}
