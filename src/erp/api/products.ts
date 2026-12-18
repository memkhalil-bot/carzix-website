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
    .order('sort_order').order('size');
  if (error) throw error;
  return data ?? [];
}

export async function fetchAllVariants(): Promise<(ProductVariant & { products: { name: string; name_ar: string | null; sku: string } })[]> {
  const { data, error } = await supabase
    .from('product_variants')
    .select('*, products(name,name_ar,sku)')
    .order('products(name)');
  if (error) throw error;
  return (data ?? []) as any;
}

export async function fetchPriceTiers(): Promise<PriceTier[]> {
  const { data, error } = await supabase.from('price_tiers').select('*').order('name');
  if (error) throw error;
  return data ?? [];
}

export async function fetchVariantPrices(variantId?: string): Promise<VariantPrice[]> {
  let q = supabase.from('variant_prices').select('*, price_tiers(id,name,is_default)').eq('currency', 'QAR');
  if (variantId) q = q.eq('variant_id', variantId);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export async function fetchAllPrices(): Promise<(VariantPrice & { product_variants: ProductVariant & { products: { name: string; name_ar: string | null } } })[]> {
  const { data, error } = await supabase
    .from('variant_prices')
    .select('*, price_tiers(id,name,is_default), product_variants(id,size,sku,product_id,products(name,name_ar))')
    .eq('currency', 'QAR').order('effective_from', { ascending: false });
  if (error) throw error;
  return (data ?? []) as any;
}

export async function upsertProduct(product: Partial<Product>): Promise<Product> {
  const { id, sku, name, name_ar, category_id, features, is_published, image_url } = product;
  const payload = { sku, name, name_ar, category_id, features, is_published, image_url };
  const query = id ? supabase.from('products').update(payload).eq('id', id) : supabase.from('products').insert(payload);
  const { data, error } = await query.select().single();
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
  if (!price.id || price.unit_price == null || !Number.isFinite(price.unit_price) || price.unit_price < 0) throw new Error('Invalid price');
  const { data, error } = await supabase
    .from('variant_prices')
    .update({ unit_price: price.unit_price, is_approved: false, approved_by: null, approved_at: null })
    .eq('id', price.id).eq('currency', 'QAR')
    .select()
    .single();
  if (error) throw error;
  return data;
}
