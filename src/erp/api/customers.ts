import { supabase } from '../lib/supabase';
import type { Customer } from './types';

export async function fetchCustomers(): Promise<Customer[]> {
  const { data, error } = await supabase.from('customers').select('*, customer_contacts(id,full_name,phone,email,is_primary)').order('name');
  if (error) throw error;
  return data ?? [];
}

export async function fetchCustomer(id: string): Promise<Customer & { customer_contacts: any[] }> {
  const { data, error } = await supabase
    .from('customers')
    .select('*, customer_contacts(*)')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as any;
}

export async function upsertCustomer(customer: Partial<Customer>): Promise<Customer> {
  if (!customer.name?.trim()) throw new Error('Name is required');
  const { id, name, name_ar, type, cr_number, vat_number, phone, email, address_line1, address_line2, city, country, credit_limit, payment_terms, price_tier_id, is_active, notes } = customer;
  const payload = { name, name_ar, type, cr_number, vat_number, phone, email, address_line1, address_line2, city, country, credit_limit, payment_terms, price_tier_id, is_active, notes };
  const query = id
    ? supabase.from('customers').update(payload).eq('id', id)
    : supabase.from('customers').insert({ ...payload, customer_number: 'CUS-' + crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase() });
  const { data, error } = await query.select().single();
  if (error) throw error;
  return data;
}

export async function deleteCustomer(id: string): Promise<void> {
  const { error } = await supabase.from('customers').delete().eq('id', id);
  if (error) throw error;
}

export async function savePrimaryContact(customerId: string, name: string, phone?: string | null, existingId?: string): Promise<void> {
  if (!name.trim()) return;
  const payload = { customer_id: customerId, full_name: name.trim(), phone: phone || null, is_primary: true };
  const query = existingId
    ? supabase.from('customer_contacts').update(payload).eq('id', existingId).eq('customer_id', customerId)
    : supabase.from('customer_contacts').insert(payload);
  const { error } = await query.select('id').single();
  if (error) throw error;
}

export async function deleteCustomersSafely(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const {error}=await supabase.rpc('erp_delete_unlinked_customers',{p_customer_ids:ids});
  if(error)throw error;
}
