import { supabase } from '../lib/supabase';
import type { ProductRequest, ContactMessage } from './types';

export async function fetchProductRequests(): Promise<ProductRequest[]> {
  const { data, error } = await supabase
    .from('product_requests')
    .select('id, client_name, client_email, products_summary, message, status, created_at')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(r => ({
    id: r.id,
    requester_name: r.client_name ?? null,
    requester_email: r.client_email ?? null,
    product_name: r.products_summary ?? null,
    notes: r.message ?? null,
    status: r.status,
    created_at: r.created_at,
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
