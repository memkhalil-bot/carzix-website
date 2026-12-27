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
  const [{ data: num }, { data: sup }] = await Promise.all([
    supabase.rpc('next_document_number', { p_type: 'PO' }),
    supabase.from('suppliers').select('name').eq('id', fields.supplier_id).single(),
  ]);
  const supplierName = (sup as any)?.name ?? '';
  const subtotal = fields.items.reduce((s, i) => s + i.quantity_ordered * i.unit_cost_usd, 0);
  const { data: po, error } = await supabase
    .from('purchase_orders')
    .insert({ po_number: num, supplier_id: fields.supplier_id, supplier_name: supplierName, order_date: fields.order_date, expected_date: fields.expected_date || null, currency: fields.currency ?? 'USD', subtotal, total_amount: subtotal, status: 'draft' })
    .select()
    .single();
  if (error) throw error;
  if (fields.items.length > 0) {
    // Fetch variant descriptions for all items in one query
    const variantIds = fields.items.map(i => i.variant_id).filter(Boolean);
    const { data: variantRows } = await supabase
      .from('product_variants')
      .select('id, sku, size, products(name, name_ar)')
      .in('id', variantIds);
    const variantMap = Object.fromEntries((variantRows ?? []).map((v: any) => [
      v.id,
      `${v.products?.name ?? ''}${v.products?.name_ar ? ' / ' + v.products.name_ar : ''}${v.size ? ' — ' + v.size : ''}`.trim() || v.sku || v.id,
    ]));

    const { error: ie } = await supabase.from('purchase_order_items').insert(
      fields.items.map(i => ({
        po_id: po.id,
        variant_id: i.variant_id,
        description: variantMap[i.variant_id] ?? '',
        quantity_ordered: i.quantity_ordered,
        unit_cost: i.unit_cost_usd,
        currency: fields.currency ?? 'USD',
        line_total: i.quantity_ordered * i.unit_cost_usd,
        quantity_received: 0,
      }))
    );
    if (ie) throw ie;
  }
  return po;
}

export async function deletePurchaseOrder(id: string): Promise<void> {
  // Only draft POs can be deleted
  const { error } = await supabase
    .from('purchase_orders')
    .delete()
    .eq('id', id)
    .eq('status', 'draft');
  if (error) throw error;
}

export async function fetchGoodsReceipts(): Promise<GoodsReceipt[]> {
  const { data, error } = await supabase
    .from('goods_receipts')
    .select('*, purchase_orders(id,po_number), suppliers(id,name,name_ar)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as any;
}

export async function confirmGrn(params: {
  grn_id: string; supplier_name?: string; invoice_date?: string; due_date?: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc('confirm_grn', {
    p_grn_id: params.grn_id,
    p_supplier_name: params.supplier_name ?? null,
    p_invoice_date: params.invoice_date ?? null,
    p_due_date: params.due_date ?? null,
  });
  if (error) throw error;
  return data as string;
}

export async function createGoodsReceipt(fields: {
  po_id?: string; supplier_id?: string; warehouse_id: string; receipt_date: string; notes?: string;
  items: { po_item_id?: string; variant_id: string; quantity_received: number; unit_cost_usd: number }[];
}) {
  const { data: num } = await supabase.rpc('next_document_number', { p_type: 'GRN' });
  const { data: grn, error } = await supabase
    .from('goods_receipts')
    .insert({ grn_number: num, po_id: fields.po_id ?? null, supplier_id: fields.supplier_id ?? null, warehouse_id: fields.warehouse_id, receipt_date: fields.receipt_date, notes: fields.notes ?? null })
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
  total_qar: number; exchange_rate: number; notes?: string;
}) {
  const { data: num } = await supabase.rpc('next_document_number', { p_type: 'SI' });
  const { data: si, error } = await supabase
    .from('supplier_invoices')
    .insert({
      si_number: num, supplier_id: fields.supplier_id,
      grn_id: fields.grn_id ?? null, po_id: fields.po_id ?? null,
      invoice_date: fields.invoice_date, due_date: fields.due_date ?? null,
      subtotal: fields.total_qar, freight_cost: 0, other_costs: 0,
      total_amount: fields.total_qar, amount_paid: 0,
      currency: 'QAR', exchange_rate: fields.exchange_rate,
      notes: fields.notes ?? null, status: 'draft',
    })
    .select()
    .single();
  if (error) throw error;
  return si;
}

export async function recordSupplierPayment(params: {
  si_id: string; amount: number;
  method: PaymentMethod; payment_date: string; bank_reference?: string;
  evidence_url?: string; idempotency_key: string;
}): Promise<void> {
  const { error } = await supabase.rpc('record_supplier_payment', {
    p_idempotency_key: params.idempotency_key,
    p_si_id: params.si_id,
    p_amount: params.amount,
    p_currency: 'QAR',
    p_exchange_rate: 1,
    p_method: params.method,
    p_payment_date: params.payment_date,
    p_bank_reference: params.bank_reference ?? null,
    p_evidence_url: params.evidence_url ?? null,
  });
  if (error) throw error;
}

export async function uploadPaymentAttachment(file: File, siId: string): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? 'bin';
  const path = `${siId}/${Date.now()}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from('payment-attachments')
    .upload(path, file, { cacheControl: '3600', upsert: false });
  if (uploadError) throw uploadError;
  // Signed URL valid for 10 years
  const { data, error: signError } = await supabase.storage
    .from('payment-attachments')
    .createSignedUrl(path, 60 * 60 * 24 * 3650);
  if (signError) throw signError;
  return data.signedUrl;
}
