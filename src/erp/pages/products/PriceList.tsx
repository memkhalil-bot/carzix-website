import { useEffect, useState, useMemo } from 'react';
import { Save, Download, AlertTriangle } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchAllPrices, fetchPriceTiers, upsertPrice } from '../../api/products';
import { type PriceTier } from '../../api/types';
import { exportCsv } from '../../lib/export';

type PriceRow = {
  id: string;
  variant_id: string;
  price_tier_id: string;
  unit_price: number;
  cost_price: number | null;
  min_price: number | null;
  product_variants: {
    id: string;
    size: string | null;
    sku: string;
    products: { name: string; name_ar: string | null };
  };
  price_tiers: { id: string; name: string; name_ar: string | null; is_default: boolean };
};

type EditMap = Record<string, { unit_price?: number; cost_price?: number; min_price?: number }>;

function gpPct(unit: number, cost: number | null): string {
  if (!cost || cost <= 0 || unit <= 0) return '—';
  const pct = ((unit - cost) / unit) * 100;
  return `${pct.toFixed(1)}%`;
}

function gpColor(unit: number, cost: number | null): string {
  if (!cost || cost <= 0 || unit <= 0) return '';
  const pct = ((unit - cost) / unit) * 100;
  if (pct < 0)  return 'text-red-600 font-semibold';
  if (pct < 20) return 'text-orange-500';
  return 'text-green-600';
}

