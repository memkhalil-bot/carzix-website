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

export async function fetchSupplierById(id: string): Promise<Supplier> {
  const { data, error } = await supabase.from('suppliers').select('*').eq('id', id).single();
  if (error) throw error;
  return data as Supplier;
}

export interface SupplierInvoiceSummary {
  id: string;
  si_number: string;
  invoice_date: string;
  due_date: string | null;
  currency: string;
  exchange_rate: number;
  total_amount: number;
  amount_paid: number;
  status: string;
  supplier_ref: string | null;
}

export interface SupplierPOSummary {
  id: string;
  po_number: string;
  order_date: string;
  expected_date: string | null;
  currency: string;
  total_amount: number;
  status: string;
}

export interface SupplierFinancialSummary {
  invoices: SupplierInvoiceSummary[];
  purchaseOrders: SupplierPOSummary[];
  totalPurchases: number;
  totalPaid: number;
  totalOutstanding: number;
  invoiceCount: number;
  overdueCount: number;
}

export async function fetchSupplierFinancials(supplierId: string): Promise<SupplierFinancialSummary> {
  const [invRes, poRes] = await Promise.all([
    supabase
      .from('supplier_invoices')
      .select('id, si_number, invoice_date, due_date, currency, exchange_rate, total_amount, amount_paid, status, supplier_ref')
      .eq('supplier_id', supplierId)
      .order('invoice_date', { ascending: false })
      .limit(100),
    supabase
      .from('purchase_orders')
      .select('id, po_number, order_date, expected_date, currency, total_amount, status')
      .eq('supplier_id', supplierId)
      .order('order_date', { ascending: false })
      .limit(50),
  ]);
  if (invRes.error) throw invRes.error;
  if (poRes.error) throw poRes.error;
  const invoices = (invRes.data ?? []) as SupplierInvoiceSummary[];
  const purchaseOrders = (poRes.data ?? []) as SupplierPOSummary[];
  const today = new Date().toISOString().slice(0, 10);
  const totalPurchases = invoices.reduce((s, i) => s + (i.total_amount ?? 0), 0);
  const totalPaid = invoices.reduce((s, i) => s + (i.amount_paid ?? 0), 0);
  return {
    invoices,
    purchaseOrders,
    totalPurchases,
    totalPaid,
    totalOutstanding: totalPurchases - totalPaid,
    invoiceCount: invoices.length,
    overdueCount: invoices.filter(i => (i.total_amount - i.amount_paid) > 0 && i.due_date && i.due_date < today && i.status !== 'paid' && i.status !== 'cancelled').length,
  };
}
