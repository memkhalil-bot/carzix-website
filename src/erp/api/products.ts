import { supabase } from '../lib/supabase';
import type { Category, Product, ProductVariant, VariantPrice, PriceTier } from './types';

export async function fetchCategories(): Promise<Category[]> {
  const { data, error } = await supabase.from('product_categories').select('*').order('name');
  if (error) throw error;
  return data ?? [];
}

export async function fetchProducts(): Promise<Product[]> {
  const { data, error } = await supabase
    .from('products')
    .select('*, product_categories(id,name,name_ar), product_variants(id,product_id,size,sku)')
    .order('name');
  if (error) throw error;
  return data ?? [];
}

export async function fetchVariantsByProduct(productId: string): Promise<ProductVariant[]> {
  const { data, error } = await supabase
    .from('product_variants')
    .select('*')
    .eq('product_id', productId)
    .order('size');
  if (error) throw error;
  return data ?? [];
}

export async function fetchAllVariants(): Promise<(ProductVariant & { products: { name: string; name_ar: string | null; sku: string } })[]> {
  const { data, error } = await supabase
    .from('product_variants')
    .select('*, products(name,name_ar,sku)')
    .order('product_id');
  if (error) throw error;
  return (data ?? []) as any;
}

export async function fetchPriceTiers(): Promise<PriceTier[]> {
  const { data, error } = await supabase.from('price_tiers').select('*').order('name');
  if (error) throw error;
  return data ?? [];
}

export async function fetchVariantPrices(variantId?: string): Promise<VariantPrice[]> {
  let q = supabase.from('variant_prices').select('*, price_tiers(id,name,is_default)');
  if (variantId) q = q.eq('variant_id', variantId);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export async function fetchAllPrices(): Promise<(VariantPrice & { product_variants: ProductVariant & { products: { name: string; name_ar: string | null } } })[]> {
  const { data, error } = await supabase
    .from('variant_prices')
    .select('*, price_tiers(id,name,name_ar,is_default), product_variants(id,size,sku,product_id,products(name,name_ar))')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as any;
}

export async function upsertProduct(product: Partial<Product>): Promise<Product> {
  const payload = { ...product };
  // Let DB trigger auto-generate SKU if not provided
  if (!payload.sku || !payload.sku.trim()) delete payload.sku;
  const { data, error } = await supabase
    .from('products')
    .upsert(payload, { onConflict: 'id' })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function togglePublished(id: string, is_published: boolean): Promise<void> {
  const { error } = await supabase.from('products').update({ is_published }).eq('id', id);
  if (error) throw error;
}

export async function upsertVariant(variant: Partial<ProductVariant>): Promise<ProductVariant> {
  const { data, error } = await supabase
    .from('product_variants')
    .upsert(variant, { onConflict: 'id' })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function upsertPrice(price: Partial<VariantPrice>): Promise<VariantPrice> {
  const { data, error } = await supabase
    .from('variant_prices')
    .upsert(price, { onConflict: 'id' })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteProducts(ids: string[]): Promise<void> {
  const { error } = await supabase.from('products').delete().in('id', ids);
  if (error) throw error;
}

export async function updateCartonSize(variantId: string, unitsPerCarton: number | null): Promise<void> {
  const { error } = await supabase
    .from('product_variants')
    .update({ units_per_carton: unitsPerCarton })
    .eq('id', variantId);
  if (error) throw error;
}

export interface CartonDiscountTier {
  id: string;
  min_cartons: number;
  max_cartons: number | null;
  discount: number;
  label_en: string;
  label_ar: string;
  sort_order: number;
}

export async function fetchCartonDiscountTiers(): Promise<CartonDiscountTier[]> {
  const { data, error } = await supabase
    .from('carton_discount_tiers')
    .select('*')
    .order('sort_order');
  if (error) throw error;
  return data ?? [];
}

export async function upsertCartonDiscountTier(tier: Partial<CartonDiscountTier> & { min_cartons: number; discount: number }): Promise<CartonDiscountTier> {
  const payload = {
    min_cartons: tier.min_cartons,
    max_cartons: tier.max_cartons ?? null,
    discount: tier.discount,
    label_en: tier.label_en ?? '',
    label_ar: tier.label_ar ?? '',
    sort_order: tier.sort_order ?? 0,
    updated_at: new Date().toISOString(),
  };
  const query = tier.id
    ? supabase.from('carton_discount_tiers').update(payload).eq('id', tier.id)
    : supabase.from('carton_discount_tiers').insert(payload);
  const { data, error } = await query.select().single();
  if (error) throw error;
  return data;
}

export async function deleteCartonDiscountTier(id: string): Promise<void> {
  const { error } = await supabase.from('carton_discount_tiers').delete().eq('id', id);
  if (error) throw error;
}

export interface PriceHistoryRow {
  id: string;
  variant_price_id: string;
  variant_id: string;
  price_tier_id: string;
  old_unit_price: number | null;
  new_unit_price: number | null;
  old_cost_price: number | null;
  new_cost_price: number | null;
  changed_by: string | null;
  changed_at: string;
  change_source: string | null;
}

export async function fetchProductById(id: string): Promise<Product> {
  const { data, error } = await supabase
    .from('products')
    .select('*, product_categories(id,name,name_ar), product_variants(id,product_id,size,sku,units_per_carton)')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as Product;
}

export interface VariantStockRow {
  variant_id: string;
  variant_sku: string;
  variant_size: string;
  warehouse_id: string;
  warehouse_name: string;
  warehouse_code: string;
  quantity_on_hand: number;
  quantity_reserved: number;
  minimum_stock: number;
  average_cost_usd: number;
}

export async function fetchProductStock(productId: string): Promise<VariantStockRow[]> {
  const { data, error } = await supabase
    .from('inventory')
    .select('variant_id, quantity_on_hand, quantity_reserved, minimum_stock, average_cost_usd, product_variants!inner(id,sku,size,product_id), warehouses(id,name,code)')
    .eq('product_variants.product_id', productId);
  if (error) throw error;
  return ((data ?? []) as any[]).map(r => ({
    variant_id: r.variant_id,
    variant_sku: r.product_variants?.sku ?? '',
    variant_size: r.product_variants?.size ?? '',
    warehouse_id: r.warehouse_id,
    warehouse_name: r.warehouses?.name ?? '',
    warehouse_code: r.warehouses?.code ?? '',
    quantity_on_hand: r.quantity_on_hand,
    quantity_reserved: r.quantity_reserved,
    minimum_stock: r.minimum_stock,
    average_cost_usd: r.average_cost_usd,
  }));
}

export async function fetchPriceHistory(variantId: string): Promise<PriceHistoryRow[]> {
  const { data, error } = await supabase
    .from('product_price_history')
    .select('*')
    .eq('variant_id', variantId)
    .order('changed_at', { ascending: false })
    .limit(30);
  if (error) throw error;
  return (data ?? []) as PriceHistoryRow[];
}