export function PriceList() {
  const { lang, isAr } = useLang();
  const ar = lang === 'ar';

  const [rows, setRows] = useState<PriceRow[]>([]);
  const [tiers, setTiers] = useState<PriceTier[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<EditMap>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    Promise.all([fetchAllPrices(), fetchPriceTiers()])
      .then(([p, t]) => {
        setRows(p as unknown as PriceRow[]);
        setTiers(t);
      })
      .catch(e => setMsg({ type: 'err', text: e.message }))
      .finally(() => setLoading(false));
  }, []);

  const handleField = (id: string, field: 'unit_price' | 'cost_price' | 'min_price', val: string) => {
    const n = parseFloat(val);
    if (!isNaN(n)) {
      setEditing(prev => ({ ...prev, [id]: { ...prev[id], [field]: n } }));
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await Promise.all(
        Object.entries(editing).map(([id, fields]) => upsertPrice({ id, ...fields })),
      );
      setRows(prev =>
        prev.map(r => {
          const e = editing[r.id];
          if (!e) return r;
          return { ...r, ...e };
        }),
      );
      setEditing({});
      setMsg({ type: 'ok', text: ar ? 'تم حفظ الأسعار' : 'Prices saved' });
    } catch (e: unknown) {
      setMsg({ type: 'err', text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const grouped = useMemo(() => {
    const acc: Record<string, PriceRow[]> = {};
    rows.forEach(r => {
      const v = r.product_variants;
      const pName = isAr ? v?.products?.name_ar || v?.products?.name : v?.products?.name;
      const key = `${pName}_${v?.id}`;
      if (!acc[key]) acc[key] = [];
      acc[key].push(r);
    });
    return acc;
  }, [rows, isAr]);

  const handleExport = () => {
    const headers = [
      ar ? 'المنتج' : 'Product',
      ar ? 'المقاس' : 'Size',
      ar ? 'الرمز' : 'SKU',
      ...tiers.map(t => t.name),
      ar ? 'سعر التكلفة' : 'Cost Price',
      ar ? 'السعر الأدنى' : 'Min Price',
    ];
    const csvRows = Object.entries(grouped).map(([, priceRows]) => {
      const v = priceRows[0]?.product_variants;
      const name = isAr ? v?.products?.name_ar || v?.products?.name : v?.products?.name;
      const tierPrices = tiers.map(tier => {
        const pr = priceRows.find(r => r.price_tier_id === tier.id);
        return pr?.unit_price ?? '';
      });
      const refRow = priceRows[0];
      return [
        name ?? '',
        v?.size ?? '',
        v?.sku ?? '',
        ...tierPrices,
        refRow?.cost_price ?? '',
        refRow?.min_price ?? '',
      ];
    });
    exportCsv(headers, csvRows, `price-list-${new Date().toISOString().slice(0, 10)}`);
  };

  if (loading) {
    return (
      <Shell title={t('products.priceList', lang)}>
        <div className="text-sm text-erp-muted p-8">{t('common.loading', lang)}</div>
      </Shell>
    );
  }

  return (
    <Shell title={t('products.priceList', lang)}>
      <div className="space-y-4">
        {msg && (
          <div className={`flex items-center gap-2 text-sm px-4 py-2 rounded-lg ${
            msg.type === 'err'
              ? 'bg-red-50 text-red-700 border border-red-200'
              : 'bg-green-50 text-green-700 border border-green-200'
          }`}>
            {msg.type === 'err' && <AlertTriangle size={14} />}
            {msg.text}
            <button onClick={() => setMsg(null)} className="ms-auto opacity-60 hover:opacity-100">×</button>
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="text-sm text-erp-muted">
            {ar ? 'تعديل الأسعار وسعر التكلفة وحساب هامش الربح' : 'Edit prices, cost, and gross profit margin'}
          </p>
          <div className="flex gap-2">
            <button
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-erp-border text-sm text-erp-text hover:bg-gray-50"
            >
              <Download size={14} />
              {ar ? 'تصدير CSV' : 'Export CSV'}
            </button>
            <button
              onClick={handleSave}
              disabled={saving || Object.keys(editing).length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium disabled:opacity-50"
            >
              <Save size={14} />
              {saving ? t('common.loading', lang) : t('common.save', lang)}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-erp-border overflow-x-auto bg-white">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-erp-border">
              <tr>
                <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-erp-muted">
                  {ar ? 'المنتج' : 'Product'}
                </th>
                <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-erp-muted">
                  {ar ? 'المقاس' : 'Size'}
                </th>
                {tiers.map(tier => (
                  <th key={tier.id} className="px-4 py-3 text-end text-xs font-semibold uppercase tracking-wide text-erp-muted">
                    {ar ? tier.name_ar || tier.name : tier.name}
                  </th>
                ))}
                <th className="px-4 py-3 text-end text-xs font-semibold uppercase tracking-wide text-erp-muted">
                  {ar ? 'سعر التكلفة' : 'Cost'}
                </th>
                <th className="px-4 py-3 text-end text-xs font-semibold uppercase tracking-wide text-erp-primary">
                  GP%
                </th>
                <th className="px-4 py-3 text-end text-xs font-semibold uppercase tracking-wide text-erp-muted">
                  {ar ? 'الحد الأدنى' : 'Min Price'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {Object.entries(grouped).map(([key, priceRows]) => {
                const v = priceRows[0]?.product_variants;
                const refRow = priceRows[0];
                const currentCost = editing[refRow?.id]?.cost_price ?? refRow?.cost_price;
                const currentMin  = editing[refRow?.id]?.min_price  ?? refRow?.min_price;

                return (
                  <tr key={key} className="hover:bg-gray-50/50">
                    <td className="px-4 py-3 font-medium text-erp-text">
                      {isAr ? v?.products?.name_ar || v?.products?.name : v?.products?.name}
                    </td>
                    <td className="px-4 py-3 text-erp-muted tabular-nums">{v?.size ?? '—'}</td>

                    {tiers.map(tier => {
                      const pr = priceRows.find(r => r.price_tier_id === tier.id);
                      if (!pr) return (
                        <td key={tier.id} className="px-4 py-3 text-end text-erp-muted">—</td>
                      );
                      const currentPrice = editing[pr.id]?.unit_price ?? pr.unit_price;
                      const belowMin = currentMin != null && currentPrice < currentMin;
                      return (
                        <td key={tier.id} className="px-4 py-3 text-end">
                          <input
                            type="number"
                            step="0.01"
                            defaultValue={pr.unit_price}
                            onChange={e => handleField(pr.id, 'unit_price', e.target.value)}
                            className={`w-28 text-end rounded border px-2 py-1 text-sm bg-transparent focus:outline-none focus:ring-1 focus:ring-erp-primary tabular-nums ${
                              belowMin
                                ? 'border-red-400 text-red-600'
                                : 'border-erp-border'
                            }`}
                            title={belowMin ? (ar ? 'أقل من الحد الأدنى!' : 'Below minimum price!') : undefined}
                          />
                        </td>
                      );
                    })}

                    {/* Cost price — same row (using first tier row's id for cost/min) */}
                    <td className="px-4 py-3 text-end">
                      {refRow ? (
                        <input
                          type="number"
                          step="0.01"
                          defaultValue={refRow.cost_price ?? ''}
                          onChange={e => handleField(refRow.id, 'cost_price', e.target.value)}
                          className="w-28 text-end rounded border border-erp-border px-2 py-1 text-sm bg-transparent focus:outline-none focus:ring-1 focus:ring-erp-primary tabular-nums"
                          placeholder="0.00"
                        />
                      ) : '—'}
                    </td>

                    {/* GP% — computed from first tier (default) price */}
                    <td className="px-4 py-3 text-end tabular-nums">
                      {(() => {
                        const defaultTier = tiers.find(t => t.is_default) || tiers[0];
                        if (!defaultTier) return '—';
                        const defPr = priceRows.find(r => r.price_tier_id === defaultTier.id);
                        if (!defPr) return '—';
                        const price = editing[defPr.id]?.unit_price ?? defPr.unit_price;
                        return (
                          <span className={gpColor(price, currentCost ?? null)}>
                            {gpPct(price, currentCost ?? null)}
                          </span>
                        );
                      })()}
                    </td>

                    {/* Min price */}
                    <td className="px-4 py-3 text-end">
                      {refRow ? (
                        <input
                          type="number"
                          step="0.01"
                          defaultValue={refRow.min_price ?? ''}
                          onChange={e => handleField(refRow.id, 'min_price', e.target.value)}
                          className="w-28 text-end rounded border border-erp-border px-2 py-1 text-sm bg-transparent focus:outline-none focus:ring-1 focus:ring-erp-primary tabular-nums"
                          placeholder="0.00"
                        />
                      ) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {Object.keys(grouped).length === 0 && (
            <div className="text-center py-12 text-erp-muted text-sm">
              {ar ? 'لا توجد أسعار مسجّلة' : 'No prices found'}
            </div>
          )}
        </div>

        <p className="text-xs text-erp-muted">
          {ar
            ? '* يُحسب هامش الربح (GP%) من السعر الافتراضي. الخلية الحمراء تعني أن السعر أقل من الحد الأدنى المسموح.'
            : '* GP% is calculated from the default tier price. Red cells indicate prices below the minimum floor.'
          }
        </p>
      </div>
    </Shell>
  );
}
