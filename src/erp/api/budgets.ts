import { supabase } from '../lib/supabase';

export interface CostCenter {
  id: string;
  code: string;
  name: string;
  name_ar: string | null;
  parent_id: string | null;
  is_active: boolean;
  notes: string | null;
}

export interface BudgetPeriod {
  id: string;
  name: string;
  name_ar: string | null;
  fiscal_year: number;
  start_date: string;
  end_date: string;
  is_active: boolean;
}

export interface Budget {
  id: string;
  budget_number: string;
  name: string;
  name_ar: string | null;
  period_id: string;
  cost_center_id: string | null;
  status: 'draft' | 'approved' | 'closed';
  total_amount: number;
  notes: string | null;
  approved_at: string | null;
  created_at: string;
  budget_periods?: { name: string; fiscal_year: number };
  cost_centers?: { name: string; name_ar: string | null };
}

export interface BudgetLine {
  id: string;
  budget_id: string;
  account_id: string;
  account_code: string;
  account_name: string;
  jan: number; feb: number; mar: number; apr: number;
  may: number; jun: number; jul: number; aug: number;
  sep: number; oct: number; nov: number; dec: number;
  annual_amount: number;
  notes: string | null;
}

export interface BudgetVsActual {
  line_id: string;
  budget_id: string;
  budget_number: string;
  budget_name: string;
  budget_status: string;
  fiscal_year: number;
  account_code: string;
  account_name: string;
  budgeted: number;
  actual: number;
  remaining: number;
  cost_center_name: string | null;
}

export interface ChartAccount {
  id: string;
  code: string;
  name: string;
  name_ar: string | null;
  account_type: string;
}

// Cost Centers
export async function fetchCostCenters(): Promise<CostCenter[]> {
  const { data, error } = await supabase
    .from('cost_centers')
    .select('*')
    .order('code');
  if (error) throw error;
  return data ?? [];
}

export async function createCostCenter(fields: Omit<CostCenter, 'id'>): Promise<CostCenter> {
  const { data, error } = await supabase
    .from('cost_centers')
    .insert(fields)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateCostCenter(id: string, fields: Partial<CostCenter>): Promise<void> {
  const { error } = await supabase.from('cost_centers').update(fields).eq('id', id);
  if (error) throw error;
}

// Budget Periods
export async function fetchBudgetPeriods(): Promise<BudgetPeriod[]> {
  const { data, error } = await supabase
    .from('budget_periods')
    .select('*')
    .order('fiscal_year', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function createBudgetPeriod(fields: Omit<BudgetPeriod, 'id'>): Promise<BudgetPeriod> {
  const { data, error } = await supabase
    .from('budget_periods')
    .insert(fields)
    .select()
    .single();
  if (error) throw error;
  return data;
}

// Budgets
export async function fetchBudgets(): Promise<Budget[]> {
  const { data, error } = await supabase
    .from('budgets')
    .select('*, budget_periods(name,fiscal_year), cost_centers(name,name_ar)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Budget[];
}

export async function createBudget(fields: {
  name: string;
  name_ar?: string;
  period_id: string;
  cost_center_id?: string;
  notes?: string;
}): Promise<Budget> {
  const { data: num } = await supabase.rpc('next_budget_number');
  const { data, error } = await supabase
    .from('budgets')
    .insert({
      budget_number: num,
      name: fields.name,
      name_ar: fields.name_ar || null,
      period_id: fields.period_id,
      cost_center_id: fields.cost_center_id || null,
      notes: fields.notes || null,
    })
    .select('*, budget_periods(name,fiscal_year), cost_centers(name,name_ar)')
    .single();
  if (error) throw error;
  return data as Budget;
}

export async function updateBudget(id: string, fields: Partial<Budget>): Promise<void> {
  const { error } = await supabase.from('budgets').update(fields).eq('id', id);
  if (error) throw error;
}

export async function approveBudget(budgetId: string): Promise<void> {
  const { error } = await supabase.rpc('approve_budget', { p_budget_id: budgetId });
  if (error) throw error;
}

// Budget Lines
export async function fetchBudgetLines(budgetId: string): Promise<BudgetLine[]> {
  const { data, error } = await supabase
    .from('budget_lines')
    .select('*')
    .eq('budget_id', budgetId)
    .order('account_code');
  if (error) throw error;
  return data ?? [];
}

export async function upsertBudgetLine(line: Omit<BudgetLine, 'id' | 'annual_amount'>): Promise<BudgetLine> {
  const { data, error } = await supabase
    .from('budget_lines')
    .upsert(line, { onConflict: 'budget_id,account_id' })
    .select()
    .single();
  if (error) throw error;
  await supabase.rpc('sync_budget_total', { p_budget_id: line.budget_id });
  return data;
}

export async function deleteBudgetLine(id: string, budgetId: string): Promise<void> {
  const { error } = await supabase.from('budget_lines').delete().eq('id', id);
  if (error) throw error;
  await supabase.rpc('sync_budget_total', { p_budget_id: budgetId });
}

// Budget vs Actual
export async function fetchBudgetVsActual(budgetId: string): Promise<BudgetVsActual[]> {
  const { data, error } = await supabase
    .from('vw_budget_vs_actual')
    .select('*')
    .eq('budget_id', budgetId)
    .order('account_code');
  if (error) throw error;
  return data ?? [];
}

export async function fetchAllBudgetVsActual(): Promise<BudgetVsActual[]> {
  const { data, error } = await supabase
    .from('vw_budget_vs_actual')
    .select('*')
    .eq('budget_status', 'approved')
    .order('budget_number');
  if (error) throw error;
  return data ?? [];
}

// Chart of Accounts for budget line picker
export async function fetchAccountsForBudget(): Promise<ChartAccount[]> {
  const { data, error } = await supabase
    .from('chart_of_accounts')
    .select('id, code, name, name_ar, account_type')
    .in('account_type', ['expense', 'revenue', 'income'])
    .eq('is_active', true)
    .order('code');
  if (error) throw error;
  return data ?? [];
}
