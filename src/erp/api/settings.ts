import { supabase } from '../lib/supabase';

/** Document-safe settings returned by the ERP RPC. */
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
  company_name: string;
  company_name_ar: string;
  cr_number: string;
  logo_url?: string | null;
  letterhead_url?: string | null;
}

export async function fetchCompanySettings(): Promise<CompanySettings> {
  const { data, error } = await supabase.rpc('erp_document_settings');
  if (error) throw error;
  if (!data) throw new Error('COMPANY_SETTINGS_NOT_CONFIGURED');
  return data as CompanySettings;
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
  const { data, error } = await supabase.rpc('erp_document_settings');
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
