import { supabase } from '../lib/supabase';

// ── Types ─────────────────────────────────────────────────────

export interface TrialBalanceLine {
  account_id: string;
  code: string;
  name: string;
  name_ar: string | null;
  account_type: string;
  total_debit: number;
  total_credit: number;
  balance: number;
}

export interface PLLine {
  section: string;
  account_code: string;
  account_name: string;
  account_name_ar: string | null;
  amount: number;
}

export interface BalanceSheetLine {
  section: string;
  account_code: string;
  account_name: string;
  account_name_ar: string | null;
  balance: number;
}

export interface CashFlowLine {
  entry_date: string;
  reference_type: string;
  description: string;
  cash_in: number;
  cash_out: number;
  running_balance: number;
}

export interface ARAgingRow {
  customer_id: string;
  customer_name: string;
  current_amt: number;
  days_1_30: number;
  days_31_60: number;
  days_61_90: number;
  days_over_90: number;
  total_due: number;
}

export interface APAgingRow {
  supplier_id: string;
  supplier_name: string;
  current_amt: number;
  days_1_30: number;
  days_31_60: number;
  days_61_90: number;
  days_over_90: number;
  total_due: number;
}

export interface GLLine {
  entry_date: string;
  entry_number: string;
  description: string;
  reference_type: string;
  debit: number;
  credit: number;
  balance: number;
}

export interface BankRecLine {
  entry_date: string;
  entry_number: string;
  description: string;
  reference_type: string;
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
}

export interface AccountOption {
  id: string;
  code: string;
  name: string;
  name_ar: string | null;
  account_type: string;
}

// ── API calls ─────────────────────────────────────────────────

export async function fetchTrialBalance(from: string, to: string): Promise<TrialBalanceLine[]> {
  const { data, error } = await supabase.rpc('erp_trial_balance', { p_from: from, p_to: to });
  if (error) throw error;
  return (data ?? []) as TrialBalanceLine[];
}

export async function fetchProfitLoss(from: string, to: string): Promise<PLLine[]> {
  const { data, error } = await supabase.rpc('erp_profit_loss', { p_from: from, p_to: to });
  if (error) throw error;
  return (data ?? []) as PLLine[];
}

export async function fetchBalanceSheet(asOf: string): Promise<BalanceSheetLine[]> {
  const { data, error } = await supabase.rpc('erp_balance_sheet', { p_as_of: asOf });
  if (error) throw error;
  return (data ?? []) as BalanceSheetLine[];
}

export async function fetchCashFlow(from: string, to: string): Promise<CashFlowLine[]> {
  const { data, error } = await supabase.rpc('erp_cash_flow', { p_from: from, p_to: to });
  if (error) throw error;
  return (data ?? []) as CashFlowLine[];
}

export async function fetchARAgeing(asOf: string): Promise<ARAgingRow[]> {
  const { data, error } = await supabase.rpc('erp_ar_aging', { p_as_of: asOf });
  if (error) throw error;
  return (data ?? []) as ARAgingRow[];
}

export async function fetchAPAgeing(asOf: string): Promise<APAgingRow[]> {
  const { data, error } = await supabase.rpc('erp_ap_aging', { p_as_of: asOf });
  if (error) throw error;
  return (data ?? []) as APAgingRow[];
}

export async function fetchGeneralLedger(
  accountId: string,
  from: string,
  to: string
): Promise<GLLine[]> {
  const { data, error } = await supabase.rpc('erp_general_ledger', {
    p_account_id: accountId,
    p_from: from,
    p_to: to,
  });
  if (error) throw error;
  return (data ?? []) as GLLine[];
}

export async function fetchBankReconciliation(from: string, to: string): Promise<BankRecLine[]> {
  const { data, error } = await supabase.rpc('erp_bank_reconciliation', {
    p_from: from,
    p_to: to,
  });
  if (error) throw error;
  return (data ?? []) as BankRecLine[];
}

export async function fetchChartOfAccountsOptions(): Promise<AccountOption[]> {
  const { data, error } = await supabase
    .from('chart_of_accounts')
    .select('id, code, name, name_ar, account_type')
    .eq('is_active', true)
    .order('code');
  if (error) throw error;
  return (data ?? []) as AccountOption[];
}
