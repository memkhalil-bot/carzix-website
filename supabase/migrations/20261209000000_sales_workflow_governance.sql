-- ════════════════════════════════════════════════════════════════════════════
-- CARZIX — Sales Workflow Governance & Payment Collection
-- Migration: 20261209000000_sales_workflow_governance.sql
--
-- Sections
--   1. is_admin_or_finance() helper (SECURITY DEFINER)
--   2. quotations — fix status CHECK to include all 11 workflow states
--   3. sales_invoices — add stock columns (idempotent); add status constraint
--   4. Payment sequence (PAY-YYYY-NNNN)
--   5. sales_invoice_installments
--   6. sales_invoice_payments
--   7. Legacy amount_paid backfill (idempotent)
--   8. Duplicate-conversion prevention index
--   9. Delete-request guard (RLS on product_requests)
--  10. record_invoice_payment() atomic RPC (SECURITY DEFINER)
-- ════════════════════════════════════════════════════════════════════════════

-- ─── 1. Role helper ──────────────────────────────────────────────────────────
-- user_roles must exist before this runs (created by earlier migration or here)
CREATE TABLE IF NOT EXISTS public.user_roles (
  id           UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id      UUID        NOT NULL,
  role         TEXT        NOT NULL DEFAULT 'admin',
  active       BOOLEAN     NOT NULL DEFAULT TRUE,
  display_name TEXT,
  created_at   TIMESTAMPTZ DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.is_admin_or_finance()
  RETURNS BOOLEAN
  LANGUAGE SQL STABLE SECURITY DEFINER
  SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role IN ('admin','finance')
      AND active = TRUE
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_admin_or_finance() FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.is_admin_or_finance() TO authenticated;

-- ─── 2. quotations — fix status CHECK (11 states) ───────────────────────────
-- The old constraint only had 6 states, blocking follow_up / revised /
-- approved / cancelled / converted transitions.
ALTER TABLE public.quotations
  DROP CONSTRAINT IF EXISTS quotations_status_check;

ALTER TABLE public.quotations
  ADD CONSTRAINT quotations_status_check
    CHECK (status = ANY (ARRAY[
      'draft','generated','sent',
      'follow_up','revised',
      'approved','accepted',
      'rejected','cancelled','converted','expired'
    ]));

-- ─── 3. sales_invoices — stock flags & status constraint ────────────────────
ALTER TABLE public.sales_invoices
  ADD COLUMN IF NOT EXISTS stock_deducted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS stock_returned BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.sales_invoices
  DROP CONSTRAINT IF EXISTS sales_invoices_status_check;

ALTER TABLE public.sales_invoices
  ADD CONSTRAINT sales_invoices_status_check
    CHECK (status = ANY (ARRAY[
      'draft','issued','paid','partially_paid','cancelled'
    ]));

-- ─── 4. Payment number sequence ─────────────────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS public.sip_payment_number_seq
  START WITH 1 INCREMENT BY 1 NO CYCLE;

-- ─── 5. sales_invoice_installments ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.sales_invoice_installments (
  id              UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  invoice_id      UUID        NOT NULL
                    REFERENCES public.sales_invoices(id) ON DELETE CASCADE,
  installment_seq SMALLINT    NOT NULL CHECK (installment_seq > 0),
  due_date        DATE        NOT NULL,
  amount_due      NUMERIC(14,2) NOT NULL CHECK (amount_due > 0),
  currency        TEXT        NOT NULL DEFAULT 'QAR',
  notes           TEXT,
  status          TEXT        NOT NULL DEFAULT 'pending'
                    CHECK (status = ANY (ARRAY['pending','paid','overdue','cancelled'])),
  UNIQUE (invoice_id, installment_seq)
);

CREATE INDEX IF NOT EXISTS idx_sii_invoice_id
  ON public.sales_invoice_installments (invoice_id);

CREATE INDEX IF NOT EXISTS idx_sii_due_pending
  ON public.sales_invoice_installments (due_date)
  WHERE status = 'pending';

ALTER TABLE public.sales_invoice_installments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_finance_installments ON public.sales_invoice_installments;
CREATE POLICY admin_finance_installments
  ON public.sales_invoice_installments
  FOR ALL TO authenticated
  USING (public.is_admin_or_finance());

-- ─── 6. sales_invoice_payments ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.sales_invoice_payments (
  id             UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  invoice_id     UUID        NOT NULL
                   REFERENCES public.sales_invoices(id) ON DELETE RESTRICT,
  installment_id UUID
                   REFERENCES public.sales_invoice_installments(id) ON DELETE SET NULL,
  payment_number TEXT        NOT NULL UNIQUE,
  payment_date   DATE        NOT NULL DEFAULT CURRENT_DATE,
  amount         NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency       TEXT        NOT NULL DEFAULT 'QAR',
  method         TEXT        NOT NULL DEFAULT 'bank'
                   CHECK (method = ANY (ARRAY['bank','cash','cheque','card','other'])),
  reference      TEXT,
  notes          TEXT,
  is_legacy      BOOLEAN     NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_sip_invoice_id
  ON public.sales_invoice_payments (invoice_id);

CREATE INDEX IF NOT EXISTS idx_sip_payment_date
  ON public.sales_invoice_payments (payment_date);

-- Prevent duplicate payment references per invoice (non-legacy only)
CREATE UNIQUE INDEX IF NOT EXISTS uq_sip_invoice_reference
  ON public.sales_invoice_payments (invoice_id, reference)
  WHERE reference IS NOT NULL AND reference <> '' AND is_legacy = FALSE;

ALTER TABLE public.sales_invoice_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_finance_payments ON public.sales_invoice_payments;
CREATE POLICY admin_finance_payments
  ON public.sales_invoice_payments
  FOR ALL TO authenticated
  USING (public.is_admin_or_finance());

-- ─── 7. Legacy backfill — existing amount_paid into payments table ───────────
-- Idempotent: only inserts rows where no payment record exists yet.
INSERT INTO public.sales_invoice_payments
  (invoice_id, payment_number, payment_date, amount, currency, method, is_legacy)
SELECT
  id,
  'PAY-LEGACY-' || row_number() OVER (ORDER BY created_at),
  COALESCE(invoice_date, CURRENT_DATE),
  amount_paid,
  currency,
  'bank',
  TRUE
FROM public.sales_invoices
WHERE amount_paid > 0
  AND NOT EXISTS (
    SELECT 1 FROM public.sales_invoice_payments p WHERE p.invoice_id = sales_invoices.id
  );

-- ─── 8. Duplicate conversion prevention index ────────────────────────────────
-- Prevents two active invoices from being created for the same quotation.
CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_invoices_quotation_active
  ON public.sales_invoices (quotation_id)
  WHERE quotation_id IS NOT NULL AND status <> 'cancelled';

-- ─── 9. Delete-request guard (RLS) ───────────────────────────────────────────
-- Prevent deletion of product_requests that have a linked quotation.
DROP POLICY IF EXISTS authenticated_delete_product_requests
  ON public.product_requests;

CREATE POLICY authenticated_delete_product_requests
  ON public.product_requests
  FOR DELETE TO authenticated
  USING (
    NOT EXISTS (
      SELECT 1 FROM public.quotations
      WHERE quotations.request_id = product_requests.id
    )
  );

-- ─── 10. activity_log ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.activity_log (
  id           UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  admin_user_id UUID,
  admin_email  TEXT,
  action       TEXT        NOT NULL,
  entity_type  TEXT,
  entity_id    TEXT,
  description  TEXT,
  metadata     JSONB       DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.activity_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Auth users read activity" ON public.activity_log;
CREATE POLICY "Auth users read activity"
  ON public.activity_log
  FOR SELECT TO authenticated
  USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Auth users insert activity" ON public.activity_log;
CREATE POLICY "Auth users insert activity"
  ON public.activity_log
  FOR INSERT TO authenticated
  WITH CHECK (TRUE);

-- ─── 11. record_invoice_payment() — atomic RPC ───────────────────────────────
-- Locks invoice row, validates, inserts payment (sequence-generated number),
-- updates installment status, recalculates totals, writes mandatory activity log.
-- All in one transaction; callable only by admin/finance roles.
CREATE OR REPLACE FUNCTION public.record_invoice_payment(
  p_invoice_id    UUID,
  p_amount        NUMERIC,
  p_payment_date  DATE    DEFAULT CURRENT_DATE,
  p_installment_id UUID   DEFAULT NULL,
  p_currency      TEXT    DEFAULT 'QAR',
  p_method        TEXT    DEFAULT 'bank',
  p_reference     TEXT    DEFAULT NULL,
  p_notes         TEXT    DEFAULT NULL
)
  RETURNS JSON
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public, auth
AS $$
DECLARE
  v_caller_id        UUID;
  v_caller_email     TEXT;
  v_invoice          public.sales_invoices%ROWTYPE;
  v_installment      public.sales_invoice_installments%ROWTYPE;
  v_installment_paid NUMERIC(14,2);
  v_payment_num      TEXT;
  v_payment_id       UUID;
  v_total_paid       NUMERIC(14,2);
  v_new_status       TEXT;
  v_ref              TEXT;
  v_notes_clean      TEXT;
  v_year             TEXT;
  v_seq              BIGINT;
BEGIN
  v_caller_id := auth.uid();
  SELECT email INTO v_caller_email FROM auth.users WHERE id = v_caller_id;

  IF NOT public.is_admin_or_finance() THEN
    RAISE EXCEPTION 'Access denied: admin or finance role required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be a positive number';
  END IF;

  IF p_method NOT IN ('bank','cash','cheque','card','other') THEN
    RAISE EXCEPTION 'Invalid payment method: %', p_method;
  END IF;

  v_ref         := NULLIF(trim(COALESCE(p_reference,'')), '');
  v_notes_clean := NULLIF(trim(COALESCE(p_notes,'')), '');

  -- Lock the invoice row for the duration of this transaction
  SELECT * INTO v_invoice
  FROM public.sales_invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found: %', p_invoice_id;
  END IF;

  IF v_invoice.status IN ('draft','cancelled') THEN
    RAISE EXCEPTION
      'Cannot record payment on a % invoice. Issue the invoice first.',
      v_invoice.status;
  END IF;

  -- Duplicate reference guard
  IF v_ref IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.sales_invoice_payments
      WHERE invoice_id = p_invoice_id
        AND reference = v_ref
        AND is_legacy = FALSE
    ) THEN
      RAISE EXCEPTION
        'A payment with reference "%" already exists for invoice %',
        v_ref, v_invoice.invoice_number;
    END IF;
  END IF;

  -- Installment guard
  IF p_installment_id IS NOT NULL THEN
    SELECT * INTO v_installment
    FROM public.sales_invoice_installments
    WHERE id = p_installment_id AND invoice_id = p_invoice_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Installment % does not belong to invoice %',
        p_installment_id, p_invoice_id;
    END IF;
    IF v_installment.status = 'cancelled' THEN
      RAISE EXCEPTION 'Cannot pay against a cancelled installment';
    END IF;
  END IF;

  -- Overpayment guard
  SELECT COALESCE(SUM(amount),0) INTO v_total_paid
  FROM public.sales_invoice_payments WHERE invoice_id = p_invoice_id;

  IF v_total_paid + p_amount > v_invoice.total_amount + 0.01 THEN
    RAISE EXCEPTION
      'Payment would exceed invoice total (invoice: QAR %, already paid: QAR %, new: QAR %)',
      v_invoice.total_amount, v_total_paid, p_amount;
  END IF;

  -- Generate payment number from sequence
  v_year        := to_char(CURRENT_DATE,'YYYY');
  v_seq         := nextval('public.sip_payment_number_seq');
  v_payment_num := 'PAY-' || v_year || '-' || lpad(v_seq::text, 4, '0');

  -- Insert payment record
  INSERT INTO public.sales_invoice_payments
    (invoice_id, installment_id, payment_number, payment_date,
     amount, currency, method, reference, notes)
  VALUES
    (p_invoice_id, p_installment_id, v_payment_num, p_payment_date,
     p_amount, p_currency, p_method, v_ref, v_notes_clean)
  RETURNING id INTO v_payment_id;

  -- Update installment status if fully paid
  IF p_installment_id IS NOT NULL THEN
    SELECT COALESCE(SUM(amount),0) INTO v_installment_paid
    FROM public.sales_invoice_payments WHERE installment_id = p_installment_id;
    IF v_installment_paid >= v_installment.amount_due THEN
      UPDATE public.sales_invoice_installments
      SET status = 'paid', updated_at = now()
      WHERE id = p_installment_id;
    END IF;
  END IF;

  -- Recalculate total paid and derive new invoice status
  SELECT COALESCE(SUM(amount),0) INTO v_total_paid
  FROM public.sales_invoice_payments WHERE invoice_id = p_invoice_id;

  IF    v_total_paid >= v_invoice.total_amount - 0.01 THEN v_new_status := 'paid';
  ELSIF v_total_paid > 0                               THEN v_new_status := 'partially_paid';
  ELSE                                                      v_new_status := v_invoice.status;
  END IF;

  -- Atomic invoice update
  UPDATE public.sales_invoices
  SET amount_paid = v_total_paid,
      status      = v_new_status,
      updated_at  = now()
  WHERE id = p_invoice_id;

  -- Mandatory activity log
  INSERT INTO public.activity_log
    (admin_user_id, admin_email, action, entity_type, entity_id,
     description, metadata)
  VALUES (
    v_caller_id,
    v_caller_email,
    'invoice_payment',
    'sales_invoice',
    p_invoice_id::text,
    'Payment ' || v_payment_num || ' — QAR ' || p_amount ||
      ' via ' || p_method ||
      '. Status: ' || v_invoice.status || ' → ' || v_new_status,
    jsonb_build_object(
      'payment_id',     v_payment_id,
      'payment_number', v_payment_num,
      'amount',         p_amount,
      'currency',       p_currency,
      'method',         p_method,
      'reference',      v_ref,
      'installment_id', p_installment_id,
      'old_status',     v_invoice.status,
      'new_status',     v_new_status,
      'total_paid',     v_total_paid
    )
  );

  RETURN json_build_object(
    'payment_id',     v_payment_id,
    'payment_number', v_payment_num,
    'total_paid',     v_total_paid,
    'new_status',     v_new_status
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_invoice_payment(UUID,NUMERIC,DATE,UUID,TEXT,TEXT,TEXT,TEXT) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.record_invoice_payment(UUID,NUMERIC,DATE,UUID,TEXT,TEXT,TEXT,TEXT) TO authenticated;
