import { supabase } from '../lib/supabase';
import type { CustomerContact } from './types';

export async function fetchContacts(customerId: string): Promise<CustomerContact[]> {
  const { data, error } = await supabase
    .from('customer_contacts')
    .select('*')
    .eq('customer_id', customerId)
    .order('is_primary', { ascending: false })
    .order('created_at');
  if (error) throw error;
  return data ?? [];
}

export async function upsertContact(contact: Partial<CustomerContact>): Promise<CustomerContact> {
  if (!contact.full_name?.trim()) throw new Error('Name is required');
  if (!contact.customer_id) throw new Error('Customer ID is required');

  const payload = {
    customer_id: contact.customer_id,
    full_name: contact.full_name.trim(),
    job_title: contact.job_title?.trim() || null,
    phone: contact.phone?.trim() || null,
    email: contact.email?.trim() || null,
    is_primary: contact.is_primary ?? false,
  };

  if (contact.id) {
    const { data, error } = await supabase
      .from('customer_contacts')
      .update(payload)
      .eq('id', contact.id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase
    .from('customer_contacts')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteContact(id: string): Promise<void> {
  const { error } = await supabase.from('customer_contacts').delete().eq('id', id);
  if (error) throw error;
}

export async function setPrimaryContact(contactId: string, customerId: string): Promise<void> {
  // Clear existing primary
  await supabase
    .from('customer_contacts')
    .update({ is_primary: false })
    .eq('customer_id', customerId);
  // Set new primary
  const { error } = await supabase
    .from('customer_contacts')
    .update({ is_primary: true })
    .eq('id', contactId);
  if (error) throw error;
}
