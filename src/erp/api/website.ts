import { supabase } from '../lib/supabase';
import type { ProductRequest, ContactMessage } from './types';

export async function fetchProductRequests(requestId?: string): Promise<ProductRequest[]> {
  const query = supabase.from('product_requests')
    .select('id, request_number, client_name, client_email, client_phone, client_whatsapp, client_company, client_city, client_business_type, products_summary, requested_quantity, message, status, created_at, converted_to_quotation_id');
  const { data, error } = await (requestId ? query.eq('id', requestId) : query).order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(r => ({
    id: r.id,
    requester_name: r.client_name ?? null,
    requester_email: r.client_email ?? null,
    request_number: r.request_number,
    requester_phone: r.client_phone ?? null,
    requester_whatsapp: r.client_whatsapp ?? null,
    quantity: r.requested_quantity ?? null,
    company: r.client_company ?? null,
    city: r.client_city ?? null,
    business_type: r.client_business_type ?? null,
    converted_to_quotation_id: r.converted_to_quotation_id ?? null,
    product_name: r.products_summary ?? null,
    notes: r.message ?? null,
    status: r.status,
    created_at: r.created_at,
  }));
}

export async function updateRequestStatus(id: string, status: string): Promise<void> {
  const { error } = await supabase.from('product_requests').update({ status }).eq('id', id).select('id').single();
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
