import { supabase } from '../lib/supabase';
import type { PaymentSubmission, PaymentMethod, CurrencyCode } from './types';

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
}): Promise<string> {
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

export async function approvePaymentSubmission(submissionId: string, note?: string): Promise<void> {
  const { error } = await supabase.rpc('approve_payment_submission', {
    p_submission_id: submissionId,
    p_note: note ?? null,
  });
  if (error) throw error;
}
