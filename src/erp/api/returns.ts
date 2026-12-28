import { supabase } from '../lib/supabase';

export type ReturnStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'in_transit'
  | 'inspected'
  | 'completed'
  | 'cancelled';

export type ReturnReason =
  | 'defective'
  | 'wrong_item'
  | 'customer_changed_mind'
  | 'damaged_in_transit'
  | 'other';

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
  received_at: string | null;
  received_by: string | null;
  receiving_notes: string | null;
  warehouse_id: string | null;
  inspected_by: string | null;
  inspected_at: string | null;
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
  condition_on_return: string | null;
  quantity_accepted: number | null;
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

export interface InspectItemPayload {
  id: string;
  disposition: ReturnDisposition;
  condition_on_return: string;
  quantity_accepted: number;
  inspection_notes: string;
}

export async function fetchReturns(statusFilter?: ReturnStatus): Promise<SalesReturn[]> {
  let q = supabase
    .from('sales_returns')
    .select('*, sales_invoices(invoice_number), credit_notes(cn_number)')
    .order('created_at', { ascending: false });
  if (statusFilter) q = q.eq('status', statusFilter);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as SalesReturn[];
}

export async function fetchReturn(id: string): Promise<SalesReturn> {
  const { data, error } = await supabase
    .from('sales_returns')
    .select('*, sales_invoices(invoice_number), credit_notes(cn_number)')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as SalesReturn;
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
      invoice_id:   payload.invoice_id,
      customer_id:  payload.customer_id ?? null,
      customer_name: payload.customer_name,
      reason:       payload.reason,
      reason_notes: payload.reason_notes ?? null,
      total_amount: totalAmount,
      status:       'draft',
    })
    .select('id')
    .single();
  if (retErr) throw retErr;

  const items = payload.items.map((it, idx) => ({
    return_id:        ret.id,
    invoice_item_id:  it.invoice_item_id ?? null,
    variant_id:       it.variant_id ?? null,
    description:      it.description,
    quantity_returned: it.quantity_returned,
    unit_price:       it.unit_price,
    line_total:       it.line_total,
    disposition:      it.disposition ?? 'pending_inspection',
    inspection_notes: it.inspection_notes ?? null,
    sort_order:       idx,
  }));

  const { error: itemErr } = await supabase.from('sales_return_items').insert(items);
  if (itemErr) throw itemErr;

  return ret.id;
}

export async function submitReturnForApproval(returnId: string): Promise<void> {
  const { error } = await supabase.rpc('submit_return_for_approval', { p_return_id: returnId });
  if (error) throw error;
}

export async function approveReturn(returnId: string): Promise<void> {
  const { error } = await supabase.rpc('approve_sales_return', { p_return_id: returnId });
  if (error) throw error;
}

export async function receiveReturn(
  returnId: string,
  notes: string,
  warehouseId?: string
): Promise<void> {
  const { error } = await supabase.rpc('receive_sales_return', {
    p_return_id:   returnId,
    p_notes:       notes || null,
    p_warehouse_id: warehouseId ?? null,
  });
  if (error) throw error;
}

export async function inspectReturn(
  returnId: string,
  items: InspectItemPayload[]
): Promise<void> {
  const { error } = await supabase.rpc('inspect_sales_return', {
    p_return_id: returnId,
    p_items:     items,
  });
  if (error) throw error;
}

export async function processReturn(returnId: string): Promise<void> {
  const { error } = await supabase.rpc('process_sales_return', { p_return_id: returnId });
  if (error) throw error;
}

export async function cancelReturn(returnId: string): Promise<void> {
  const { error } = await supabase
    .from('sales_returns')
    .update({ status: 'cancelled', updated_at: new Date().toISOString() })
    .eq('id', returnId)
    .in('status', ['draft', 'pending_approval']);
  if (error) throw error;
}
