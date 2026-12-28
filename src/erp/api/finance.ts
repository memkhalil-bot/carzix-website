import { supabase } from '../lib/supabase';
import type { Expense, CreditNote, JournalEntry, ChartAccount, CreditNoteReasonCode } from './types';

export async function fetchExpenseCategories() {
  const { data, error } = await supabase.from('expense_categories').select('*').order('name');
  if (error) throw error;
  return data ?? [];
}

export async function fetchExpense(id: string): Promise<Expense> {
  const { data, error } = await supabase
    .from('expenses')
    .select('*, expense_categories(id,name,name_ar), chart_of_accounts(id,code,name,name_ar), cost_centers(id,name,name_ar), suppliers(id,name,name_ar)')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as any;
}

export async function fetchExpenses(): Promise<Expense[]> {
  const { data, error } = await supabase
    .from('expenses')
    .select('*, expense_categories(id,name,name_ar), chart_of_accounts(id,code,name,name_ar), cost_centers(id,name,name_ar), suppliers(id,name,name_ar)')
    .order('expense_date', { ascending: false });
  if (error) throw error;
  return (data ?? []) as any;
}

export async function createExpense(fields: {
  category_id: string; amount: number; expense_date: string;
  description: string; receipt_url?: string; reference?: string;
  account_id?: string; cost_center_id?: string; supplier_id?: string;
}): Promise<Expense> {
  const { data: num } = await supabase.rpc('next_document_number', { p_type: 'EXP' });
  const { data, error } = await supabase
    .from('expenses')
    .insert({
      expense_number: num, category_id: fields.category_id,
      amount: fields.amount, amount_qar: fields.amount,
      description: fields.description,
      expense_date: fields.expense_date,
      receipt_url: fields.receipt_url ?? null,
      reference: fields.reference ?? null,
      account_id: fields.account_id ?? null,
      cost_center_id: fields.cost_center_id ?? null,
      supplier_id: fields.supplier_id ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function approveExpense(id: string): Promise<void> {
  const { error } = await supabase.from('expenses').update({ status: 'approved' }).eq('id', id);
  if (error) throw error;
}

export async function fetchCreditNotes(): Promise<CreditNote[]> {
  const { data, error } = await supabase
    .from('credit_notes')
    .select('*, customers(id,name,name_ar,customer_number)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as any;
}

export async function fetchCreditNote(id: string): Promise<CreditNote> {
  const { data, error } = await supabase
    .from('credit_notes')
    .select('*, customers(id,name,name_ar,customer_number)')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as any;
}

export async function createCreditNote(fields: {
  customer_id: string; customer_name: string;
  invoice_id?: string; reason_code: CreditNoteReasonCode;
  reason_detail?: string; total_amount: number;
  issue_date?: string;
}): Promise<CreditNote> {
  const { data: num } = await supabase.rpc('next_document_number', { p_type: 'CN' });
  const { data: cn, error } = await supabase
    .from('credit_notes')
    .insert({
      cn_number: num, customer_id: fields.customer_id,
      customer_name: fields.customer_name,
      invoice_id: fields.invoice_id ?? null,
      reason_code: fields.reason_code,
      reason_detail: fields.reason_detail ?? null,
      total_amount: fields.total_amount,
      issue_date: fields.issue_date ?? new Date().toISOString().slice(0, 10),
      status: 'confirmed',
    })
    .select()
    .single();
  if (error) throw error;
  return cn;
}

export async function applyCreditNote(params: { credit_note_id: string; invoice_id: string; amount: number }): Promise<void> {
  const { error } = await supabase.rpc('apply_credit_note', {
    p_cn_id: params.credit_note_id, p_invoice_id: params.invoice_id, p_amount: params.amount,
  });
  if (error) throw error;
}

export async function fetchJournalEntries(): Promise<JournalEntry[]> {
  const { data, error } = await supabase
    .from('journal_entries')
    .select('*, employees(full_name), journal_entry_lines(id,account_id,entry_id,debit_amount,credit_amount,description,chart_of_accounts(code,name,name_ar))')
    .order('entry_date', { ascending: false })
    .limit(100);
  if (error) throw error;
  return ((data ?? []) as any).map((e: any) => ({
    ...e,
    journal_lines: e.journal_entry_lines,
  }));
}

export async function fetchChartOfAccounts(): Promise<ChartAccount[]> {
  const { data, error } = await supabase
    .from('chart_of_accounts')
    .select('id, code, name, name_ar, account_type, parent_id, is_control, is_active')
    .order('code');
  if (error) throw error;
  return (data ?? []) as any;
}
