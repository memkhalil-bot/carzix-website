import { supabase } from '../lib/supabase';

export interface SalesTarget {
  id: string;
  employee_id: string;
  period: 'monthly' | 'quarterly' | 'annual';
  period_start: string;
  period_end: string;
  target_qar: number;
  achieved_qar: number;
  notes: string | null;
  created_at: string;
  employees?: { full_name: string; full_name_ar: string | null };
}

export interface Commission {
  id: string;
  commission_number: string;
  employee_id: string;
  target_id: string | null;
  period_start: string;
  period_end: string;
  basis: 'revenue' | 'gross_profit' | 'units_sold';
  base_amount_qar: number;
  rate_pct: number;
  commission_qar: number;
  status: 'draft' | 'pending' | 'approved' | 'rejected' | 'cancelled';
  approved_at: string | null;
  paid_at: string | null;
  notes: string | null;
  created_at: string;
  employees?: { full_name: string; full_name_ar: string | null };
}

export async function fetchTargets(): Promise<SalesTarget[]> {
  const { data, error } = await supabase
    .from('sales_targets')
    .select('*, employees!sales_targets_employee_id_fkey(full_name, full_name_ar)')
    .order('period_start', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function createTarget(payload: {
  employee_id: string;
  period: string;
  period_start: string;
  period_end: string;
  target_qar: number;
  notes?: string;
}): Promise<string> {
  const { data, error } = await supabase
    .from('sales_targets')
    .insert(payload)
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function refreshTargetAchievement(targetId: string): Promise<void> {
  const { error } = await supabase.rpc('refresh_target_achievement', { p_target_id: targetId });
  if (error) throw error;
}

export async function fetchCommissions(): Promise<Commission[]> {
  const { data, error } = await supabase
    .from('commissions')
    .select('*, employees!commissions_employee_id_fkey(full_name, full_name_ar)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function calculateCommission(targetId: string, basis: string): Promise<string> {
  const { data, error } = await supabase.rpc('calculate_commission', {
    p_target_id: targetId,
    p_basis: basis,
  });
  if (error) throw error;
  return data as string;
}

export async function approveCommission(id: string): Promise<void> {
  const { error } = await supabase
    .from('commissions')
    .update({ status: 'approved', approved_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}
