import { supabase } from '../lib/supabase';
import { todayISO } from '../lib/format';
import type { SalesInvoice, SalesOrder, DeliveryNote, Quotation, PaymentMethod, CurrencyCode } from './types';

// Quotations
export async function fetchQuotations(): Promise<Quotation[]> {
  const { data, error } = await supabase
    .from('quotations')
    .select('*, customers(id,name,name_ar,customer_number,is_active)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as any;
}

export async function fetchQuotation(id: string) {
  const { data, error } = await supabase
    .from('quotations')
    .select('*, customers(*), quotation_items(*, product_variants(size,sku,products(name,name_ar)))')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as any;
}

export async function deleteQuotation(id: string): Promise<void> {
  const { error } = await supabase.from('quotations').delete().eq('id', id).eq('status', 'draft');
  if (error) throw error;
}

export async function convertQuotationToOrder(quotationId: string): Promise<string> {
  const q = await fetchQuotation(quotationId);
  if (!q) throw new Error('Quotation not found');
  const items = (q.quotation_items ?? []).map((i: any) => {
    const pv = i.product_variants ?? {};
    const prod = pv.products ?? {};
    const description = `${prod.name ?? ''} ${pv.size ?? ''}`.trim();
    const lineTotal = i.quantity * i.unit_price * (1 - (i.discount_pct ?? 0) / 100);
    return {
      variant_id: i.variant_id,
      description,
      quantity_ordered: i.quantity,
      unit_price: i.unit_price,
      discount_pct: i.discount_pct ?? 0,
      line_total: lineTotal,
      sort_order: i.sort_order ?? 0,
    };
  });
  if (!items.length) throw new Error('Quotation has no items');
  const so = await createSalesOrder({
    customer_id: q.customer_id,
    notes: q.notes ?? undefined,
    quotation_id: quotationId,
    items,
  });
  await supabase.from('quotations').update({ status: 'approved' }).eq('id', quotationId).eq('status', 'draft');
  return so.id as string;
}

export async function convertOrderToInvoice(orderId: string, dueDate: string): Promise<string> {
  const so = await fetchSalesOrder(orderId);
  if (!so) throw new Error('Sales order not found');
  const items = (so.sales_order_items ?? []).map((i: any, idx: number) => {
    const pv = i.product_variants ?? {};
    const prod = pv.products ?? {};
    const description = i.description || `${prod.name ?? ''} ${pv.size ?? ''}`.trim();
    const lineTotal = i.quantity_ordered * i.unit_price * (1 - (i.discount_pct ?? 0) / 100);
    return { variant_id: i.variant_id, description, quantity: i.quantity_ordered, unit_price: i.unit_price, discount_pct: i.discount_pct ?? 0, line_total: lineTotal, sort_order: i.sort_order ?? idx };
  });
  if (!items.length) throw new Error('Sales order has no items');
  const c = so.customers as any;
  const inv = await createSalesInvoice({
    customer_id: so.customer_id,
    customer_name: c?.name ?? '',
    issue_date: todayISO(),
    due_date: dueDate,
    order_id: orderId,
    items,
  });
  await supabase.from('sales_orders').update({ status: 'confirmed' }).eq('id', orderId).eq('status', 'draft');
  return inv.id as string;
}

export async function createQuotation(fields: {
  customer_id: string; expiry_date?: string; notes?: string; quantityPolicy?: boolean; requestId?: string;
  items: { variant_id: string; quantity: number; unit_price: number; discount_pct: number }[];
}) {
  const params = {p_customer_id:fields.customer_id,p_expiry_date:fields.expiry_date||null,p_notes:fields.notes||null,p_items:fields.items};
  const {data,error}=fields.requestId
    ? await supabase.rpc('erp_create_quotation_from_request',{...params,p_request_id:fields.requestId,p_quantity_policy:!!fields.quantityPolicy})
    : await supabase.rpc(fields.quantityPolicy?'create_erp_quantity_quotation_draft':'create_erp_quotation_draft',params);
  if(error)throw error;
  return data;

}

// Sales orders
export async function fetchSalesOrders(): Promise<SalesOrder[]> {
  const { data, error } = await supabase
    .from('sales_orders')
    .select('*, customers(id,name,name_ar,customer_number)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as any;
}

export async function fetchSalesOrder(id: string) {
  const { data, error } = await supabase
    .from('sales_orders')
    .select('*, customers(*), sales_order_items(*, product_variants(size,sku,products(name,name_ar)))')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as any;
}

export async function createSalesOrder(fields: {
  customer_id: string; expected_delivery?: string;
  notes?: string; quotation_id?: string;
  items: { variant_id: string; description?: string; quantity_ordered: number; unit_price: number; discount_pct: number; line_total?: number; sort_order?: number; }[];
}) {
  const soNumber = await nextDocNumber('SO');
  const total = fields.items.reduce((s, i) => s + i.quantity_ordered * i.unit_price * (1 - i.discount_pct / 100), 0);
  // Fetch customer name (required NOT NULL column)
  const { data: cust } = await supabase.from('customers').select('name').eq('id', fields.customer_id).single();
  const customerName = (cust as any)?.name ?? '';
  const { data: so, error } = await supabase
    .from('sales_orders')
    .insert({
      order_number: soNumber, customer_id: fields.customer_id, customer_name: customerName,
      expected_delivery: fields.expected_delivery ?? null,
      notes: fields.notes ?? null, quotation_id: fields.quotation_id ?? null,
      status: 'draft', subtotal: total, total_amount: total,
    })
    .select()
    .single();
  if (error) throw error;
  if (fields.items.length > 0) {
    const { error: ie } = await supabase.from('sales_order_items').insert(
      fields.items.map((i, idx) => ({
        order_id: so.id,
        variant_id: i.variant_id,
        description: i.description ?? '',
        quantity_ordered: i.quantity_ordered,
        unit_price: i.unit_price,
        discount_pct: i.discount_pct,
        line_total: i.line_total ?? i.quantity_ordered * i.unit_price * (1 - i.discount_pct / 100),
        sort_order: i.sort_order ?? idx,
        quantity_reserved: 0,
        quantity_delivered: 0,
      }))
    );
    if (ie) throw ie;
  }
  return so;
}

// Sales invoices
export async function fetchSalesInvoices(): Promise<SalesInvoice[]> {
  const { data, error } = await supabase
    .from('sales_invoices')
    .select('*, customers(id,name,name_ar,customer_number)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as any;
}

export async function fetchSalesInvoice(id: string) {
  const { data, error } = await supabase
    .from('sales_invoices')
    .select('*, customers(*), sales_invoice_items(*, product_variants(size,sku,products(name,name_ar))), payment_submissions(*)')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as any;
}

export async function createSalesInvoice(fields: {
  customer_id: string; customer_name: string;
  issue_date: string; due_date: string;
  vat_amount?: number; order_id?: string;
  items: { variant_id: string; description?: string; quantity: number; unit_price: number; discount_pct: number; line_total: number; sort_order?: number; }[];
}) {
  const invNumber = await nextDocNumber('INV');
  const subtotal = fields.items.reduce((s, i) => s + i.line_total, 0);
  const vat = fields.vat_amount ?? 0;
  const { data: inv, error } = await supabase
    .from('sales_invoices')
    .insert({
      invoice_number: invNumber, customer_id: fields.customer_id,
      customer_name: fields.customer_name, status: 'draft',
      issue_date: fields.issue_date, due_date: fields.due_date,
      subtotal, vat_amount: vat, total_amount: subtotal + vat,
      amount_paid: 0, order_id: fields.order_id ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  if (fields.items.length > 0) {
    const { error: ie } = await supabase.from('sales_invoice_items').insert(
      fields.items.map((i, idx) => ({
        invoice_id: inv.id,
        variant_id: i.variant_id,
        description: i.description ?? '',
        quantity: i.quantity,
        unit_price: i.unit_price,
        discount_pct: i.discount_pct,
        line_total: i.line_total,
        sort_order: i.sort_order ?? idx,
      }))
    );
    if (ie) throw ie;
  }
  return inv;
}

export async function confirmInvoice(invoiceId: string): Promise<void> {
  const { error } = await supabase.rpc('confirm_invoice', { p_invoice_id: invoiceId });
  if (error) throw error;
}

// Delivery notes
export async function fetchDeliveryNotes(): Promise<DeliveryNote[]> {
  const { data, error } = await supabase
    .from('delivery_notes')
    .select('*, customers(id,name,name_ar,customer_number), sales_orders(order_number)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as any;
}

export async function createDeliveryNote(fields: {
  customer_id: string; customer_name: string;
  order_id?: string; warehouse_id: string;
  dispatch_date: string; notes?: string;
  items: { variant_id: string; description: string; quantity_ordered: number; quantity_dispatched: number }[];
}) {
  const dnNumber = await nextDocNumber('DN');
  const { data: dn, error } = await supabase
    .from('delivery_notes')
    .insert({
      dn_number: dnNumber, customer_id: fields.customer_id,
      customer_name: fields.customer_name, order_id: fields.order_id ?? null,
      warehouse_id: fields.warehouse_id, dispatch_date: fields.dispatch_date,
      status: 'draft', notes: fields.notes ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  if (fields.items.length > 0) {
    const { error: ie } = await supabase.from('delivery_note_items').insert(
      fields.items.map(i => ({
        variant_id: i.variant_id, description: i.description,
        quantity_ordered: i.quantity_ordered, quantity_dispatched: i.quantity_dispatched,
        dn_id: dn.id,
      }))
    );
    if (ie) throw ie;
  }
  return dn;
}

export async function fetchDeliveryNote(id: string) {
  const { data, error } = await supabase
    .from('delivery_notes')
    .select('*, customers(*), sales_orders(order_number), delivery_note_items(*, product_variants(size,sku,products(name,name_ar)))')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as any;
}

export async function dispatchDeliveryNote(dnId: string): Promise<void> {
  const { error } = await supabase.rpc('dispatch_delivery_note', { p_dn_id: dnId });
  if (error) throw error;
}

// Payment workflow
export async function submitPayment(params: {
  amount: number; method: PaymentMethod; currency?: CurrencyCode;
  invoice_id?: string; si_id?: string; payment_date?: string;
  bank_reference?: string; evidence_url?: string; notes?: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc('submit_payment', {
    p_amount: params.amount,
    p_method: params.method,
    p_currency: params.currency ?? 'QAR',
    p_invoice_id: params.invoice_id ?? null,
    p_si_id: params.si_id ?? null,
    p_payment_date: params.payment_date ?? new Date().toISOString().slice(0, 10),
    p_bank_reference: params.bank_reference ?? null,
    p_evidence_url: params.evidence_url ?? null,
    p_notes: params.notes ?? null,
  });
  if (error) throw error;
  return data as string;
}

export async function verifyPayment(submissionId: string, note?: string): Promise<void> {
  const { error } = await supabase.rpc('verify_payment_submission', {
    p_submission_id: submissionId, p_note: note ?? null,
  });
  if (error) throw error;
}

export async function approvePayment(submissionId: string): Promise<string> {
  const { data, error } = await supabase.rpc('approve_payment_submission', {
    p_submission_id: submissionId,
  });
  if (error) throw error;
  return data as string;
}

export async function recordPayment(params: {
  invoice_id: string; amount: number; currency?: string; method: PaymentMethod;
  payment_date?: string; bank_reference?: string; idempotency_key: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc('record_payment', {
    p_idempotency_key: params.idempotency_key,
    p_invoice_id: params.invoice_id,
    p_amount: params.amount,
    p_method: params.method,
    p_payment_date: params.payment_date ?? new Date().toISOString().slice(0, 10),
    p_reference: params.bank_reference ?? null,
  });
  if (error) throw error;
  return data as string;
}

async function nextDocNumber(type: string): Promise<string> {
  const { data, error } = await supabase.rpc('next_document_number', { p_type: type });
  if (error) throw error;
  return data as string;
}

/** Server-validated draft creation: header and lines commit together. */
export async function createSalesDocumentDraft(fields: {
  kind: 'order' | 'invoice'; customerId: string; issueDate?: string; dueDate?: string; notes?: string; quantityPolicy?: boolean;
  items: {variant_id: string; quantity: number; unit_price: number; discount_pct: number}[];
}): Promise<string> {
  const {data,error}=await supabase.rpc(fields.quantityPolicy?'create_erp_quantity_sales_draft':'create_erp_sales_document_draft',{
    p_kind: fields.kind,p_customer_id:fields.customerId,p_issue_date:fields.issueDate||null,
    p_due_date:fields.dueDate||null,p_notes:fields.notes||null,p_items:fields.items
  });
  if(error) throw error;
  return data as string;
}

// ── Phase 8: Sales Fulfillment RPCs ──────────────────────────

export async function createDnFromOrder(orderId: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_dn_from_order', { p_order_id: orderId });
  if (error) throw error;
  return data as string;
}

export async function confirmDeliveryPod(params: {
  dnId: string; receivedBy?: string; notes?: string;
}): Promise<void> {
  const { error } = await supabase.rpc('confirm_delivery_pod', {
    p_dn_id: params.dnId,
    p_received_by: params.receivedBy ?? null,
    p_pod_notes: params.notes ?? null,
  });
  if (error) throw error;
}

export async function cancelSalesOrder(orderId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_sales_order', {
    p_order_id: orderId,
    p_reason: reason,
  });
  if (error) throw error;
}

export async function closeSalesOrder(orderId: string): Promise<void> {
  const { error } = await supabase.rpc('close_sales_order', { p_order_id: orderId });
  if (error) throw error;
}

/** Fetch persisted printable lines and current payment balance, not editable form values. */
export async function fetchInvoicePrintData(id: string) {
  const [header,items,payments]=await Promise.all([
    supabase.from('sales_invoices').select('*, customers(id,name,name_ar)').eq('id',id).single(),
    supabase.from('sales_invoice_items').select('*').eq('invoice_id',id).order('sort_order'),
    supabase.from('payment_submissions').select('method,amount,currency,payment_date').eq('invoice_id',id).in('status',['approved','verified'])
  ]);
  if(header.error)throw header.error;
  if(items.error)throw items.error;
  return {
    invoice:header.data as import('../lib/invoicePrint').InvoicePrintData,
    lines:(items.data??[]) as import('../lib/invoicePrint').InvoicePrintLine[],
    payments:(payments.data??[]) as {method:string;amount:number;currency:string;payment_date:string}[],
  };
}
