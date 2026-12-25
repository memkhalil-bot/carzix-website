import { supabase } from '../lib/supabase';
import type { ProductRequest, ContactMessage } from './types';

export async function fetchProductRequests(id?: string): Promise<ProductRequest[]> {
  let query = supabase
    .from('product_requests')
    .select('*, product_variants(id,size,sku,products(name,name_ar))')
    .order('created_at', { ascending: false });
  if (id) query = query.eq('id', id);
  const { data, error } = await query;
  if (error) throw error;
  return ((data ?? []) as any).map((r: any) => ({
    ...r,
    requester_name: r.client_name ?? null,
    requester_email: r.client_email ?? null,
    requester_phone: r.client_phone ?? null,
    requester_whatsapp: r.client_whatsapp ?? null,
    company: r.client_company ?? null,
    city: r.client_city ?? null,
    quantity: r.requested_quantity ?? null,
    notes: r.message ?? null,
    product_name: r.product_variants?.products?.name
      ? `${r.product_variants.products.name} ${r.product_variants.size}`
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
