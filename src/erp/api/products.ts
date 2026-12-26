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
