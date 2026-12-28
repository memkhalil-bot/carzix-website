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
  const { data: num, error: numErr } = await supabase.rpc('next_document_number', { p_type: 'LC' });
  if (numErr) throw numErr;
  const freight = fields.freight_amount_usd ?? 0;
  const customs = fields.customs_amount_usd ?? 0;
  const insurance = fields.insurance_amount_usd ?? 0;
  const other = fields.other_amount_usd ?? 0;
  const { data, error } = await supabase
    .from('landed_costs')
    .insert({
      lc_number: num, grn_id: fields.grn_id,
      description: fields.description,
      freight_amount_usd: freight,
      customs_amount_usd: customs,
      insurance_amount_usd: insurance,
      other_amount_usd: other,
      total_amount_usd: freight + customs + insurance + other,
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
