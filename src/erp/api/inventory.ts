import { supabase } from '../lib/supabase';
import type { Inventory, InventoryTxnType } from './types';

export async function fetchInventory(): Promise<Inventory[]> {
  const { data, error } = await supabase
    .from('inventory')
    .select('*, product_variants(id,size_ml,sku_suffix,product_id,products(name,name_ar,sku)), warehouses(id,name,code)')
    .order('product_variants(products(name))');
  if (error) throw error;
  return (data ?? []) as any;
}

export async function fetchStockMovements(variantId?: string) {
  let q = supabase
    .from('inventory_transactions')
    .select('*, product_variants(id,size_ml,sku_suffix,products(name,sku)), warehouses(name)')
    .order('created_at', { ascending: false })
    .limit(200);
  if (variantId) q = q.eq('variant_id', variantId);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export async function adjustInventory(params: {
  variantId: string;
  warehouseId: string;
  quantity: number;
  unitCostUsd: number | null;
  txnType: InventoryTxnType;
  referenceType?: string;
  referenceId?: string;
  notes?: string;
}): Promise<void> {
  const { error } = await supabase.rpc('adjust_inventory', {
    p_variant_id: params.variantId,
    p_warehouse_id: params.warehouseId,
    p_quantity: params.quantity,
    p_unit_cost_usd: params.unitCostUsd,
    p_txn_type: params.txnType,
    p_reference_type: params.referenceType ?? null,
    p_reference_id: params.referenceId ?? null,
    p_note: params.notes ?? null,
  });
  if (error) throw error;
}

export async function reserveStock(params: {
  orderItemId: string; warehouseId: string; quantity: number;
}): Promise<void> {
  const { error } = await supabase.rpc('reserve_stock', {
    p_order_item_id: params.orderItemId,
    p_warehouse_id: params.warehouseId,
    p_quantity: params.quantity,
  });
  if (error) throw error;
}

export async function releaseStockReservation(params: {
  variantId: string; warehouseId: string; quantity: number; referenceId: string;
}): Promise<void> {
  const { error } = await supabase.rpc('release_stock_reservation', {
    p_variant_id: params.variantId,
    p_warehouse_id: params.warehouseId,
    p_quantity: params.quantity,
    p_reference_id: params.referenceId,
  });
  if (error) throw error;
}
