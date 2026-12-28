import { supabase } from '../lib/supabase';
import type { LandedCost } from './types';

export async function fetchLandedCosts(): Promise<LandedCost[]> {
  const { data, error } = await supabase
    .from('landed_costs')
    .select('*, goods_receipts(id,grn_number)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as any;
}

export async function fetchLandedCost(id: string): Promise<LandedCost> {
  const { data, error } = await supabase
    .from('landed_costs')
    .select('*, goods_receipts(id,grn_number,receipt_date)')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as any;
}

export async function fetchLandedCostLines(lcId: string) {
  const { data, error } = await supabase
    .from('landed_cost_lines')
    .select('*, product_variants(size,sku,products(name,name_ar))')
    .eq('lc_id', lcId);
  if (error) throw error;
  return data ?? [];
}

export async function createLandedCost(fields: {
  grn_id: string; description: string;
  freight_amount_usd?: number; customs_amount_usd?: number;
  insurance_amount_usd?: number; other_amount_usd?: number;
  allocation_method?: string; notes?: string;
}): Promise<LandedCost> {
  const { data: num } = await supabase.rpc('next_document_number', { p_type: 'LC' });
  const { data, error } = await supabase
    .from('landed_costs')
    .insert({
      lc_number: num, grn_id: fields.grn_id,
      description: fields.description,
      freight_amount_usd: fields.freight_amount_usd ?? 0,
      customs_amount_usd: fields.customs_amount_usd ?? 0,
      insurance_amount_usd: fields.insurance_amount_usd ?? 0,
      other_amount_usd: fields.other_amount_usd ?? 0,
      allocation_method: fields.allocation_method ?? 'by_value',
      status: 'draft',
      notes: fields.notes ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function applyLandedCosts(lcId: string): Promise<void> {
  const { error } = await supabase.rpc('apply_landed_costs', { p_lc_id: lcId });
  if (error) throw error;
}
