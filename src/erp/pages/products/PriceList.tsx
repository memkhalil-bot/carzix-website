import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchAllPrices, fetchPriceTiers, upsertPrice } from '../../api/products';


export function PriceList() {
  const { lang, isAr } = useLang();
  const [rows, setRows] = useState<any[]>([]);
  const [tiers, setTiers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    Promise.all([fetchAllPrices(), fetchPriceTiers()])
      .then(([p, t]) => { setRows(p); setTiers(t); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  }, []);

  const handleEdit = (id: string, val: string) => {
    const n = parseFloat(val);
    if (Number.isFinite(n) && n >= 0) setEditing(prev => ({ ...prev, [id]: n }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await Promise.all(
        Object.entries(editing).map(([id, unit_price]) => upsertPrice({ id, unit_price }))
      );
      setRows(prev => prev.map(r => editing[r.id] != null ? { ...r, unit_price: editing[r.id] } : r));
      setEditing({});
      setMsg(lang === 'ar' ? 'تم حفظ الأسعار' : 'Prices saved');
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Shell title={t('products.priceList', lang)}><div className="text-sm text-gray-400 p-8">{t('common.loading', lang)}</div></Shell>;

  const grouped = rows.reduce((acc: Record<string, typeof rows>, r) => {
    const v = r.product_variants;
    const pName = isAr ? v?.products?.name_ar || v?.products?.name : v?.products?.name;
    const key = `${pName}_${v?.id}`;
    if (!acc[key]) acc[key] = [];
    acc[key].push(r);
    return acc;
  }, {});

  return (
    <Shell title={t('products.priceList', lang)}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-blue-700 bg-blue-50 dark:bg-blue-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex justify-end">
          <button onClick={handleSave} disabled={saving || Object.keys(editing).length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium disabled:opacity-50">
            <Save size={15} /> {saving ? t('common.loading', lang) : t('common.save', lang)}
          </button>
        </div>
        {!rows.length && !msg && <p className="text-sm text-gray-600">{isAr ? 'لا توجد أسعار مسجلة بعد' : 'No prices recorded yet'}</p>}
        <div className="rounded-xl border border-erp-border dark:border-gray-700 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800/60">
              <tr>
                <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t('products.nameEn', lang)}</th>
                <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t('products.sizeMl', lang)}</th>
                {tiers.map(tier => (
                  <th key={tier.id} className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-gray-500">
                    {tier.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700/50">
              {Object.entries(grouped).map(([key, priceRows]) => {
                const v = priceRows[0]?.product_variants;
                return (
                  <tr key={key} className="bg-white dark:bg-gray-900">
                    <td className="px-4 py-3 text-gray-800 dark:text-gray-200">
                      {isAr ? v?.products?.name_ar || v?.products?.name : v?.products?.name}
                    </td>
                    <td className="px-4 py-3 text-gray-500">{v?.size}</td>
                    {tiers.map(tier => {
                      const pr = priceRows.find((r: any) => r.price_tier_id === tier.id);
                      if (!pr) return <td key={tier.id} className="px-4 py-3 text-right text-gray-300">—</td>;
                      return (
                        <td key={tier.id} className="px-4 py-3 text-right">
                          <input
                            type="number"
                            step="0.001" min="0"
                            defaultValue={pr.unit_price}
                            onChange={e => handleEdit(pr.id, e.target.value)}
                            className="w-28 text-right rounded border border-erp-border dark:border-gray-700 px-2 py-1 text-sm bg-transparent focus:outline-none focus:ring-1 focus:ring-erp-primary"
                          />
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Shell>
  );
}
