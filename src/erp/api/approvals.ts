import { supabase } from '../lib/supabase';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired';

export interface ApprovalRule {
  id: string;
  module: string;
  action_type: string;
  label: string;
  label_ar: string;
  condition_key: string | null;
  min_threshold: number | null;
  max_threshold: number | null;
  required_role: string;
  is_active: boolean;
  priority: number;
  created_at: string;
}

export interface ApprovalRequest {
  id: string;
  rule_id: string | null;
  module: string;
  action_type: string;
  entity_type: string;
  entity_id: string;
  entity_number: string | null;
  requested_by: string;
  requested_at: string;
  request_note: string | null;
  metadata: Record<string, unknown>;
  status: ApprovalStatus;
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
  created_at: string;
  updated_at: string;
}

export async function fetchApprovalRules(): Promise<ApprovalRule[]> {
  const { data, error } = await supabase
    .from('approval_rules')
    .select('*')
    .eq('is_active', true)
    .order('module')
    .order('priority');
  if (error) throw error;
  return (data ?? []) as ApprovalRule[];
}

export async function fetchApprovalRequests(status?: ApprovalStatus): Promise<ApprovalRequest[]> {
  let query = supabase
    .from('approval_requests')
    .select('*')
    .order('requested_at', { ascending: false });
  if (status) query = query.eq('status', status);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as ApprovalRequest[];
}

export async function createApprovalRequest(req: {
  module: string;
  action_type: string;
  entity_type: string;
  entity_id: string;
  entity_number?: string;
  request_note?: string;
  metadata?: Record<string, unknown>;
  rule_id?: string;
}): Promise<ApprovalRequest> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');
  const { data, error } = await supabase
    .from('approval_requests')
    .insert({
      ...req,
      requested_by: user.id,
      metadata: req.metadata ?? {},
    })
    .select()
    .single();
  if (error) throw error;
  return data as ApprovalRequest;
}

export async function decideApprovalRequest(
  id: string,
  decision: 'approved' | 'rejected',
  note?: string,
): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');
  const { error } = await supabase
    .from('approval_requests')
    .update({
      status: decision,
      decided_by: user.id,
      decided_at: new Date().toISOString(),
      decision_note: note ?? null,
    })
    .eq('id', id)
    .eq('status', 'pending');
  if (error) throw error;
}

export async function cancelApprovalRequest(id: string): Promise<void> {
  const { error } = await supabase
    .from('approval_requests')
    .update({ status: 'cancelled' })
    .eq('id', id)
    .eq('status', 'pending');
  if (error) throw error;
}

export async function saveApprovalRule(rule: Partial<ApprovalRule> & { id?: string }): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (rule.id) {
    const { error } = await supabase.from('approval_rules').update(rule).eq('id', rule.id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from('approval_rules').insert({ ...rule, created_by: user?.id });
    if (error) throw error;
  }
}

export async function logActivity(params: {
  action: string;
  entity_type: string;
  entity_id: string;
  description?: string;
  old_values?: Record<string, unknown>;
  new_values?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  const { error } = await supabase.from('activity_log').insert({
    admin_user_id: user?.id ?? null,
    admin_email: user?.email ?? null,
    action: params.action,
    entity_type: params.entity_type,
    entity_id: params.entity_id,
    description: params.description ?? null,
    old_values: params.old_values ?? null,
    new_values: params.new_values ?? null,
    metadata: params.metadata ?? {},
  });
  if (error) console.error('Activity log error:', error);
}

export async function fetchActivityLog(params?: {
  entity_type?: string;
  entity_id?: string;
  limit?: number;
}): Promise<{
  id: string;
  admin_user_id: string | null;
  admin_email: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  description: string | null;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  metadata: Record<string, unknown>;
  created_at: string;
}[]> {
  let query = supabase
    .from('activity_log')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(params?.limit ?? 200);
  if (params?.entity_type) query = query.eq('entity_type', params.entity_type);
  if (params?.entity_id)   query = query.eq('entity_id', params.entity_id);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as never;
}
