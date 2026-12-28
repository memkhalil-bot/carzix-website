import { supabase } from '../lib/supabase';
import type { PaymentSubmission, PaymentMethod, CurrencyCode } from './types';

export async function fetchPaymentSubmission(id: string): Promise<PaymentSubmission> {
  const { data, error } = await supabase
    .from('payment_submissions')
    .select('*, sales_invoices(invoice_number,customers(name,name_ar)), supplier_invoices(invoice_number,suppliers(name,name_ar))')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as any;
}

export async function fetchPaymentSubmissions(): Promise<PaymentSubmission[]> {
  const { data, error } = await supabase
    .from('payment_submissions')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function submitPayment(params: {
  amount: number; method: PaymentMethod;
  invoice_id?: string; si_id?: string;
  currency?: CurrencyCode; exchange_rate?: number;
  payment_date: string; bank_reference?: string;
  evidence_url?: string; notes?: string;
  idempotency_key?: string;
  bank_name?: string; cheque_date?: string; payment_rail?: 'fawran' | 'standard';
}): Promise<string> {
  if (params.invoice_id && !params.si_id) {
    const {data,error}=await supabase.rpc('submit_erp_sales_payment',{p_request_id:params.idempotency_key,p_invoice_id:params.invoice_id,p_amount:params.amount,p_method:params.method,p_payment_date:params.payment_date,p_reference:params.bank_reference??null,p_bank_name:params.bank_name??null,p_cheque_date:params.cheque_date??null,p_rail:params.payment_rail??'standard',p_notes:params.notes??null});
    if(error)throw error;
    return data as string;
  }
  const { data, error } = await supabase.rpc('submit_payment', {
    p_amount: params.amount,
    p_method: params.method,
    p_invoice_id: params.invoice_id ?? null,
    p_si_id: params.si_id ?? null,
    p_currency: params.currency ?? 'QAR',
    p_exchange_rate: params.exchange_rate ?? 1.0,
    p_payment_date: params.payment_date,
    p_bank_reference: params.bank_reference ?? null,
    p_evidence_url: params.evidence_url ?? null,
    p_notes: params.notes ?? null,
  });
  if (error) throw error;
  return data as string;
}

export async function verifyPaymentSubmission(submissionId: string, note?: string): Promise<void> {
  const { error } = await supabase.rpc('verify_payment_submission', {
    p_submission_id: submissionId,
    p_note: note ?? null,
  });
  if (error) throw error;
}

export async function approvePaymentSubmission(submissionId: string, _note?: string): Promise<void> {
  const { error } = await supabase.rpc('approve_payment_submission', {
    p_submission_id: submissionId,
  });
  if (error) throw error;
}

export async function rejectSalesPaymentSubmission(id:string,reason:string):Promise<void>{
 const {error}=await supabase.rpc('reject_erp_sales_payment',{p_submission_id:id,p_reason:reason});if(error)throw error;
}
