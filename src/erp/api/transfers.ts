import { supabase } from '../lib/supabase';

export type TransferStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'in_transit'
  | 'received'
  | 'cancelled';

export interface TransferItem {
  id: string;
  transfer_id: string;
  variant_id: string;
  quantity_requested: number;
  quantity_received: number | null;
  notes: string | null;
  created_at: string;
  product_variants?: {
    id: string;
    sku: string;
    size: string | null;
    products: { name: string; name_ar: string | null };
  };
}

export interface WarehouseTransfer {
  id: string;
  transfer_number: string;
  from_warehouse_id: string;
  to_warehouse_id: string;
  status: TransferStatus;
  notes: string | null;
  approval_request_id: string | null;
  created_by: string;
  approved_by: string | null;
  approved_at: string | null;
  received_by: string | null;
  received_at: string | null;
  created_at: string;
  updated_at: string;
  from_warehouse?: { id: string; name: string };
  to_warehouse?: { id: string; name: string };
  warehouse_transfer_items?: TransferItem[];
}

export interface CreateTransferPayload {
  from_warehouse_id: string;
  to_warehouse_id: string;
  notes?: string;
  items: { variant_id: string; quantity_requested: number; notes?: string }[];
}

export async function fetchTransfers(status?: TransferStatus): Promise<WarehouseTransfer[]> {
  let q = supabase
    .from('warehouse_transfers')
    .select(`
      *,
      from_warehouse:warehouses!from_warehouse_id(id,name),
      to_warehouse:warehouses!to_warehouse_id(id,name),
      warehouse_transfer_items(
        id, transfer_id, variant_id, quantity_requested, quantity_received, notes, created_at,
        product_variants(id, sku, size, products(name, name_ar))
      )
    `)
    .order('created_at', { ascending: false });

  if (status) q = q.eq('status', status);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as WarehouseTransfer[];
}

export async function createTransfer(payload: CreateTransferPayload): Promise<WarehouseTransfer> {
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) throw new Error('Not authenticated');

  const { data: numData, error: numErr } = await supabase
    .rpc('next_document_number', { p_type: 'WT' });
  if (numErr) throw numErr;

  const { data: transfer, error: tErr } = await supabase
    .from('warehouse_transfers')
    .insert({
      transfer_number: numData as string,
      from_warehouse_id: payload.from_warehouse_id,
      to_warehouse_id: payload.to_warehouse_id,
      notes: payload.notes || null,
      status: 'draft',
      created_by: user.user.id,
    })
    .select()
    .single();
  if (tErr) throw tErr;

  const items = payload.items.map(item => ({
    transfer_id: transfer.id,
    variant_id: item.variant_id,
    quantity_requested: item.quantity_requested,
    notes: item.notes || null,
  }));

  const { error: iErr } = await supabase.from('warehouse_transfer_items').insert(items);
  if (iErr) throw iErr;

  return transfer as WarehouseTransfer;
}

export async function submitTransferForApproval(id: string): Promise<void> {
  const { error } = await supabase
    .from('warehouse_transfers')
    .update({ status: 'pending_approval' })
    .eq('id', id)
    .eq('status', 'draft');
  if (error) throw error;
}

export async function approveTransfer(id: string): Promise<void> {
  const { data: user } = await supabase.auth.getUser();
  const { error } = await supabase
    .from('warehouse_transfers')
    .update({
      status: 'approved',
      approved_by: user.user?.id,
      approved_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('status', 'pending_approval');
  if (error) throw error;
}

export async function markInTransit(id: string): Promise<void> {
  const { error } = await supabase
    .from('warehouse_transfers')
    .update({ status: 'in_transit' })
    .eq('id', id)
    .eq('status', 'approved');
  if (error) throw error;
}

export async function receiveTransfer(
  id: string,
  receivedItems: { item_id: string; quantity_received: number }[],
): Promise<void> {
  const { data: user } = await supabase.auth.getUser();

  await Promise.all(
    receivedItems.map(item =>
      supabase
        .from('warehouse_transfer_items')
        .update({ quantity_received: item.quantity_received })
        .eq('id', item.item_id),
    ),
  );

  const { error } = await supabase
    .from('warehouse_transfers')
    .update({
      status: 'received',
      received_by: user.user?.id,
      received_at: new Date().toISOString(),
    })
    .eq('id', id)
    .in('status', ['in_transit', 'approved']);
  if (error) throw error;
}

export async function cancelTransfer(id: string): Promise<void> {
  const { error } = await supabase
    .from('warehouse_transfers')
    .update({ status: 'cancelled' })
    .eq('id', id)
    .in('status', ['draft', 'pending_approval']);
  if (error) throw error;
}
