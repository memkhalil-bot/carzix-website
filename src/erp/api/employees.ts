import { supabase } from '../lib/supabase';

export async function fetchPermissionCatalog(): Promise<string[]> {
  const {data,error} = await supabase.from('permissions').select('resource,action').order('resource').order('action');
  if (error) throw error;
  return (data ?? []).map(p => `${p.resource}.${p.action}`);
}

export async function fetchPermissionOverrides(employeeId?: string) {
  let q = supabase.from('employee_permission_overrides').select('*').order('resource');
  if (employeeId) q = q.eq('employee_id', employeeId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((r: any) => ({
    ...r,
    permission_key: `${r.resource}.${r.action}`,
    is_granted: r.granted,
  }));
}

export async function upsertPermissionOverride(override: {
  employee_id: string; permission_key: string; is_granted: boolean;
}) {
  const [resource, ...rest] = override.permission_key.split('.');
  const action = rest.join('.') || '*';
  const { data, error } = await supabase
    .from('employee_permission_overrides')
    .upsert({ employee_id: override.employee_id, resource, action, granted: override.is_granted }, { onConflict: 'employee_id,resource,action' })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deletePermissionOverride(employeeId: string, permissionKey: string): Promise<void> {
  const [resource, ...rest] = permissionKey.split('.');
  const action = rest.join('.') || '*';
  const { error } = await supabase
    .from('employee_permission_overrides')
    .delete()
    .eq('employee_id', employeeId)
    .eq('resource', resource)
    .eq('action', action).select('id').single();
  if (error) throw error;
}

export async function fetchFinancialLimits(employeeId?: string) {
  let q = supabase.from('employee_financial_limits').select('*').order('category');
  if (employeeId) q = q.eq('employee_id', employeeId);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export async function upsertFinancialLimit(limit: {
  employee_id: string; category: string; max_amount_qar: number; requires_approval_above?: number | null;
}) {
  const { data, error } = await supabase
    .from('employee_financial_limits')
    .upsert({ employee_id: limit.employee_id, category: limit.category, max_amount_qar: limit.max_amount_qar, requires_approval_above: limit.requires_approval_above ?? null }, { onConflict: 'employee_id,category' })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteFinancialLimit(employeeId: string, category: string): Promise<void> {
  const { error } = await supabase
    .from('employee_financial_limits')
    .delete()
    .eq('employee_id', employeeId)
    .eq('category', category);
  if (error) throw error;
}

export async function fetchApprovalEscalations() {
  const { data, error } = await supabase.from('approval_escalations').select('*').order('approval_category').order('min_amount_qar');
  if (error) throw error;
  return data ?? [];
}

export async function fetchAllEmployees() {
  const { data, error } = await supabase
    .from('employees')
    .select('id,full_name,full_name_ar,email,job_title,status,employee_roles!employee_roles_employee_id_fkey(roles(name))')
    .order('full_name');
  if (error) throw error;
  return (data ?? []).map((e: any) => ({
    ...e,
    roles: (e.employee_roles ?? []).map((r: any) => r.roles?.name).filter(Boolean),
  }));
}
