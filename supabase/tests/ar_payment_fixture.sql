-- Disposable AR workflow fixture follows existing isolated contract tests.
ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'cheque';
ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'credit';
ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'other';
CREATE TYPE public.currency_code AS ENUM ('QAR','USD');
CREATE SEQUENCE public.payment_submission_seq;
CREATE TABLE public.payment_submissions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),reference_number text UNIQUE,invoice_id uuid REFERENCES public.sales_invoices,si_id uuid,amount numeric,currency currency_code,exchange_rate numeric,method public.payment_method,payment_date date,bank_reference text,evidence_url text,notes text,status text DEFAULT 'pending',submitted_by uuid,verified_by uuid,verified_at timestamptz,verification_note text,approved_by uuid,approved_at timestamptz,rejection_reason text,posted_payment_id uuid,posted_supplier_payment_id uuid,created_at timestamptz DEFAULT now());
CREATE TABLE public.sales_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),idempotency_key text UNIQUE NOT NULL,invoice_id uuid REFERENCES public.sales_invoices,amount numeric,currency currency_code,method public.payment_method,payment_date date,reference text,evidence_url text,notes text,posted_by uuid,created_at timestamptz DEFAULT now());
CREATE FUNCTION public.record_supplier_payment(text,uuid,numeric,public.currency_code,numeric,public.payment_method,date,text,text,text) RETURNS uuid LANGUAGE sql AS $$SELECT gen_random_uuid()$$;

CREATE OR REPLACE FUNCTION public.approve_payment_submission(p_submission_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_sub     record;
  v_pay_id  uuid;
  v_idem    text;
BEGIN
  IF NOT erp_has_permission('finance', 'approve') THEN
    RAISE EXCEPTION 'Permission denied: finance.approve required';
  END IF;

  SELECT * INTO v_sub
  FROM payment_submissions
  WHERE id = p_submission_id AND status = 'verified';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Submission % not found or not verified', p_submission_id;
  END IF;

  v_idem := 'sub-' || p_submission_id::text;

  IF v_sub.invoice_id IS NOT NULL THEN
    -- Post AR payment
    v_pay_id := record_payment(
      v_idem, v_sub.invoice_id, v_sub.amount, v_sub.method,
      v_sub.payment_date, v_sub.bank_reference, v_sub.evidence_url, v_sub.notes
    );

    UPDATE payment_submissions
    SET status = 'approved', approved_by = erp_my_employee(), approved_at = now(),
        posted_payment_id = v_pay_id
    WHERE id = p_submission_id;

  ELSIF v_sub.si_id IS NOT NULL THEN
    -- Post AP payment
    v_pay_id := record_supplier_payment(
      v_idem, v_sub.si_id, v_sub.amount, v_sub.currency,
      v_sub.exchange_rate, v_sub.method,
      v_sub.payment_date, v_sub.bank_reference, v_sub.evidence_url, v_sub.notes
    );

    UPDATE payment_submissions
    SET status = 'approved', approved_by = erp_my_employee(), approved_at = now(),
        posted_supplier_payment_id = v_pay_id
    WHERE id = p_submission_id;
  END IF;

  RETURN v_pay_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.record_payment(p_idempotency_key text, p_invoice_id uuid, p_amount numeric, p_method payment_method, p_payment_date date DEFAULT CURRENT_DATE, p_reference text DEFAULT NULL::text, p_evidence_url text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_payment_id  uuid;
  v_total       numeric;
  v_new_paid    numeric;
BEGIN
  IF NOT erp_has_permission('finance', 'create') THEN
    RAISE EXCEPTION 'Permission denied: finance.create required';
  END IF;

  -- idempotency: return existing payment if key already used
  SELECT id INTO v_payment_id
  FROM sales_payments WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN v_payment_id; END IF;

  -- validate invoice
  SELECT total_amount INTO v_total
  FROM sales_invoices WHERE id = p_invoice_id AND status = 'confirmed';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice % not found or not confirmed', p_invoice_id;
  END IF;

  INSERT INTO sales_payments (
    idempotency_key, invoice_id, amount, currency, method,
    payment_date, reference, evidence_url, notes, posted_by
  ) VALUES (
    p_idempotency_key, p_invoice_id, p_amount, 'QAR', p_method,
    p_payment_date, p_reference, p_evidence_url, p_notes, erp_my_employee()
  ) RETURNING id INTO v_payment_id;

  -- update invoice amount_paid with bypass
  SET LOCAL app.bypass_financial_guard = 'true';
  UPDATE sales_invoices
  SET amount_paid = amount_paid + p_amount
  WHERE id = p_invoice_id;

  RETURN v_payment_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.submit_payment(p_amount numeric, p_method payment_method, p_invoice_id uuid DEFAULT NULL::uuid, p_si_id uuid DEFAULT NULL::uuid, p_currency currency_code DEFAULT 'QAR'::currency_code, p_exchange_rate numeric DEFAULT 1.0, p_payment_date date DEFAULT CURRENT_DATE, p_bank_reference text DEFAULT NULL::text, p_evidence_url text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_sub_id  uuid;
  v_ref     text;
  v_seq     bigint;
BEGIN
  IF p_invoice_id IS NULL AND p_si_id IS NULL THEN
    RAISE EXCEPTION 'Either invoice_id or si_id must be provided';
  END IF;
  IF p_invoice_id IS NOT NULL AND p_si_id IS NOT NULL THEN
    RAISE EXCEPTION 'Only one of invoice_id or si_id may be provided';
  END IF;

  IF p_invoice_id IS NOT NULL AND NOT erp_has_permission('sales', 'create') THEN
    RAISE EXCEPTION 'Permission denied: sales.create required';
  END IF;
  IF p_si_id IS NOT NULL AND NOT erp_has_permission('procurement', 'create') THEN
    RAISE EXCEPTION 'Permission denied: procurement.create required';
  END IF;

  SELECT nextval('payment_submission_seq') INTO v_seq;
  v_ref := 'PAY-SUB-' || to_char(CURRENT_DATE, 'YYYY') || '-' || lpad(v_seq::text, 5, '0');

  INSERT INTO payment_submissions (
    reference_number, invoice_id, si_id,
    amount, currency, exchange_rate, method,
    payment_date, bank_reference, evidence_url, notes,
    submitted_by
  ) VALUES (
    v_ref, p_invoice_id, p_si_id,
    p_amount, p_currency, p_exchange_rate, p_method,
    p_payment_date, p_bank_reference, p_evidence_url, p_notes,
    erp_my_employee()
  ) RETURNING id INTO v_sub_id;

  RETURN v_sub_id;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.verify_payment_submission(p_submission_id uuid, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  IF NOT erp_has_permission('finance', 'edit') THEN
    RAISE EXCEPTION 'Permission denied: finance.edit required';
  END IF;

  UPDATE payment_submissions
  SET status            = 'verified',
      verified_by       = erp_my_employee(),
      verified_at       = now(),
      verification_note = p_note
  WHERE id = p_submission_id AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment submission % not found or not in pending status', p_submission_id;
  END IF;
END;
$function$
;
