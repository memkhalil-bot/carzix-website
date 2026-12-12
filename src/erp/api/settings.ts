import { supabase } from '../lib/supabase';

export interface CompanySettings {
  company_name: string;
  company_name_ar: string;
  cr_number: string;
  vat_number: string;
  phone: string;
  email: string;
  website: string;
  usd_to_qar_rate: number;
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
    ? settings.company_name_ar || settings.company_name || 'CARZIX'
    : settings.company_name || 'CARZIX';
}
