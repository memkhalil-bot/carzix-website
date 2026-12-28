import { supabase } from '../lib/supabase';

/** Maps to the production company_settings schema (legal_name_en/ar columns). */
export interface CompanySettings {
  legal_name_en: string;
  legal_name_ar: string;
  commercial_registration: string;
  vat_number: string | null;      // added via erp migration; null until applied
  phone: string;
  email: string;
  website: string;
  usd_to_qar_rate: number;
  default_vat_rate: number;       // 0.00 = no VAT; e.g. 0.05 = 5%
  default_payment_terms: number;  // days
  next_invoice_number: number;
  next_quotation_number: number;
  invoice_prefix: string;
  quotation_prefix: string;
}

let _cached: CompanySettings | null = null;

export async function fetchCompanySettings(): Promise<CompanySettings> {
  if (_cached) return _cached;
  const { data, error } = await supabase
    .from('company_settings')
    .select('*')
    .single();
  if (error) throw error;
  _cached = data as CompanySettings;
  return _cached;
}

export function getCompanyDisplayName(
  settings: CompanySettings | null,
  lang: 'en' | 'ar',
): string {
  if (!settings) return 'CARZIX';
  return lang === 'ar'
    ? settings.legal_name_ar || settings.legal_name_en || 'CARZIX'
    : settings.legal_name_en || 'CARZIX';
}

/** Read current USD rate at document creation; never reuse a stale settings cache. */
export async function fetchCurrentUsdRate(): Promise<number> {
  const { data, error } = await supabase.from('company_settings').select('usd_to_qar_rate').single();
  if (error) throw error;
  const rate = Number(data?.usd_to_qar_rate);
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('USD_RATE_NOT_CONFIGURED');
  return rate;
}

export async function newDocumentRate(currency: string, otherRate?: number): Promise<number> {
  if (currency === 'QAR') return 1;
  if (currency === 'USD') return fetchCurrentUsdRate();
  if (!otherRate || !Number.isFinite(otherRate) || otherRate <= 0) throw new Error('INVALID_EXCHANGE_RATE');
  return otherRate;
}
