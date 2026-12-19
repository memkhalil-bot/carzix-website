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
    .select('*, products!inner(name,name_ar,sku,status)')
    .eq('is_active', true).neq('products.status', 'discontinued')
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

export async function fetchAllPrices(): Promise<(VariantPrice & { effective_from: string; effective_to: string | null; product_variants: ProductVariant & { products: { name: string; name_ar: string | null } } })[]> {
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

/** Preserve transaction history; remove discontinued products from the public catalogue. */
export async function archiveProducts(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { data, error } = await supabase.from('products').update({ status: 'discontinued', is_published: false }).in('id', ids).select('id');
  if (error) throw error;
  if (data?.length !== ids.length) throw new Error('Not all products could be archived.');
}

export async function savePriceDrafts(rows: { variant_id: string; price_tier_id: string; unit_price: number; effective_from: string }[]): Promise<void> {
  if (!rows.length || rows.some(r => !Number.isFinite(r.unit_price) || r.unit_price < 0)) throw new Error('Invalid price rows');
  const { error } = await supabase.from('variant_prices').upsert(rows.map(r => ({ ...r, currency: 'QAR', is_approved: false, approved_by: null, approved_at: null })), { onConflict: 'variant_id,price_tier_id,effective_from' });
  if (error) throw error;
}
export async function approvePrice(id: string, employeeId: string): Promise<void> {
  const { error } = await supabase.from('variant_prices').update({ is_approved: true, approved_by: employeeId, approved_at: new Date().toISOString() }).eq('id', id).eq('currency','QAR').select('id').single();
  if (error) throw error;
}
export async function createPriceTier(name: string, name_ar: string): Promise<void> {
  const { error } = await supabase.from('price_tiers').insert({ name: name.trim(), name_ar: name_ar.trim() || null, is_default: false, is_active: true }).select('id').single();
  if (error) throw error;
}

export async function deleteProducts(ids:string[]):Promise<void>{
  if(!ids.length)return;
  const {data,error}=await supabase.from('products').delete().in('id',ids).select('id');
  if(error)throw error;
  if(data?.length!==ids.length)throw new Error('Some products could not be deleted. Refresh the list.');
}

/** Save the matrix in one statement; an authorized manager can publish immediately. */
export async function savePriceMatrix(rows: { variant_id: string; price_tier_id: string; unit_price: number; effective_from: string }[], approvedBy?: string): Promise<void> {
  if (!rows.length || rows.some(r => !Number.isFinite(r.unit_price) || r.unit_price <= 0 || Math.abs(r.unit_price*1000-Math.round(r.unit_price*1000))>0.00001)) throw new Error('Invalid price rows');
  const { data, error } = await supabase.from('variant_prices').upsert(
    rows.map(r => ({ ...r, currency:'QAR', effective_to:null, is_approved:!!approvedBy, approved_by:approvedBy??null, approved_at:approvedBy?new Date().toISOString():null })),
    { onConflict:'variant_id,price_tier_id,effective_from' }
  ).select('id');
  if (error) throw error;
  if (data?.length !== rows.length) throw new Error('Not all prices were saved.');
}

/** Deletes only the listed price records; documents retain their stored unit prices. */
export async function deletePriceRecords(ids: string[]): Promise<void> {
  if(!ids.length)return;
  const { data,error }=await supabase.from('variant_prices').delete().eq('currency','QAR').in('id',ids).select('id');
  if(error)throw error;
  if(data?.length!==ids.length)throw new Error('Not all prices could be deleted. Refresh and try again.');
}

export async function updateCartonSize(id: string, units: number | null): Promise<void> {
  if (units!==null&&(!Number.isInteger(units)||units<1||units>10000)) throw new Error('Invalid carton size');
  const {error}=await supabase.from('product_variants').update({units_per_carton:units}).eq('id',id).select('id').single();
  if(error)throw error;
}
