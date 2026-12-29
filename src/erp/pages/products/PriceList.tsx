import { useEffect, useRef, useState, useMemo } from 'react';
import { Save, Download, Upload, FileText, History, TrendingUp, X, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Shell } from '../../components/layout/Shell';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import {
  fetchAllPrices,
  fetchPriceTiers,
  upsertPrice,
  fetchPriceHistory,
  type PriceHistoryRow,
} from '../../api/products';
import { type PriceTier } from '../../api/types';
import { exportCsv } from '../../lib/export';
import { fmtQAR } from '../../lib/format';

type PriceRow = {
  id: string;
  variant_id: string;
  price_tier_id: string;
  unit_price: number;
  cost_price: number | null;
  min_price: number | null;
  updated_at: string | null;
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
  return `${(((unit - cost) / unit) * 100).toFixed(1)}%`;
}

function gpColor(unit: number, cost: number | null): string {
  if (!cost || cost <= 0 || unit <= 0) return '';
  const pct = ((unit - cost) / unit) * 100;
  if (pct < 0) return 'text-red-600 font-semibold';
  if (pct < 20) return 'text-orange-500';
  return 'text-green-600';
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' });
}

export function PriceList() {
  const { lang, isAr } = useLang();
  const ar = lang === 'ar';

  const {hasPermission}=useAuth();
  const canDelete=hasPermission("finance","edit");
  const [selected,setSelected]=useState<string[]>([]);
  const [deleteIds,setDeleteIds]=useState<string[]>([]);
  const [rows, setRows] = useState<PriceRow[]>([]);
  const [tiers, setTiers] = useState<PriceTier[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<EditMap>({});
  const [saving, setSaving] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Bulk edit modal
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkPct, setBulkPct] = useState('');
  const [bulkTarget, setBulkTarget] = useState<'unit_price' | 'cost_price'>('unit_price');

  // History modal
  const [histVariantId, setHistVariantId] = useState<string | null>(null);
  const [histVariantName, setHistVariantName] = useState('');
  const [histData, setHistData] = useState<PriceHistoryRow[]>([]);
  const [histLoading, setHistLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    Promise.all([fetchAllPrices(), fetchPriceTiers()])
      .then(([p, t]) => {
        setRows(p as unknown as PriceRow[]);
        setTiers(t);
      })
      .catch(e => setMsg({ type: 'err', text: e.message }))
      .finally(() => setLoading(false));
  }, []);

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

  const groupIds=Object.values(grouped).map(g=>g[0].variant_id);
  const removePrices=async()=>{
    setSaving(true);
    try{
      const {error}=await supabase.rpc('erp_delete_unused_prices',{p_variants:deleteIds});
      if(error)throw error;
      const refreshed=await fetchAllPrices();setRows(refreshed as unknown as PriceRow[]);
      setSelected([]);setEditing({});setDeleteIds([]);setMsg({type:'ok',text:ar?'تم حذف الأسعار غير المستخدمة':'Unused prices deleted'});
    }catch(e){setMsg({type:'err',text:ar?'تعذر حذف أسعار معتمدة أو لها سجل تغييرات.':'Approved prices or prices with history cannot be deleted.'});setDeleteIds([]);}
    finally{setSaving(false);}
  };
  // --- Inline price editing ---
  const handleField = (id: string, field: 'unit_price' | 'cost_price' | 'min_price', val: string) => {
    const n = parseFloat(val);
    if (!isNaN(n)) setEditing(prev => ({ ...prev, [id]: { ...prev[id], [field]: n } }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await Promise.all(
        Object.entries(editing).map(([id, fields]) => upsertPrice({ id, ...fields })),
      );
      const refreshed = await fetchAllPrices();
      setRows(refreshed as unknown as PriceRow[]);
      setEditing({});
      setMsg({ type: 'ok', text: ar ? 'تم حفظ الأسعار' : 'Prices saved' });
    } catch (e: unknown) {
      setMsg({ type: 'err', text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  // --- Export CSV ---
  const handleExport = () => {
    const headers = [
      ar ? 'المنتج' : 'Product',
      ar ? 'المقاس' : 'Size',
      ar ? 'الرمز' : 'SKU',
      ...tiers.map(t => ar ? t.name_ar || t.name : t.name),
      ar ? 'سعر التكلفة' : 'Cost Price',
      ar ? 'الحد الأدنى' : 'Min Price',
      ar ? 'آخر تحديث' : 'Last Updated',
    ];
    const csvRows = Object.entries(grouped).map(([, priceRows]) => {
      const v = priceRows[0]?.product_variants;
      const name = isAr ? v?.products?.name_ar || v?.products?.name : v?.products?.name;
      const tierPrices = tiers.map(tier => {
        const pr = priceRows.find(r => r.price_tier_id === tier.id);
        return pr?.unit_price ?? '';
      });
      const refRow = priceRows[0];
      const latestUpdate = priceRows.reduce((latest, r) => {
        if (!r.updated_at) return latest;
        return !latest || r.updated_at > latest ? r.updated_at : latest;
      }, null as string | null);
      return [
        name ?? '',
        v?.size ?? '',
        v?.sku ?? '',
        ...tierPrices,
        refRow?.cost_price ?? '',
        refRow?.min_price ?? '',
        latestUpdate ? fmtDate(latestUpdate) : '',
      ];
    });
    exportCsv(headers, csvRows, `price-list-${new Date().toISOString().slice(0, 10)}`);
  };

  // --- Download Import Template ---
  const handleTemplate = () => {
    const headers = [
      ar ? 'الرمز' : 'SKU',
      ...tiers.map(t => ar ? t.name_ar || t.name : t.name),
      ar ? 'سعر التكلفة' : 'Cost Price',
      ar ? 'الحد الأدنى' : 'Min Price',
    ];
    // Show all current SKUs with empty prices as a guide
    const skuSet = new Set<string>();
    rows.forEach(r => { if (r.product_variants?.sku) skuSet.add(r.product_variants.sku); });
    const templateRows = Array.from(skuSet).map(sku => {
      const variantRows = rows.filter(r => r.product_variants?.sku === sku);
      const tierPrices = tiers.map(tier => {
        const pr = variantRows.find(r => r.price_tier_id === tier.id);
        return pr?.unit_price ?? '';
      });
      const refRow = variantRows[0];
      return [sku, ...tierPrices, refRow?.cost_price ?? '', refRow?.min_price ?? ''];
    });
    exportCsv(headers, templateRows, `price-import-template`);
  };

  // --- CSV Import ---
  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportLoading(true);
    try {
      const text = await file.text();
      const lines = text.trim().split('\n').filter(l => l.trim());
      if (lines.length < 2) throw new Error(ar ? 'الملف فارغ أو لا يحتوي على بيانات' : 'File is empty');

      const rawHeaders = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));
      const skuIdx = rawHeaders.findIndex(h =>
        h === 'SKU' || h === 'الرمز' || h.toLowerCase() === 'sku',
      );
      if (skuIdx === -1) throw new Error(ar ? 'لم يتم العثور على عمود SKU' : 'SKU column not found');

      const tierColMap: Record<number, string> = {};
      let costIdx = -1;
      let minIdx = -1;
      rawHeaders.forEach((h, i) => {
        const tier = tiers.find(t => t.name === h || t.name_ar === h);
        if (tier) tierColMap[i] = tier.id;
        if (h === 'Cost Price' || h === 'سعر التكلفة') costIdx = i;
        if (h === 'Min Price' || h === 'الحد الأدنى') minIdx = i;
      });

      const updates: Array<{ id: string; unit_price?: number; cost_price?: number; min_price?: number }> = [];

      for (const line of lines.slice(1)) {
        const cols = line.split(',').map(c => c.trim().replace(/^"|"$/g, ''));
        const sku = cols[skuIdx];
        if (!sku) continue;
        const variantRows = rows.filter(r => r.product_variants?.sku === sku);
        if (!variantRows.length) continue;

        Object.entries(tierColMap).forEach(([colStr, tierId]) => {
          const col = parseInt(colStr, 10);
          const val = parseFloat(cols[col]);
          if (isNaN(val)) return;
          const matchRow = variantRows.find(r => r.price_tier_id === tierId);
          if (matchRow) updates.push({ id: matchRow.id, unit_price: val });
        });

        const refRow = variantRows[0];
        if (refRow) {
          if (costIdx !== -1 && cols[costIdx]) {
            const val = parseFloat(cols[costIdx]);
            if (!isNaN(val)) updates.push({ id: refRow.id, cost_price: val });
          }
          if (minIdx !== -1 && cols[minIdx]) {
            const val = parseFloat(cols[minIdx]);
            if (!isNaN(val)) updates.push({ id: refRow.id, min_price: val });
          }
        }
      }

      if (!updates.length) throw new Error(ar ? 'لم يتم العثور على تحديثات صحيحة' : 'No valid updates found');
      await Promise.all(updates.map(u => upsertPrice(u)));
      const refreshed = await fetchAllPrices();
      setRows(refreshed as unknown as PriceRow[]);
      setMsg({ type: 'ok', text: ar ? `تم استيراد ${updates.length} سعر بنجاح` : `Imported ${updates.length} prices` });
    } catch (err: unknown) {
      setMsg({ type: 'err', text: (err as Error).message });
    } finally {
      setImportLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // --- Bulk Edit ---
  const handleBulkApply = () => {
    const pct = parseFloat(bulkPct);
    if (isNaN(pct)) return;
    const factor = 1 + pct / 100;
    const newEditing: EditMap = { ...editing };
    Object.entries(grouped).forEach(([, priceRows]) => {
      if (bulkTarget === 'unit_price') {
        priceRows.forEach(r => {
          const current = newEditing[r.id]?.unit_price ?? r.unit_price;
          newEditing[r.id] = { ...newEditing[r.id], unit_price: parseFloat((current * factor).toFixed(2)) };
        });
      } else {
        const refRow = priceRows[0];
        if (refRow) {
          const current = newEditing[refRow.id]?.cost_price ?? refRow.cost_price ?? 0;
          newEditing[refRow.id] = { ...newEditing[refRow.id], cost_price: parseFloat((current * factor).toFixed(2)) };
        }
      }
    });
    setEditing(newEditing);
    setBulkOpen(false);
    setBulkPct('');
  };

  // --- History ---
  const handleShowHistory = async (variantId: string, variantName: string) => {
    setHistVariantId(variantId);
    setHistVariantName(variantName);
    setHistLoading(true);
    try {
      const data = await fetchPriceHistory(variantId);
      setHistData(data);
    } catch (e) {
      setMsg({ type: 'err', text: (e as Error).message });
      setHistVariantId(null);
    } finally {
      setHistLoading(false);
    }
  };

  if (loading) {
    return (
      <Shell title={t('products.priceList', lang)}>
        <div className="text-sm text-erp-muted p-8">{t('common.loading', lang)}</div>
        <ConfirmDialog open={deleteIds.length>0} onClose={()=>setDeleteIds([])} onConfirm={removePrices} loading={saving} title={ar?"حذف الأسعار":"Delete prices"} message={ar?"سيتم حذف الأسعار غير المعتمدة التي لا تحتوي على سجل تغييرات فقط، وليس المنتج نفسه.":"Only unapproved prices without change history can be deleted, not the product."}/>
    </Shell>
    );
  }

  return (
    <Shell title={t('products.priceList', lang)}>
      <div className="space-y-4">
        {/* Alert */}
        {msg && (
          <div className={`flex items-center gap-2 text-sm px-4 py-2 rounded-lg ${
            msg.type === 'err'
              ? 'bg-red-50 text-red-700 border border-red-200'
              : 'bg-green-50 text-green-700 border border-green-200'
          }`}>
            {msg.text}
            <button onClick={() => setMsg(null)} className="ms-auto opacity-60 hover:opacity-100">×</button>
          </div>
        )}

        {/* Toolbar */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-sm text-erp-muted">
            {ar
              ? 'تعديل الأسعار وسعر التكلفة وحساب هامش الربح'
              : 'Edit prices, cost price and gross profit margin'}
          </p>
          <div className="flex gap-2 flex-wrap">
            {/* Template download */}
            <button
              onClick={handleTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-erp-border text-sm text-erp-text hover:bg-gray-50"
              title={ar ? 'تحميل قالب الاستيراد' : 'Download import template'}
            >
              <FileText size={14} />
              {ar ? 'قالب' : 'Template'}
            </button>

            {/* Import CSV */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              className="hidden"
              onChange={handleImport}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={importLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-erp-border text-sm text-erp-text hover:bg-gray-50 disabled:opacity-50"
            >
              <Upload size={14} />
              {importLoading
                ? (ar ? 'جارٍ الاستيراد…' : 'Importing…')
                : (ar ? 'استيراد CSV' : 'Import CSV')}
            </button>

            {/* Export CSV */}
            <button
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-erp-border text-sm text-erp-text hover:bg-gray-50"
            >
              <Download size={14} />
              {ar ? 'تصدير CSV' : 'Export CSV'}
            </button>

            {/* Bulk Edit */}
            <button
              onClick={() => setBulkOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-erp-border text-sm text-erp-text hover:bg-gray-50"
            >
              <TrendingUp size={14} />
              {ar ? 'تعديل جماعي' : 'Bulk Edit'}
            </button>

            {canDelete&&selected.length>0&&<button onClick={()=>setDeleteIds(selected)} disabled={saving||Object.keys(editing).length>0} className="inline-flex gap-2 items-center rounded-lg border border-red-200 px-3 py-2 text-red-700 text-sm"><Trash2 size={14}/>{ar?'حذف الأسعار المحددة':'Delete selected prices'} ({selected.length})</button>}
            {/* Save */}
            <button
              onClick={handleSave}
              disabled={saving || Object.keys(editing).length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium disabled:opacity-50"
            >
              <Save size={14} />
              {saving ? t('common.loading', lang) : `${t('common.save', lang)} (${Object.keys(editing).length})`}
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="rounded-xl border border-erp-border overflow-x-auto bg-white">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-erp-border">
              <tr>
                {canDelete&&<th className="p-3"><input type="checkbox" aria-label={ar?'تحديد الكل':'Select all'} checked={groupIds.length>0&&groupIds.every(id=>selected.includes(id))} onChange={e=>setSelected(e.target.checked?groupIds:[])}/></th>}
                <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-erp-muted">
                  {ar ? 'المنتج' : 'Product'}
                </th>
                <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-erp-muted">
                  {ar ? 'المقاس / الرمز' : 'Size / SKU'}
                </th>
                {tiers.map(tier => (
                  <th key={tier.id} className="px-4 py-3 text-end text-xs font-semibold uppercase tracking-wide text-erp-muted">
                    {ar ? tier.name_ar || tier.name : tier.name}
                  </th>
                ))}
                <th className="px-4 py-3 text-end text-xs font-semibold uppercase tracking-wide text-erp-muted">
                  {ar ? 'التكلفة' : 'Cost'}
                </th>
                <th className="px-4 py-3 text-end text-xs font-semibold uppercase tracking-wide text-erp-primary">
                  GP%
                </th>
                <th className="px-4 py-3 text-end text-xs font-semibold uppercase tracking-wide text-erp-muted">
                  {ar ? 'الحد الأدنى' : 'Min Price'}
                </th>
                <th className="px-4 py-3 text-end text-xs font-semibold uppercase tracking-wide text-erp-muted">
                  {ar ? 'آخر تحديث' : 'Updated'}
                </th>
                <th className="px-4 py-3 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {Object.entries(grouped).map(([key, priceRows]) => {
                const v = priceRows[0]?.product_variants;
                const refRow = priceRows[0];
                const currentCost = editing[refRow?.id]?.cost_price ?? refRow?.cost_price;
                const currentMin  = editing[refRow?.id]?.min_price  ?? refRow?.min_price;
                const variantName = isAr
                  ? v?.products?.name_ar || v?.products?.name
                  : v?.products?.name;
                const latestUpdate = priceRows.reduce((latest, r) => {
                  if (!r.updated_at) return latest;
                  return !latest || r.updated_at > latest ? r.updated_at : latest;
                }, null as string | null);

                return (
                  <tr key={key} className="hover:bg-gray-50/50">
                    {canDelete&&<td className="p-3"><input type="checkbox" aria-label={ar?'تحديد الصنف':'Select product'} checked={selected.includes(refRow.variant_id)} onChange={e=>setSelected(p=>e.target.checked?[...p,refRow.variant_id]:p.filter(id=>id!==refRow.variant_id))}/></td>}
                    <td className="px-4 py-3 font-medium text-erp-text">{variantName}</td>
                    <td className="px-4 py-3 text-erp-muted tabular-nums">
                      <div>{v?.size ?? '—'}</div>
                      <div className="text-xs text-erp-muted/70 font-mono">{v?.sku}</div>
                    </td>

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
                            value={editing[pr.id]?.unit_price ?? pr.unit_price}
                            onChange={e => handleField(pr.id, 'unit_price', e.target.value)}
                            className={`w-28 text-end rounded border px-2 py-1 text-sm bg-transparent focus:outline-none focus:ring-1 focus:ring-erp-primary tabular-nums ${
                              belowMin ? 'border-red-400 text-red-600' : 'border-erp-border'
                            }`}
                            title={belowMin ? (ar ? 'أقل من الحد الأدنى!' : 'Below minimum!') : undefined}
                          />
                        </td>
                      );
                    })}

                    <td className="px-4 py-3 text-end">
                      {refRow ? (
                        <input
                          type="number"
                          step="0.01"
                          value={editing[refRow.id]?.cost_price ?? refRow.cost_price ?? ''}
                          onChange={e => handleField(refRow.id, 'cost_price', e.target.value)}
                          className="w-28 text-end rounded border border-erp-border px-2 py-1 text-sm bg-transparent focus:outline-none focus:ring-1 focus:ring-erp-primary tabular-nums"
                          placeholder="0.00"
                        />
                      ) : '—'}
                    </td>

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

                    <td className="px-4 py-3 text-end">
                      {refRow ? (
                        <input
                          type="number"
                          step="0.01"
                          value={editing[refRow.id]?.min_price ?? refRow.min_price ?? ''}
                          onChange={e => handleField(refRow.id, 'min_price', e.target.value)}
                          className="w-28 text-end rounded border border-erp-border px-2 py-1 text-sm bg-transparent focus:outline-none focus:ring-1 focus:ring-erp-primary tabular-nums"
                          placeholder="0.00"
                        />
                      ) : '—'}
                    </td>

                    <td className="px-4 py-3 text-end text-xs text-erp-muted tabular-nums">
                      {fmtDate(latestUpdate)}
                    </td>

                    <td className="px-4 py-3 text-end">
                      <button
                        onClick={() => handleShowHistory(v?.id ?? '', `${variantName} ${v?.size ?? ''}`)}
                        className="p-1 text-erp-muted hover:text-erp-primary rounded"
                        title={ar ? 'سجل التغييرات' : 'Price history'}
                      >
                        <History size={15} />
                      </button>
                      {canDelete&&<button className="p-1 text-red-600" aria-label={ar?'حذف الأسعار':'Delete prices'} disabled={saving||Object.keys(editing).length>0} onClick={()=>setDeleteIds([refRow.variant_id])}><Trash2 size={15}/></button>}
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
            ? '* يُحسب GP% من السعر الافتراضي. الخلية الحمراء = السعر أقل من الحد الأدنى. استخدم "قالب" لتنزيل نموذج الاستيراد.'
            : '* GP% is from the default tier. Red = below minimum. Use "Template" to download the import format.'}
        </p>
      </div>

      {/* ── Bulk Edit Modal ── */}
      {bulkOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-erp-text">
                {ar ? 'تعديل جماعي للأسعار' : 'Bulk Price Adjustment'}
              </h2>
              <button onClick={() => setBulkOpen(false)} className="text-erp-muted hover:text-erp-text">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-erp-muted mb-1">
                  {ar ? 'تعديل' : 'Adjust'}
                </label>
                <select
                  value={bulkTarget}
                  onChange={e => setBulkTarget(e.target.value as 'unit_price' | 'cost_price')}
                  className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                >
                  <option value="unit_price">{ar ? 'أسعار البيع (كل الشرائح)' : 'Selling prices (all tiers)'}</option>
                  <option value="cost_price">{ar ? 'سعر التكلفة' : 'Cost price'}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-erp-muted mb-1">
                  {ar ? 'نسبة التغيير (%)' : 'Change % (use − for decrease)'}
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={bulkPct}
                  onChange={e => setBulkPct(e.target.value)}
                  placeholder={ar ? 'مثال: 5 أو ‑3' : 'e.g. 5 or −3'}
                  className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                />
                {bulkPct && !isNaN(parseFloat(bulkPct)) && (
                  <p className="text-xs text-erp-muted mt-1">
                    {ar
                      ? `سيتم ${parseFloat(bulkPct) >= 0 ? 'زيادة' : 'تخفيض'} ${bulkTarget === 'unit_price' ? 'أسعار البيع' : 'سعر التكلفة'} بنسبة ${Math.abs(parseFloat(bulkPct))}%`
                      : `Will ${parseFloat(bulkPct) >= 0 ? 'increase' : 'decrease'} ${bulkTarget === 'unit_price' ? 'selling prices' : 'cost price'} by ${Math.abs(parseFloat(bulkPct))}%`}
                  </p>
                )}
              </div>
            </div>

            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setBulkOpen(false)}
                className="px-4 py-2 text-sm border border-erp-border rounded-lg hover:bg-gray-50"
              >
                {ar ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                onClick={handleBulkApply}
                disabled={!bulkPct || isNaN(parseFloat(bulkPct))}
                className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg disabled:opacity-50"
              >
                {ar ? 'تطبيق' : 'Apply'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── History Modal ── */}
      {histVariantId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between p-5 border-b border-erp-border">
              <div>
                <h2 className="font-semibold text-erp-text">
                  {ar ? 'سجل تغييرات الأسعار' : 'Price Change History'}
                </h2>
                <p className="text-xs text-erp-muted mt-0.5">{histVariantName}</p>
              </div>
              <button
                onClick={() => { setHistVariantId(null); setHistData([]); }}
                className="text-erp-muted hover:text-erp-text"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {histLoading ? (
                <p className="text-sm text-erp-muted text-center py-8">{t('common.loading', lang)}</p>
              ) : histData.length === 0 ? (
                <p className="text-sm text-erp-muted text-center py-8">
                  {ar ? 'لا توجد تغييرات مسجلة' : 'No price changes recorded yet'}
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-erp-border text-xs font-semibold text-erp-muted uppercase">
                      <th className="pb-2 text-start">{ar ? 'التاريخ' : 'Date'}</th>
                      <th className="pb-2 text-end">{ar ? 'السعر القديم' : 'Old Price'}</th>
                      <th className="pb-2 text-end">{ar ? 'السعر الجديد' : 'New Price'}</th>
                      <th className="pb-2 text-end">{ar ? 'التكلفة القديمة' : 'Old Cost'}</th>
                      <th className="pb-2 text-end">{ar ? 'التكلفة الجديدة' : 'New Cost'}</th>
                      <th className="pb-2 text-end">{ar ? 'المصدر' : 'Source'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {histData.map(h => (
                      <tr key={h.id} className="hover:bg-gray-50/50">
                        <td className="py-2 text-start tabular-nums text-erp-muted">
                          {new Date(h.changed_at).toLocaleString('en-GB', {
                            day: '2-digit', month: 'short', year: '2-digit',
                            hour: '2-digit', minute: '2-digit',
                          })}
                        </td>
                        <td className="py-2 text-end tabular-nums text-erp-muted">
                          {h.old_unit_price != null ? fmtQAR(h.old_unit_price) : '—'}
                        </td>
                        <td className="py-2 text-end tabular-nums font-medium text-erp-text">
                          {h.new_unit_price != null ? fmtQAR(h.new_unit_price) : '—'}
                        </td>
                        <td className="py-2 text-end tabular-nums text-erp-muted">
                          {h.old_cost_price != null ? fmtQAR(h.old_cost_price) : '—'}
                        </td>
                        <td className="py-2 text-end tabular-nums font-medium text-erp-text">
                          {h.new_cost_price != null ? fmtQAR(h.new_cost_price) : '—'}
                        </td>
                        <td className="py-2 text-end">
                          <span className="text-xs bg-gray-100 text-erp-muted px-2 py-0.5 rounded-full">
                            {h.change_source ?? 'manual'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog open={deleteIds.length>0} onClose={()=>setDeleteIds([])} onConfirm={removePrices} loading={saving} title={ar?"حذف الأسعار":"Delete prices"} message={ar?"سيتم حذف الأسعار غير المعتمدة التي لا تحتوي على سجل تغييرات فقط، وليس المنتج نفسه.":"Only unapproved prices without change history can be deleted, not the product."}/>
    </Shell>
  );
}
