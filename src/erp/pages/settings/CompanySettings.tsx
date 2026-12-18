import { useEffect, useState, FormEvent } from 'react';
import { Shell } from '../../components/layout/Shell';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { Check } from 'lucide-react';

/** Column names match the production company_settings schema. */
interface Settings {
  id: string;
  company_name: string;
  company_name_ar: string;
  cr_number: string;
  vat_number: string | null;
  phone: string;
  email: string;
  website: string;
  usd_to_qar_rate: number;
  default_vat_rate: number;
  default_payment_terms: number;
  next_invoice_number: number;
  next_quotation_number: number;
  invoice_prefix: string;
  quotation_prefix: string;
}

export function CompanySettings() {
  const { lang } = useLang();
  const [form, setForm] = useState<Partial<Settings>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.from('company_settings').select('id,company_name,company_name_ar,cr_number,vat_number,phone,email,website,usd_to_qar_rate,default_vat_rate,default_payment_terms,next_invoice_number,next_quotation_number,invoice_prefix,quotation_prefix').single().then(({ data, error }) => {
      if (error) setError(error.message);
      if (data) setForm(data as Settings);
      setLoading(false);
    });
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    const { id, next_invoice_number: _invoice, next_quotation_number: _quote, ...payload } = form;
    if (!id) { setError('Company settings not loaded'); setSaving(false); return; }
    const { error: err } = await supabase.from('company_settings').update(payload).eq('id', id).select('id').single();
    setSaving(false);
    if (err) setError(err.message);
    else { setSaved(true); setTimeout(() => setSaved(false), 3000); }
  };

  const field = (key: keyof Settings, label: string, type: string = 'text') => (
    <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{label}</label>
      <input
        type={type}
        step={type === 'number' ? 'any' : undefined}
        readOnly={key === 'next_invoice_number' || key === 'next_quotation_number'}
        value={String(form[key] ?? '')}
        onChange={e => setForm(f => ({ ...f, [key]: type === 'number' ? Number(e.target.value) : e.target.value }))}
        className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2.5 text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary"
      />
    </div>
  );

  return (
    <Shell title={t('settings.company', lang)}>
      {loading ? (
        <div className="text-sm text-gray-400 p-4">{t('common.loading', lang)}</div>
      ) : (
        <form onSubmit={handleSubmit} className="max-w-2xl space-y-6">
          {error && (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <section className="bg-white dark:bg-gray-900 rounded-xl border border-erp-border dark:border-gray-700 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
              {lang === 'ar' ? 'بيانات الشركة' : 'Company Identity'}
            </h3>
            {field('company_name',           t('settings.companyName', lang))}
            {field('company_name_ar',           t('settings.companyNameAr', lang))}
            {field('cr_number', t('settings.crNumber', lang))}
            {field('vat_number',              t('settings.vatNumber', lang))}
          </section>

          <section className="bg-white dark:bg-gray-900 rounded-xl border border-erp-border dark:border-gray-700 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
              {lang === 'ar' ? 'معلومات الاتصال' : 'Contact'}
            </h3>
            {field('phone',   t('settings.phone', lang))}
            {field('email',   t('settings.email', lang), 'email')}
            {field('website', t('settings.website', lang))}
          </section>

          <section className="bg-white dark:bg-gray-900 rounded-xl border border-erp-border dark:border-gray-700 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
              {lang === 'ar' ? 'الإعدادات المالية' : 'Financial'}
            </h3>
            <div className="grid grid-cols-2 gap-4">
              {field('usd_to_qar_rate', t('settings.usdRate', lang), 'number')}
              {field('default_payment_terms', lang === 'ar' ? 'شروط الدفع الافتراضية (أيام)' : 'Default Payment Terms (days)', 'number')}
            </div>
            <div className="grid grid-cols-2 gap-4">
              {field('default_vat_rate', lang === 'ar' ? 'نسبة ضريبة القيمة المضافة الافتراضية (0.05 = 5%)' : 'Default VAT Rate (0.05 = 5%)', 'number')}
            </div>
            {field('invoice_prefix', lang === 'ar' ? 'بادئة الفاتورة' : 'Invoice Prefix')}
            {field('quotation_prefix', lang === 'ar' ? 'بادئة عرض السعر' : 'Quotation Prefix')}
            <div className="grid grid-cols-2 gap-4">
              {field('next_invoice_number', lang === 'ar' ? 'رقم الفاتورة التالي' : 'Next Invoice #', 'number')}
              {field('next_quotation_number', lang === 'ar' ? 'رقم العرض التالي' : 'Next Quotation #', 'number')}
            </div>
          </section>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="bg-erp-primary hover:bg-erp-primary-hover disabled:opacity-60 text-white font-medium py-2.5 px-6 rounded-lg text-sm transition-colors"
            >
              {saving ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  {t('common.loading', lang)}
                </span>
              ) : t('common.save', lang)}
            </button>
            {saved && (
              <div className="flex items-center gap-1.5 text-sm text-green-600 dark:text-green-400">
                <Check size={16} />
                {t('settings.savedOk', lang)}
              </div>
            )}
          </div>
        </form>
      )}
    </Shell>
  );
}
