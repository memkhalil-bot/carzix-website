import { supabase } from '../lib/supabase';
import type { ProductRequest, ContactMessage } from './types';

export async function fetchProductRequests(): Promise<ProductRequest[]> {
  const { data, error } = await supabase
    .from('product_requests')
    .select('*, website_clients(id,name,email,phone), product_variants(id,size_ml,sku_suffix,products(name,name_ar))')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as any).map((r: any) => ({
    ...r,
    requester_name: r.website_clients?.name ?? null,
    requester_email: r.website_clients?.email ?? null,
    product_name: r.product_variants?.products?.name
      ? `${r.product_variants.products.name_en} ${r.product_variants.size_ml}mL`
      : null,
  }));
}

export async function updateRequestStatus(id: string, status: string): Promise<void> {
  const { error } = await supabase.from('product_requests').update({ status }).eq('id', id);
  if (error) throw error;
}

export async function fetchContactMessages(): Promise<ContactMessage[]> {
  const { data, error } = await supabase
    .from('contact_messages')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function markMessageRead(id: string): Promise<void> {
  const { error } = await supabase.from('contact_messages').update({ is_read: true }).eq('id', id);
  if (error) throw error;
}
