import { supabase } from '../lib/supabase';
import type { PurchaseOrder, GoodsReceipt, SupplierInvoice, PaymentMethod } from './types';

export async function fetchPurchaseOrders(): Promise<PurchaseOrder[]> {
  const { data, error } = await supabase
    .from('purchase_orders')
    .select('*, suppliers(id,name,name_ar,supplier_number,currency)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as any;
}

export async function fetchPurchaseOrder(id: string) {
  const { data, error } = await supabase
    .from('purchase_orders')
    .select('*, suppliers(*), purchase_order_items(*, product_variants(size,sku,products(name,name_ar)))')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as any;
}

export async function createPurchaseOrder(fields: {
  supplier_id: string; order_date: string; expected_date?: string; currency?: string; notes?: string;
  items: { variant_id: string; quantity_ordered: number; unit_cost_usd: number }[];
}) {
  const { data: num } = await supabase.rpc('next_document_number', { p_type: 'PO' });
  const total = fields.items.reduce((s, i) => s + i.quantity_ordered * i.unit_cost_usd, 0);
  const { data: po, error } = await supabase
    .from('purchase_orders')
    .insert({ po_number: num, supplier_id: fields.supplier_id, order_date: fields.order_date, expected_date: fields.expected_date ?? null, currency: fields.currency ?? 'USD', total_usd: total, status: 'draft' })
    .select()
    .single();
  if (error) throw error;
  if (fields.items.length > 0) {
    const { error: ie } = await supabase.from('purchase_order_items').insert(
      fields.items.map(i => ({ ...i, po_id: po.id, quantity_received: 0 }))
    );
    if (ie) throw ie;
  }
  return po;
}

export async function fetchGoodsReceipts(): Promise<GoodsReceipt[]> {
  const { data, error } = await supabase
    .from('goods_receipts')
    .select('*, purchase_orders(id,po_number,suppliers(name,name_ar))')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as any;
}

export async function createGoodsReceipt(fields: {
  po_id?: string; warehouse_id: string; receipt_date: string; notes?: string;
  items: { po_item_id?: string; variant_id: string; quantity_received: number; unit_cost_usd: number }[];
}) {
  const { data: num } = await supabase.rpc('next_document_number', { p_type: 'GRN' });
  const { data: grn, error } = await supabase
    .from('goods_receipts')
    .insert({ grn_number: num, po_id: fields.po_id ?? null, warehouse_id: fields.warehouse_id, receipt_date: fields.receipt_date, notes: fields.notes ?? null })
    .select()
    .single();
  if (error) throw error;
  if (fields.items.length > 0) {
    const { error: ie } = await supabase.from('goods_receipt_items').insert(
      fields.items.map(i => ({ ...i, grn_id: grn.id, po_item_id: i.po_item_id ?? null }))
    );
    if (ie) throw ie;
  }
  return grn;
}

export async function fetchSupplierInvoices(): Promise<SupplierInvoice[]> {
  const { data, error } = await supabase
    .from('supplier_invoices')
    .select('*, suppliers(id,name,name_ar,supplier_number)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as any;
}

export async function createSupplierInvoice(fields: {
  supplier_id: string; grn_id?: string; po_id?: string;
  invoice_date: string; due_date?: string;
  amount_usd: number; amount_qar: number; exchange_rate: number; notes?: string;
  items: { variant_id: string; quantity: number; unit_cost_usd: number; line_total_usd: number }[];
}) {
  const { data: num } = await supabase.rpc('next_document_number', { p_type: 'SI' });
  const { data: si, error } = await supabase
    .from('supplier_invoices')
    .insert({ si_number: num, supplier_id: fields.supplier_id, grn_id: fields.grn_id ?? null, po_id: fields.po_id ?? null, invoice_date: fields.invoice_date, due_date: fields.due_date ?? null, amount_usd: fields.amount_usd, amount_qar: fields.amount_qar, exchange_rate: fields.exchange_rate, notes: fields.notes ?? null, status: 'draft' })
    .select()
    .single();
  if (error) throw error;
  if (fields.items.length > 0) {
    const { error: ie } = await supabase.from('supplier_invoice_items').insert(
      fields.items.map(i => ({ ...i, si_id: si.id }))
    );
    if (ie) throw ie;
  }
  return si;
}

export async function recordSupplierPayment(params: {
  si_id: string; amount_qar: number; amount_usd: number; exchange_rate: number;
  method: PaymentMethod; payment_date: string; bank_reference?: string; idempotency_key: string;
}): Promise<void> {
  const { error } = await supabase.rpc('record_supplier_payment', {
    p_si_id: params.si_id,
    p_amount_qar: params.amount_qar,
    p_amount_usd: params.amount_usd,
    p_exchange_rate: params.exchange_rate,
    p_method: params.method,
    p_payment_date: params.payment_date,
    p_bank_reference: params.bank_reference ?? null,
    p_idempotency_key: params.idempotency_key,
  });
  if (error) throw error;
}
