import { supabase } from '../lib/supabase';

export interface AssetCategory {
  id: string;
  name: string;
  name_ar: string;
  depreciation_method: 'straight_line' | 'declining_balance';
  useful_life_years: number;
  salvage_rate: number;
  is_active: boolean;
}

export interface Asset {
  id: string;
  asset_number: string;
  name: string;
  name_ar: string | null;
  category_id: string;
  category?: AssetCategory;
  purchase_date: string;
  placed_in_service_date: string;
  cost: number;
  salvage_value: number;
  useful_life_months: number;
  depreciation_method: 'straight_line' | 'declining_balance';
  accumulated_depreciation: number;
  book_value: number;
  status: 'active' | 'disposed' | 'fully_depreciated' | 'under_maintenance';
  location: string | null;
  serial_number: string | null;
  purchase_invoice_ref: string | null;
  notes: string | null;
  created_at: string;
}

export interface AssetDepreciationEntry {
  id: string;
  asset_id: string;
  asset?: { asset_number: string; name: string; name_ar: string | null };
  period: string;
  depreciation_amt: number;
  cumulative_amt: number;
  book_value_after: number;
  created_at: string;
}

export interface AssetDisposal {
  id: string;
  asset_id: string;
  asset?: { asset_number: string; name: string; name_ar: string | null };
  disposal_date: string;
  disposal_method: string;
  proceeds: number;
  book_value_at_disposal: number;
  gain_loss: number;
  notes: string | null;
  created_at: string;
}

export interface DepreciationRunResult {
  period: string;
  posted: number;
  skipped: number;
}

export async function fetchAssetCategories(): Promise<AssetCategory[]> {
  const { data, error } = await supabase
    .from('asset_categories')
    .select('*')
    .eq('is_active', true)
    .order('name');
  if (error) throw error;
  return data ?? [];
}

export async function fetchAsset(id: string): Promise<Asset> {
  const { data, error } = await supabase
    .from('assets')
    .select('*, category:asset_categories(id,name,name_ar,depreciation_method,useful_life_years,salvage_rate,is_active)')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as Asset;
}


export async function fetchAssets(): Promise<Asset[]> {
  const { data, error } = await supabase
    .from('assets')
    .select('*, category:asset_categories(id,name,name_ar,depreciation_method,useful_life_years,salvage_rate,is_active)')
    .order('asset_number');
  if (error) throw error;
  return (data ?? []) as Asset[];
}

export async function createAsset(payload: {
  name: string;
  name_ar?: string;
  category_id: string;
  purchase_date: string;
  placed_in_service_date: string;
  cost: number;
  salvage_value: number;
  useful_life_months: number;
  depreciation_method: string;
  location?: string;
  serial_number?: string;
  purchase_invoice_ref?: string;
  notes?: string;
}): Promise<Asset> {
  const asset_number = await supabase.rpc('next_asset_number').then(r => r.data as string);
  const { data, error } = await supabase
    .from('assets')
    .insert({ ...payload, asset_number })
    .select('*, category:asset_categories(id,name,name_ar,depreciation_method,useful_life_years,salvage_rate,is_active)')
    .single();
  if (error) throw error;
  return data as Asset;
}

export async function updateAsset(id: string, payload: Partial<Asset>): Promise<void> {
  const { error } = await supabase
    .from('assets')
    .update(payload)
    .eq('id', id);
  if (error) throw error;
}

export async function fetchDepreciationEntries(assetId?: string): Promise<AssetDepreciationEntry[]> {
  let q = supabase
    .from('asset_depreciation_entries')
    .select('*, asset:assets(asset_number,name,name_ar)')
    .order('period', { ascending: false })
    .order('created_at', { ascending: false });
  if (assetId) q = q.eq('asset_id', assetId);
  const { data, error } = await q.limit(500);
  if (error) throw error;
  return (data ?? []) as AssetDepreciationEntry[];
}

export async function runDepreciationPeriod(period: string): Promise<DepreciationRunResult> {
  const { data, error } = await supabase.rpc('run_depreciation_period', { p_period: period });
  if (error) throw error;
  return data as DepreciationRunResult;
}

export async function fetchAssetDisposals(): Promise<AssetDisposal[]> {
  const { data, error } = await supabase
    .from('asset_disposals')
    .select('*, asset:assets(asset_number,name,name_ar)')
    .order('disposal_date', { ascending: false });
  if (error) throw error;
  return (data ?? []) as AssetDisposal[];
}

export async function disposeAsset(payload: {
  asset_id: string;
  disposal_date: string;
  proceeds?: number;
  method?: string;
  notes?: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc('dispose_asset', {
    p_asset_id:      payload.asset_id,
    p_disposal_date: payload.disposal_date,
    p_proceeds:      payload.proceeds ?? 0,
    p_method:        payload.method ?? 'sale',
    p_notes:         payload.notes ?? null,
  });
  if (error) throw error;
  return data as string;
}
