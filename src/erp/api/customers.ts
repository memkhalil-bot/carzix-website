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
  const { id, name, name_ar, type, cr_number, vat_number, phone, email, address_line1, address_line2, city, country, credit_limit, payment_terms, price_tier_id, is_active, notes, logo_url, assigned_rep_id } = customer;
  const payload = { name, name_ar, type, cr_number, vat_number, phone, email, address_line1, address_line2, city, country, credit_limit, payment_terms, price_tier_id, is_active, notes, logo_url, assigned_rep_id };

  if (id) {
    const { data, error } = await supabase.from('customers').update(payload).eq('id', id).select().single();
    if (error) throw error;
    return data;
  }

  // Sequential customer number: CUS-00001
  const { data: numData, error: numErr } = await supabase.rpc('next_document_number', { p_type: 'CUS' });
  if (numErr) {
    // Fallback to random if sequence not yet available (migration pending)
    const fallbackNum = 'CUS-' + crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
    const { data, error } = await supabase.from('customers').insert({ ...payload, customer_number: fallbackNum }).select().single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase.from('customers').insert({ ...payload, customer_number: numData as string }).select().single();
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

export interface CustomerLinkCounts {
  invoices: number;
  orders: number;
  deliveries: number;
  credits: number;
  returns: number;
  quotations: number;
  visits: number;
  hasFinancial: boolean;
}

export async function checkCustomerLinks(id: string): Promise<CustomerLinkCounts> {
  const [inv, ord, del, cred, ret, quo, vis] = await Promise.all([
    supabase.from('sales_invoices').select('id', { count: 'exact', head: true }).eq('customer_id', id),
    supabase.from('sales_orders').select('id', { count: 'exact', head: true }).eq('customer_id', id),
    supabase.from('delivery_notes').select('id', { count: 'exact', head: true }).eq('customer_id', id),
    supabase.from('credit_notes').select('id', { count: 'exact', head: true }).eq('customer_id', id),
    supabase.from('sales_returns').select('id', { count: 'exact', head: true }).eq('customer_id', id),
    supabase.from('quotations').select('id', { count: 'exact', head: true }).eq('customer_id', id),
    supabase.from('customer_visits').select('id', { count: 'exact', head: true }).eq('customer_id', id),
  ]);
  const invoices   = inv.count ?? 0;
  const orders     = ord.count ?? 0;
  const deliveries = del.count ?? 0;
  const credits    = cred.count ?? 0;
  const returns    = ret.count ?? 0;
  const quotations = quo.count ?? 0;
  const visits     = vis.count ?? 0;
  return {
    invoices, orders, deliveries, credits, returns, quotations, visits,
    hasFinancial: (invoices + orders + deliveries + credits + returns) > 0,
  };
}

// ── Customer Financial Summary ───────────────────────────────────────────────

export interface CustomerInvoiceSummary {
  id: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  total_amount: number;
  amount_paid: number;
  amount_due: number;
  status: string;
}

export interface CustomerFinancialSummary {
  invoices: CustomerInvoiceSummary[];
  totalRevenue: number;
  totalOutstanding: number;
  invoiceCount: number;
  overdueCount: number;
}

export async function fetchCustomerFinancials(customerId: string): Promise<CustomerFinancialSummary> {
  const { data, error } = await supabase
    .from('sales_invoices')
    .select('id, invoice_number, issue_date, due_date, total_amount, amount_paid, amount_due, status')
    .eq('customer_id', customerId)
    .order('issue_date', { ascending: false })
    .limit(100);
  if (error) throw error;
  const invoices = (data ?? []) as CustomerInvoiceSummary[];
  const today = new Date().toISOString().slice(0, 10);
  return {
    invoices,
    totalRevenue: invoices.reduce((s, i) => s + (i.total_amount ?? 0), 0),
    totalOutstanding: invoices.reduce((s, i) => s + (i.amount_due ?? 0), 0),
    invoiceCount: invoices.length,
    overdueCount: invoices.filter(i => i.amount_due > 0 && i.due_date < today).length,
  };
}

// Force-deletes a single customer who has NO financial records.
// Cascades: quotation_items → quotations → customer_visits → customer_contacts → customer
export async function forceDeleteCustomer(id: string): Promise<void> {
  const links = await checkCustomerLinks(id);
  if (links.hasFinancial) throw new Error('CUSTOMER_HAS_FINANCIAL_RECORDS');

  // 1. quotation items
  const { data: quots } = await supabase.from('quotations').select('id').eq('customer_id', id);
  if (quots?.length) {
    const quotIds = quots.map(q => q.id);
    const { error: qiErr } = await supabase.from('quotation_items').delete().in('quotation_id', quotIds);
    if (qiErr) throw qiErr;
    const { error: qErr } = await supabase.from('quotations').delete().in('id', quotIds);
    if (qErr) throw qErr;
  }
  // 2. visits
  const { error: vErr } = await supabase.from('customer_visits').delete().eq('customer_id', id);
  if (vErr) throw vErr;
  // 3. contacts
  const { error: cErr } = await supabase.from('customer_contacts').delete().eq('customer_id', id);
  if (cErr) throw cErr;
  // 4. customer
  const { error: dErr } = await supabase.from('customers').delete().eq('id', id);
  if (dErr) throw dErr;
}
