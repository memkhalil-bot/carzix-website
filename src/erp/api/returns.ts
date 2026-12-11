import { supabase } from '../lib/supabase';

export type ReturnStatus = 'draft' | 'pending_approval' | 'approved' | 'inspected' | 'completed' | 'cancelled';
export type ReturnReason = 'defective' | 'wrong_item' | 'customer_changed_mind' | 'damaged_in_transit' | 'other';
export type ReturnDisposition = 'restock' | 'damaged' | 'rejected' | 'pending_inspection';

export interface SalesReturn {
  id: string;
  return_number: string;
  invoice_id: string;
  customer_id: string | null;
  customer_name: string;
  status: ReturnStatus;
  reason: ReturnReason;
  reason_notes: string | null;
  total_amount: number;
  credit_note_id: string | null;
  approved_by: string | null;
  approved_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  sales_invoices?: { invoice_number: string };
  credit_notes?: { cn_number: string } | null;
}

export interface SalesReturnItem {
  id: string;
  return_id: string;
  invoice_item_id: string | null;
  variant_id: string | null;
  description: string;
  quantity_returned: number;
  unit_price: number;
  line_total: number;
  disposition: ReturnDisposition;
  inspection_notes: string | null;
  sort_order: number;
}

export interface CreateReturnPayload {
  invoice_id: string;
  customer_id?: string;
  customer_name: string;
  reason: ReturnReason;
  reason_notes?: string;
  items: Array<{
    invoice_item_id?: string;
    variant_id?: string;
    description: string;
    quantity_returned: number;
    unit_price: number;
    line_total: number;
    disposition?: ReturnDisposition;
    inspection_notes?: string;
  }>;
}

export async function fetchReturns(): Promise<SalesReturn[]> {
  const { data, error } = await supabase
    .from('sales_returns')
    .select('*, sales_invoices(invoice_number), credit_notes(cn_number)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as SalesReturn[];
}

export async function fetchReturnItems(returnId: string): Promise<SalesReturnItem[]> {
  const { data, error } = await supabase
    .from('sales_return_items')
    .select('*')
    .eq('return_id', returnId)
    .order('sort_order');
  if (error) throw error;
  return (data ?? []) as SalesReturnItem[];
}

export async function createReturn(payload: CreateReturnPayload): Promise<string> {
  const totalAmount = payload.items.reduce((s, i) => s + i.line_total, 0);

  const { data: ret, error: retErr } = await supabase
    .from('sales_returns')
    .insert({
      invoice_id: payload.invoice_id,
      customer_id: payload.customer_id ?? null,
      customer_name: payload.customer_name,
      reason: payload.reason,
      reason_notes: payload.reason_notes ?? null,
      total_amount: totalAmount,
      status: 'draft',
    })
    .select('id')
    .single();
  if (retErr) throw retErr;

  const items = payload.items.map((it, idx) => ({
    return_id: ret.id,
    invoice_item_id: it.invoice_item_id ?? null,
    variant_id: it.variant_id ?? null,
    description: it.description,
    quantity_returned: it.quantity_returned,
    unit_price: it.unit_price,
    line_total: it.line_total,
    disposition: it.disposition ?? 'pending_inspection',
    inspection_notes: it.inspection_notes ?? null,
    sort_order: idx,
  }));

  const { error: itemErr } = await supabase.from('sales_return_items').insert(items);
  if (itemErr) throw itemErr;

  return ret.id;
}

export async function updateReturnStatus(
  returnId: string,
  status: ReturnStatus,
  extraFields?: Record<string, unknown>
): Promise<void> {
  const update: Record<string, unknown> = { status, ...extraFields };
  if (status === 'approved') {
    update.approved_at = new Date().toISOString();
  }
  const { error } = await supabase.from('sales_returns').update(update).eq('id', returnId);
  if (error) throw error;
}

export async function updateItemDisposition(
  itemId: string,
  disposition: ReturnDisposition,
  inspection_notes?: string
): Promise<void> {
  const { error } = await supabase
    .from('sales_return_items')
    .update({ disposition, inspection_notes: inspection_notes ?? null })
    .eq('id', itemId);
  if (error) throw error;
}

export async function processReturn(returnId: string): Promise<void> {
  const { error } = await supabase.rpc('process_sales_return', { p_return_id: returnId });
  if (error) throw error;
}
