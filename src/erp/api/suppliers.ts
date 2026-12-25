import { supabase } from '../lib/supabase';
import type { Supplier } from './types';

export async function fetchSuppliers(): Promise<Supplier[]> {
  const { data, error } = await supabase.from('suppliers').select('*').order('name');
  if (error) throw error;
  return data ?? [];
}

export async function upsertSupplier(supplier: Partial<Supplier>): Promise<Supplier> {
  if (!supplier.name?.trim()) throw new Error('Name is required');
  const { id, name, name_ar, country, contact_name, phone, email, payment_terms, currency, is_active, notes } = supplier;
  const payload = { name, name_ar, country, contact_name, phone, email, payment_terms, currency, is_active, notes };
  const query = id
    ? supabase.from('suppliers').update(payload).eq('id', id)
    : supabase.from('suppliers').insert({ ...payload, supplier_number: 'SUP-' + crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase() });
  const { data, error } = await query.select().single();
  if (error) throw error;
  return data;
}

export async function deleteSupplier(id: string): Promise<void> {
  const { error } = await supabase.from('suppliers').delete().eq('id', id);
  if (error) throw error;
}
