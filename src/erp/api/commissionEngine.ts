import { supabase } from '../lib/supabase';

export interface CommissionRule {
  id: string;
  name: string;
  name_ar: string | null;
  type: 'percentage' | 'tiered';
  base: 'gross_revenue' | 'net_revenue';
  rate_pct: number;
  tiers: TierBand[] | null;
  period_type: 'monthly' | 'quarterly' | 'annual';
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface TierBand {
  min_threshold: number;
  max_threshold: number | null;
  rate_pct: number;
}

export interface CommissionPeriod {
  id: string;
  label: string;
  start_date: string;
  end_date: string;
  status: 'open' | 'calculating' | 'pending_approval' | 'approved' | 'paid';
  total_base_qar: number | null;
  total_commission_qar: number | null;
  calculated_at: string | null;
  approved_by: string | null;
  approved_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  approver?: { full_name: string; full_name_ar: string | null } | null;
}

export interface CommissionEarning {
  id: string;
  rep_id: string;
  period_id: string;
  rule_id: string | null;
  base_amount: number;
  commission_amount: number;
  status: 'draft' | 'pending_approval' | 'approved' | 'paid';
  approved_by: string | null;
  approved_at: string | null;
  paid_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  rep?: { full_name: string; full_name_ar: string | null } | null;
  rule?: { name: string; name_ar: string | null } | null;
}

export interface CommissionLineItem {
  id: string;
  earning_id: string;
  invoice_id: string | null;
  invoice_amount: number;
  commission_amount: number;
  is_reversal: boolean;
  created_at: string;
  invoice?: { invoice_number: string; invoice_date: string } | null;
}

// ── Rules ────────────────────────────────────────────────────────────────────

export async function fetchCommissionRules(): Promise<CommissionRule[]> {
  const { data, error } = await supabase
    .from('commission_rules')
    .select('*')
    .order('name');
  if (error) throw error;
  return data ?? [];
}

export async function upsertCommissionRule(
  rule: Partial<CommissionRule> & { name: string; type: CommissionRule['type']; base: CommissionRule['base'] }
): Promise<string> {
  const payload = {
    name: rule.name,
    name_ar: rule.name_ar ?? null,
    type: rule.type,
    base: rule.base,
    rate_pct: rule.rate_pct ?? 0,
    tiers: rule.tiers ?? null,
    period_type: rule.period_type ?? 'monthly',
    is_active: rule.is_active ?? true,
    notes: rule.notes ?? null,
  };

  if (rule.id) {
    const { error } = await supabase
      .from('commission_rules')
      .update(payload)
      .eq('id', rule.id);
    if (error) throw error;
    return rule.id;
  }

  const { data, error } = await supabase
    .from('commission_rules')
    .insert(payload)
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function toggleCommissionRule(id: string, isActive: boolean): Promise<void> {
  const { error } = await supabase
    .from('commission_rules')
    .update({ is_active: isActive })
    .eq('id', id);
  if (error) throw error;
}

// ── Periods ───────────────────────────────────────────────────────────────────

export async function fetchCommissionPeriods(): Promise<CommissionPeriod[]> {
  const { data, error } = await supabase
    .from('commission_periods')
    .select('*, approver:employees!commission_periods_approved_by_fkey(full_name, full_name_ar)')
    .order('start_date', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function createCommissionPeriod(payload: {
  label: string;
  start_date: string;
  end_date: string;
  notes?: string;
}): Promise<string> {
  const { data, error } = await supabase
    .from('commission_periods')
    .insert(payload)
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function calculatePeriodCommissions(periodId: string, ruleId: string): Promise<number> {
  const { data, error } = await supabase.rpc('calculate_period_commissions', {
    p_period_id: periodId,
    p_rule_id: ruleId,
  });
  if (error) throw error;
  return data as number;
}

export async function approveCommissionPeriod(periodId: string): Promise<void> {
  const { error } = await supabase.rpc('approve_commission_period', {
    p_period_id: periodId,
  });
  if (error) throw error;
}

export async function markPeriodPaid(periodId: string): Promise<void> {
  const { error } = await supabase
    .from('commission_periods')
    .update({ status: 'paid', updated_at: new Date().toISOString() })
    .eq('id', periodId)
    .eq('status', 'approved');
  if (error) throw error;
}

// ── Earnings ──────────────────────────────────────────────────────────────────

export async function fetchEarnings(periodId: string): Promise<CommissionEarning[]> {
  const { data, error } = await supabase
    .from('commission_earnings')
    .select(`
      *,
      rep:employees!commission_earnings_rep_id_fkey(full_name, full_name_ar),
      rule:commission_rules!commission_earnings_rule_id_fkey(name, name_ar)
    `)
    .eq('period_id', periodId)
    .order('commission_amount', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function fetchLineItems(earningId: string): Promise<CommissionLineItem[]> {
  const { data, error } = await supabase
    .from('commission_line_items')
    .select(`
      *,
      invoice:sales_invoices!commission_line_items_invoice_id_fkey(invoice_number, invoice_date)
    `)
    .eq('earning_id', earningId)
    .order('created_at');
  if (error) throw error;
  return data ?? [];
}
