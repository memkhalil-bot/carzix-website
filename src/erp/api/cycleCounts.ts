import { supabase } from '../lib/supabase';
import type { CycleCount, CycleCountItem } from './types';

export async function fetchCycleCounts(): Promise<CycleCount[]> {
  const { data, error } = await supabase
    .from('cycle_counts')
    .select('*, warehouse:warehouses(id,name)')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as unknown as CycleCount[];
}

export async function fetchCycleCountItems(countId: string): Promise<CycleCountItem[]> {
  const { data, error } = await supabase
    .from('cycle_count_items')
    .select(`
      *,
      product_variants(id,sku,size,products(name,name_ar))
    `)
    .eq('count_id', countId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as unknown as CycleCountItem[];
}

export async function createCycleCount(params: {
  warehouseId: string;
  notes?: string;
}): Promise<CycleCount> {
  const { data: numData, error: numError } = await supabase
    .rpc('next_document_number', { p_type: 'CC' });
  if (numError) throw numError;
  const countNumber = numData as string;

  const { data, error } = await supabase
    .from('cycle_counts')
    .insert({
      count_number: countNumber,
      warehouse_id: params.warehouseId,
      notes: params.notes ?? null,
      status: 'draft',
    })
    .select('*, warehouse:warehouses(id,name)')
    .single();
  if (error) throw error;
  return data as unknown as CycleCount;
}

export async function loadCountItems(countId: string, warehouseId: string): Promise<void> {
  // Fetch current inventory for this warehouse and populate cycle_count_items
  const { data: inv, error: invError } = await supabase
    .from('inventory')
    .select('variant_id, quantity_on_hand')
    .eq('warehouse_id', warehouseId)
    .gt('quantity_on_hand', 0);
  if (invError) throw invError;

  if (!inv || inv.length === 0) return;

  const items = inv.map((row: { variant_id: string; quantity_on_hand: number }) => ({
    count_id: countId,
    variant_id: row.variant_id,
    system_qty: Math.max(0, Math.round(row.quantity_on_hand)),
    counted_qty: null,
  }));

  const { error } = await supabase.from('cycle_count_items').insert(items);
  if (error) throw error;
}

export async function updateCountStatus(countId: string, status: CycleCount['status']): Promise<void> {
  const update: Record<string, unknown> = { status };
  if (status === 'completed') {
    update.completed_at = new Date().toISOString();
  }
  const { error } = await supabase
    .from('cycle_counts')
    .update(update)
    .eq('id', countId);
  if (error) throw error;
}

export async function upsertCountedQty(itemId: string, countedQty: number | null): Promise<void> {
  const { error } = await supabase
    .from('cycle_count_items')
    .update({ counted_qty: countedQty })
    .eq('id', itemId);
  if (error) throw error;
}
