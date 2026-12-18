import { useEffect, useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { FormField } from '../../components/ui/FormField';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchInventory } from '../../api/inventory';
import type { Inventory } from '../../api/types';
import { fmtUSD, fmtQAR } from '../../lib/format';

export function DilutionCalc() {
  const { lang, isAr } = useLang();
  const [inventory, setInventory] = useState<Inventory[]>([]);
  const [loading, setLoading] = useState(true);
  const [variantId, setVariantId] = useState('');
  const [dilutionRatio, setDilutionRatio] = useState('10');
  const [usdRate, setUsdRate] = useState('3.64');

  useEffect(() => {
    fetchInventory().then(inv => { setInventory(inv); setLoading(false); });
  }, []);

  const selected = inventory.find(i => i.variant_id === variantId);
  const ratio = parseFloat(dilutionRatio) || 1;
  const rate = parseFloat(usdRate) || 3.64;
  const sizeStr: string = (selected?.product_variants as any)?.size ?? '0';
  const sizeMl = parseFloat(sizeStr) || 0;
  const costUsd = selected?.average_cost_usd ?? 0;
  const dilutedLitersMade = (sizeMl / 1000) * ratio;
  const costPerDilutedLiterUsd = dilutedLitersMade > 0 ? costUsd / dilutedLitersMade : 0;
  const costPerDilutedLiterQar = costPerDilutedLiterUsd * rate;

  return (
    <Shell title={t('products.dilutionCalc', lang)}>
      <div className="max-w-lg mx-auto space-y-6">
        <div className="rounded-xl border border-erp-border dark:border-gray-700 p-6 bg-white dark:bg-gray-900 space-y-4">
          <div className="flex items-center gap-2 mb-2">
            <FlaskConical size={20} className="text-blue-600" />
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">{t('products.dilutionCalc', lang)}</h2>
          </div>

          {loading ? (
            <p className="text-sm text-gray-400">{t('common.loading', lang)}</p>
          ) : (
            <FormField as="select" label={t('common.variant', lang)}
              value={variantId} onChange={e => setVariantId(e.target.value)}>
              <option value="">— {lang === 'ar' ? 'اختر' : 'Select'} —</option>
              {inventory.map(i => {
                const v = i.product_variants as any;
                const name = isAr ? v?.products?.name_ar || v?.products?.name : v?.products?.name;
                return <option key={i.variant_id} value={i.variant_id}>{name} — {v?.size}</option>;
              })}
            </FormField>
          )}

          <FormField label={t('products.dilutionRatio', lang)} type="number" min="1" step="1"
            hint={lang === 'ar' ? 'مثال: 10 يعني 1 جزء منتج + 9 أجزاء ماء' : 'e.g. 10 = 1 part product + 9 parts water'}
            value={dilutionRatio} onChange={e => setDilutionRatio(e.target.value)} />

          <FormField label={lang === 'ar' ? 'سعر الدولار (ريال)' : 'USD → QAR Rate'} type="number" min="1" step="0.01"
            value={usdRate} onChange={e => setUsdRate(e.target.value)} />
        </div>

        {selected && (
          <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 p-6 space-y-3">
            <h3 className="text-sm font-semibold text-blue-800 dark:text-blue-300">
              {lang === 'ar' ? 'النتائج' : 'Results'}
            </h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-gray-500">{lang === 'ar' ? 'حجم العبوة' : 'Container size'}</p>
                <p className="text-gray-900 dark:text-white font-medium">{sizeMl} mL</p>
              </div>
              <div>
                <p className="text-gray-500">{lang === 'ar' ? 'تكلفة العبوة (USD)' : 'Container cost (USD)'}</p>
                <p className="text-gray-900 dark:text-white font-medium">{fmtUSD(costUsd)}</p>
              </div>
              <div>
                <p className="text-gray-500">{lang === 'ar' ? 'لترات مخففة من عبوة' : 'Diluted liters per container'}</p>
                <p className="text-gray-900 dark:text-white font-medium">{dilutedLitersMade.toFixed(2)} L</p>
              </div>
              <div>
                <p className="text-gray-500">{lang === 'ar' ? 'نسبة التخفيف' : 'Dilution ratio'}</p>
                <p className="text-gray-900 dark:text-white font-medium">1:{ratio}</p>
              </div>
              <div className="col-span-2 pt-2 border-t border-blue-200 dark:border-blue-800">
                <p className="text-gray-500 text-xs mb-1">{t('products.costPerLiter', lang)}</p>
                <p className="text-xl font-bold text-blue-700 dark:text-blue-300">{fmtUSD(costPerDilutedLiterUsd)}</p>
                <p className="text-lg font-semibold text-blue-600 dark:text-blue-400">{fmtQAR(costPerDilutedLiterQar)}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </Shell>
  );
}
