import { supabase } from '../lib/supabase';
import type { Customer } from './types';

export async function fetchCustomers(): Promise<Customer[]> {
  const { data, error } = await supabase.from('customers').select('*').order('name');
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
  const { data, error } = await supabase
    .from('customers')
    .upsert(customer, { onConflict: 'id' })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteCustomer(id: string): Promise<void> {
  const { error } = await supabase.from('customers').delete().eq('id', id);
  if (error) throw error;
}
