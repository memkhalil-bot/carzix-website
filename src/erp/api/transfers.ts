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

export async function createTransfer(payload: CreateTransferPayload): Promise<void> {
  const { error } = await supabase.rpc('erp_create_warehouse_transfer', {
    p_from: payload.from_warehouse_id, p_to: payload.to_warehouse_id,
    p_notes:payload.notes??null, p_items:payload.items,
  });
  if(error)throw error;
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
  if (!receivedItems.length) throw new Error('TRANSFER_NO_ITEMS');
  const { data, error } = await supabase.from('warehouse_transfers').update({status:'received'}).eq('id',id).eq('status','in_transit').select('id').single();
  if(error || !data) throw error ?? new Error('TRANSFER_NOT_RECEIVED');
}
export async function deleteDraftTransfer(id:string):Promise<void>{
  const {data,error}=await supabase.from('warehouse_transfers').delete().eq('id',id).eq('status','draft').select('id').single();
  if(error||!data)throw error??new Error('TRANSFER_NOT_DRAFT');
}

export async function cancelTransfer(id: string): Promise<void> {
  const { error } = await supabase
    .from('warehouse_transfers')
    .update({ status: 'cancelled' })
    .eq('id', id)
    .in('status', ['draft', 'pending_approval']);
  if (error) throw error;
}
