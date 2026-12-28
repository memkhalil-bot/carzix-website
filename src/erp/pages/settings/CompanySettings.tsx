import { useEffect, useState, useRef, FormEvent } from 'react';
import { Shell } from '../../components/layout/Shell';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { Check, Upload, X } from 'lucide-react';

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
  logo_url: string | null;
  letterhead_url: string | null;
  stamp_url: string | null;
  signature_url: string | null;
}

type AssetKey = 'logo_url' | 'letterhead_url' | 'stamp_url' | 'signature_url';

export function CompanySettings() {
  const { lang, isAr } = useLang();
  const [form, setForm] = useState<Partial<Settings>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState<AssetKey | null>(null);
  const logoRef = useRef<HTMLInputElement | null>(null);
  const lhRef = useRef<HTMLInputElement | null>(null);
  const stRef = useRef<HTMLInputElement | null>(null);
  const sgRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    supabase.from('company_settings').select('id,company_name,company_name_ar,cr_number,vat_number,phone,email,website,usd_to_qar_rate,default_vat_rate,default_payment_terms,next_invoice_number,next_quotation_number,invoice_prefix,quotation_prefix,logo_url,letterhead_url,stamp_url,signature_url').single().then(({ data, error }) => {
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

  const uploadAsset = async (key: AssetKey, file: File) => {
    setUploading(key);
    setError('');
    try {
      if (!form.id) throw new Error('Company settings not loaded');
      const types: Record<string,string> = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'};
      if (!types[file.type] || file.size > 5*1024*1024) throw new Error(isAr ? 'صورة بحد أقصى 5 ميجابايت' : 'Image required, maximum 5 MB');
      const filename = key.replace('_url', '') + '-' + crypto.randomUUID() + '.' + types[file.type];
      const { error: upErr } = await supabase.storage
        .from('company-assets')
        .upload(filename, file, { upsert: true, contentType: file.type });
      if (upErr) throw upErr;
      const { data } = supabase.storage.from('company-assets').getPublicUrl(filename);
      const url = data.publicUrl + '?v=' + Date.now();
      const {error} = await supabase.from('company_settings').update({ [key]: url }).eq('id', form.id).select('id').single();
      if (error) { await supabase.storage.from('company-assets').remove([filename]); throw error; }
      setForm(f => ({ ...f, [key]: url }));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setUploading(null);
    }
  };

  const removeAsset = async (key: AssetKey) => {
    if (!form.id) return;
    const {error} = await supabase.from('company_settings').update({ [key]: null }).eq('id', form.id).select('id').single();
    if (error) { setError(error.message); return; }
    setForm(f => ({ ...f, [key]: null }));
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

  const AssetUpload = ({ assetKey, label, inputRef }: { assetKey: AssetKey; label: string; inputRef: React.RefObject<HTMLInputElement | null> }) => {
    const url = form[assetKey];
    const busy = uploading === assetKey;
    return (
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">{label}</label>
        {url ? (
          <div className="relative inline-block">
            <img src={url} alt={label} className="h-20 max-w-xs object-contain rounded-lg border border-erp-border bg-gray-50" />
            <button type="button" onClick={() => void removeAsset(assetKey)}
              className="absolute -top-2 -end-2 bg-red-600 hover:bg-red-700 text-white rounded-full p-0.5">
              <X size={12} />
            </button>
          </div>
        ) : (
          <button type="button" disabled={busy} onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-dashed border-erp-border hover:border-erp-primary text-erp-muted hover:text-erp-primary text-sm transition-colors disabled:opacity-50">
            {busy ? <span className="w-4 h-4 border-2 border-erp-primary border-t-transparent rounded-full animate-spin" /> : <Upload size={15} />}
            {busy ? (isAr ? 'جارٍ الرفع…' : 'Uploading…') : (isAr ? 'رفع صورة' : 'Upload image')}
          </button>
        )}
        <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden"
          onChange={e => { const f = e.target.files?.[0]; if (f) void uploadAsset(assetKey, f); e.target.value = ''; }} />
        {url && (
          <button type="button" disabled={busy} onClick={() => inputRef.current?.click()}
            className="ms-3 text-xs text-erp-primary hover:underline disabled:opacity-50">
            {isAr ? 'تغيير' : 'Change'}
          </button>
        )}
      </div>
    );
  };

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
              {isAr ? 'بيانات الشركة' : 'Company Identity'}
            </h3>
            {field('company_name',    t('settings.companyName', lang))}
            {field('company_name_ar', t('settings.companyNameAr', lang))}
            {field('cr_number',       t('settings.crNumber', lang))}
            {field('vat_number',      t('settings.vatNumber', lang))}
          </section>

          <section className="bg-white dark:bg-gray-900 rounded-xl border border-erp-border dark:border-gray-700 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
              {isAr ? 'معلومات الاتصال' : 'Contact'}
            </h3>
            {field('phone',   t('settings.phone', lang))}
            {field('email',   t('settings.email', lang), 'email')}
            {field('website', t('settings.website', lang))}
          </section>

          <section className="bg-white dark:bg-gray-900 rounded-xl border border-erp-border dark:border-gray-700 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
              {isAr ? 'الورقية الرسمية للمستندات' : 'Official Document Templates'}
            </h3>
            <p className="text-xs text-erp-muted">
              {isAr
                ? 'تُستخدم هذه الصور تلقائيًا عند طباعة عروض الأسعار والفواتير. الختم والتوقيع اختياريان.'
                : 'These images appear automatically when printing quotations and invoices. Stamp and signature are optional.'}
            </p>
            <AssetUpload assetKey="logo_url" label={isAr ? 'شعار الشركة' : 'Company logo'} inputRef={logoRef} />
            <AssetUpload assetKey="letterhead_url" label={isAr ? 'ورق الشركة (الهيدر)' : 'Company Letterhead (Header Image)'} inputRef={lhRef} />
            <AssetUpload assetKey="stamp_url"      label={isAr ? 'الختم الرسمي' : 'Company Stamp / Seal'} inputRef={stRef} />
            <AssetUpload assetKey="signature_url"  label={isAr ? 'التوقيع المعتمد' : 'Authorized Signature'} inputRef={sgRef} />
            <p className="text-xs text-erp-muted">
              {isAr ? 'ملاحظة: بعد رفع التوقيع ستظهر المستندات كاملة. حجم الصورة أقصاه 5MB.' : 'Tip: once you upload your signature, documents will be complete. Max 5MB per image.'}
            </p>
          </section>

          <section className="bg-white dark:bg-gray-900 rounded-xl border border-erp-border dark:border-gray-700 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
              {isAr ? 'الإعدادات المالية' : 'Financial'}
            </h3>
            <div className="grid grid-cols-2 gap-4">
              {field('usd_to_qar_rate',       t('settings.usdRate', lang), 'number')}
              {field('default_payment_terms',  isAr ? 'شروط الدفع الافتراضية (أيام)' : 'Default Payment Terms (days)', 'number')}
            </div>
            <div className="grid grid-cols-2 gap-4">
              {field('default_vat_rate', isAr ? 'نسبة ضريبة القيمة المضافة (0.05 = 5%)' : 'Default VAT Rate (0.05 = 5%)', 'number')}
            </div>
            {field('invoice_prefix',   isAr ? 'بادئة الفاتورة' : 'Invoice Prefix')}
            {field('quotation_prefix', isAr ? 'بادئة عرض السعر' : 'Quotation Prefix')}
            <div className="grid grid-cols-2 gap-4">
              {field('next_invoice_number',   isAr ? 'رقم الفاتورة التالي' : 'Next Invoice #', 'number')}
              {field('next_quotation_number', isAr ? 'رقم العرض التالي' : 'Next Quotation #', 'number')}
            </div>
          </section>

          <div className="flex items-center gap-3">
            <button type="submit" disabled={saving}
              className="bg-erp-primary hover:bg-erp-primary-hover disabled:opacity-60 text-white font-medium py-2.5 px-6 rounded-lg text-sm transition-colors">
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
