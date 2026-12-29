import { supabase } from '../lib/supabase';
import { newDocumentRate } from './settings';
import type { PurchaseOrder, GoodsReceipt, SupplierInvoice, PaymentMethod } from './types';

export type CurrencyCode = 'QAR' | 'USD' | 'EUR' | 'GBP';

export const CURRENCIES: { value: CurrencyCode; label: string }[] = [
  { value: 'USD', label: 'USD – US Dollar' },
  { value: 'EUR', label: 'EUR – Euro' },
  { value: 'GBP', label: 'GBP – British Pound' },
  { value: 'QAR', label: 'QAR – Qatari Riyal' },
];

// ─── Warehouses ───────────────────────────────────────────────────────────────

export async function fetchWarehouses(): Promise<{ id: string; name: string; name_ar: string | null; code: string }[]> {
  const { data, error } = await supabase
    .from('warehouses')
    .select('id, name, name_ar, code').eq('is_active', true)
    .order('name');
  if (error) throw error;
  return (data ?? []) as { id: string; name: string; name_ar: string | null; code: string }[];
}

// ─── Purchase Orders ──────────────────────────────────────────────────────────

export async function fetchPurchaseOrders(): Promise<PurchaseOrder[]> {
  const { data, error } = await supabase
    .from('purchase_orders')
    .select('*, suppliers(id,name,name_ar,supplier_number,currency)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as PurchaseOrder[];
}

export async function fetchPurchaseOrder(id: string) {
  const { data, error } = await supabase
    .from('purchase_orders')
    .select('*, suppliers(*), purchase_order_items(*, product_variants(size,sku,products(name,name_ar)))')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data;
}

export async function createPurchaseOrder(fields: {
  supplier_id: string;
  warehouse_id: string;
  order_date: string;
  expected_date?: string;
  currency?: CurrencyCode;
  exchange_rate?: number;
  notes?: string;
  items: { variant_id: string | null; description?: string; quantity_ordered: number; unit_cost_usd: number }[];
}) {
  if (!fields.items.length || fields.items.some(i => !i.variant_id || !Number.isFinite(i.quantity_ordered) || i.quantity_ordered <= 0 || !Number.isFinite(i.unit_cost_usd) || i.unit_cost_usd <= 0)) throw new Error('GRN_UNLINKED_PRODUCT');
  const currency = fields.currency ?? 'USD';
  const exchange_rate = await newDocumentRate(currency, fields.exchange_rate);

  const [{ data: num, error: numErr }, { data: sup, error: supErr }] = await Promise.all([
    supabase.rpc('next_document_number', { p_type: 'PO' }),
    supabase.from('suppliers').select('name').eq('id', fields.supplier_id).single(),
  ]);
  if (numErr) throw numErr;
  if (supErr) throw supErr;

  const supplierName: string = (sup as { name: string } | null)?.name ?? '';
  const subtotal = fields.items.reduce((s, i) => s + i.quantity_ordered * i.unit_cost_usd, 0);

  const { data: po, error: poErr } = await supabase
    .from('purchase_orders')
    .insert({
      po_number: num as string,
      supplier_id: fields.supplier_id,
      supplier_name: supplierName,
      warehouse_id: fields.warehouse_id,
      order_date: fields.order_date,
      expected_date: fields.expected_date || null,
      currency,
      exchange_rate,
      subtotal,
      total_amount: subtotal,
      notes: fields.notes ?? null,
      status: 'draft',
    })
    .select()
    .single();
  if (poErr) throw poErr;

  if (fields.items.length > 0) {
    const variantIds = fields.items.map(i => i.variant_id).filter((id): id is string => !!id);
    const { data: variantRows } = variantIds.length > 0
      ? await supabase.from('product_variants').select('id, sku, size, products(name, name_ar)').in('id', variantIds)
      : { data: [] };

    const variantMap: Record<string, string> = Object.fromEntries(
      (variantRows ?? []).map((v: any) => [
        v.id,
        `${v.products?.name ?? ''}${v.products?.name_ar ? ' / ' + v.products.name_ar : ''}${v.size ? ' — ' + v.size : ''}`.trim() || v.sku || v.id,
      ])
    );

    const { error: ie } = await supabase.from('purchase_order_items').insert(
      fields.items.map(i => ({
        po_id: (po as any).id,
        variant_id: i.variant_id ?? null,
        description: i.variant_id ? (variantMap[i.variant_id] ?? '') : (i.description ?? ''),
        quantity_ordered: i.quantity_ordered,
        unit_cost: i.unit_cost_usd,
        currency,
        line_total: i.quantity_ordered * i.unit_cost_usd,
        quantity_received: 0,
      }))
    );
    if (ie) throw ie;
  }
  return po;
}

export async function deletePurchaseOrder(id: string): Promise<void> {
  // Check for linked GRNs
  const { data: grns, error: grErr } = await supabase
    .from('goods_receipts')
    .select('id, status')
    .eq('po_id', id);
  if (grErr) throw grErr;

  const confirmedGrns = (grns ?? []).filter(g => g.status === 'confirmed');
  if (confirmedGrns.length > 0) {
    throw new Error(
      'لا يمكن حذف أمر الشراء لأنه مرتبط بإيصال استلام مؤكد / Cannot delete: linked to a confirmed GRN'
    );
  }

  // Cascade delete draft GRNs first
  const draftGrnIds = (grns ?? []).map(g => g.id);
  if (draftGrnIds.length > 0) {
    const { error: giErr } = await supabase.from('goods_receipt_items').delete().in('grn_id', draftGrnIds);
    if (giErr) throw giErr;
    const { error: gErr } = await supabase.from('goods_receipts').delete().in('id', draftGrnIds);
    if (gErr) throw gErr;
  }

  // Delete PO line items then the PO itself
  const { error: piErr } = await supabase.from('purchase_order_items').delete().eq('po_id', id);
  if (piErr) throw piErr;
  const { error } = await supabase.from('purchase_orders').delete().eq('id', id);
  if (error) throw error;
}

// ─── Goods Receipts ───────────────────────────────────────────────────────────

export async function fetchGoodsReceipt(id: string) {
  const { data, error } = await supabase
    .from('goods_receipts')
    .select('*, suppliers(id,name,name_ar), purchase_orders(po_number), goods_receipt_lines:goods_receipt_items(*, product_variants(size,sku,products(name,name_ar)))')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as any;
}

export async function fetchSupplierInvoice(id: string) {
  const { data, error } = await supabase
    .from('supplier_invoices')
    .select('*, suppliers(*), supplier_payments(*)')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as any;
}

export async function fetchGoodsReceiptsByPO(poId: string): Promise<GoodsReceipt[]> {
  const { data, error } = await supabase
    .from('goods_receipts')
    .select('*, goods_receipt_lines:goods_receipt_items(*, product_variants(size,sku,products(name,name_ar)))')
    .eq('po_id', poId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as GoodsReceipt[];
}

export async function fetchGoodsReceipts(): Promise<GoodsReceipt[]> {
  const { data, error } = await supabase
    .from('goods_receipts')
    .select('*, purchase_orders(id,po_number), suppliers(id,name,name_ar)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as GoodsReceipt[];
}

export async function createGoodsReceipt(fields: {
  po_id?: string;
  supplier_id?: string;
  warehouse_id: string;
  receipt_date: string;
  notes?: string;
  items: { po_item_id?: string; variant_id?: string | null; description?: string; quantity_received: number; unit_cost_usd: number }[];
}) {
  if (!fields.supplier_id || !fields.warehouse_id || !fields.items.length) throw new Error('GRN_SUPPLIER_WAREHOUSE_REQUIRED');
  if (fields.items.some(i => !i.variant_id)) throw new Error('GRN_UNLINKED_PRODUCT');
  if (fields.items.some(i => !Number.isFinite(i.quantity_received) || i.quantity_received <= 0 || !Number.isFinite(i.unit_cost_usd) || i.unit_cost_usd <= 0)) throw new Error('GRN_PO_LINE_MISMATCH');
  const { data: num, error: numErr } = await supabase.rpc('next_document_number', { p_type: 'GRN' });
  if (numErr) throw numErr;

  const { data: grn, error } = await supabase
    .from('goods_receipts')
    .insert({
      grn_number: num as string,
      po_id: fields.po_id ?? null,
      supplier_id: fields.supplier_id ?? null,
      warehouse_id: fields.warehouse_id,
      receipt_date: fields.receipt_date,
      notes: fields.notes ?? null,
    })
    .select()
    .single();
  if (error) throw error;

  if (fields.items.length > 0) {
    const { error: ie } = await supabase.from('goods_receipt_items').insert(
      fields.items.map(i => ({
        grn_id: (grn as any).id,
        po_item_id: i.po_item_id ?? null,
        variant_id: i.variant_id ?? null,
        description: i.description ?? null,
        quantity_received: i.quantity_received,
        unit_cost_usd: i.unit_cost_usd,
      }))
    );
    if (ie) throw ie;
  }
  return grn;
}

export async function confirmGrn(params: {
  grn_id: string;
  supplier_name?: string;
  invoice_date?: string;
  due_date?: string;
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

export async function deleteGoodsReceipt(id: string): Promise<void> {
  const { data: grn } = await supabase.from('goods_receipts').select('status').eq('id', id).single();
  if ((grn as any)?.status === 'confirmed') {
    throw new Error('Cannot delete a confirmed GRN. It has linked financial entries.');
  }
  const { error: ie } = await supabase.from('goods_receipt_items').delete().eq('grn_id', id);
  if (ie) throw ie;
  const { error } = await supabase.from('goods_receipts').delete().eq('id', id);
  if (error) throw error;
}

// ─── Supplier Invoices ────────────────────────────────────────────────────────

export async function fetchSupplierInvoices(): Promise<SupplierInvoice[]> {
  const { data, error } = await supabase
    .from('supplier_invoices')
    .select('*, suppliers(id,name,name_ar,supplier_number)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as SupplierInvoice[];
}

export async function createSupplierInvoice(fields: {
  supplier_id: string;
  grn_id?: string;
  po_id?: string;
  supplier_ref?: string;
  invoice_date: string;
  due_date?: string;
  currency: CurrencyCode;
  exchange_rate: number;
  total_amount: number;
  freight_cost?: number;
  other_costs?: number;
  notes?: string;
}) {
  const [{ data: num, error: numErr }, { data: sup, error: supErr }] = await Promise.all([
    supabase.rpc('next_document_number', { p_type: 'SI' }),
    supabase.from('suppliers').select('name').eq('id', fields.supplier_id).single(),
  ]);
  if (numErr) throw numErr;
  if (supErr) throw supErr;
  if (!num) throw new Error('Failed to generate SI number');

  const supplierName: string = (sup as { name: string } | null)?.name ?? '';
  const exchangeRate = await newDocumentRate(fields.currency, fields.exchange_rate);
  const freight = fields.freight_cost ?? 0;
  const other = fields.other_costs ?? 0;
  const subtotal = fields.total_amount - freight - other;

  const { data: si, error } = await supabase
    .from('supplier_invoices')
    .insert({
      si_number: num as string,
      supplier_id: fields.supplier_id,
      supplier_name: supplierName,
      grn_id: fields.grn_id ?? null,
      po_id: fields.po_id ?? null,
      supplier_ref: fields.supplier_ref ?? null,
      invoice_date: fields.invoice_date,
      due_date: fields.due_date ?? null,
      currency: fields.currency,
      exchange_rate: exchangeRate,
      subtotal,
      freight_cost: freight,
      other_costs: other,
      total_amount: fields.total_amount,
      amount_paid: 0,
      notes: fields.notes ?? null,
      status: 'draft',
    })
    .select()
    .single();
  if (error) throw error;
  return si;
}

export async function deleteSupplierInvoice(id: string): Promise<void> {
  const { error } = await supabase
    .from('supplier_invoices')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function fetchGoodsReceiptStatus(id: string): Promise<string | null> {
  const { data } = await supabase
    .from('goods_receipts')
    .select('status')
    .eq('id', id)
    .single();
  return (data as any)?.status ?? null;
}

// ─── Supplier Payments ────────────────────────────────────────────────────────

export async function recordSupplierPayment(params: {
  si_id: string;
  amount: number;
  currency: CurrencyCode;
  exchange_rate: number;
  method: PaymentMethod;
  payment_date: string;
  bank_reference?: string;
  evidence_url?: string;
  idempotency_key: string;
}): Promise<void> {
  const { error } = await supabase.rpc('record_supplier_payment', {
    p_idempotency_key: params.idempotency_key,
    p_si_id: params.si_id,
    p_amount: params.amount,
    p_currency: params.currency,
    p_exchange_rate: params.exchange_rate,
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
  const { data, error: signError } = await supabase.storage
    .from('payment-attachments')
    .createSignedUrl(path, 60 * 60 * 24 * 3650);
  if (signError) throw signError;
  return data.signedUrl;
}

/** Link an existing unreceived PO line and related draft GRN lines to a real SKU. */
export async function linkDraftPurchaseItem(itemId: string, variantId: string): Promise<void> {
  const { error } = await supabase.rpc('link_draft_purchase_item', { p_item_id: itemId, p_variant_id: variantId });
  if (error) throw error;
}
