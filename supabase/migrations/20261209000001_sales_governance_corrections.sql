-- ════════════════════════════════════════════════════════════════════════════
-- CARZIX — Sales Governance Corrections
-- Migration: 20261209000001_sales_governance_corrections.sql
--
-- Sections
--   1. Idempotency key on sales_invoice_payments
--   2. Currency-match trigger — installments
--   3. Currency-match trigger — payments
--   4. Restrict direct payment writes (SELECT-only RLS)
--   5. Installment integrity guard (protect paid installments)
--   6. Invoice financial-columns guard (protect amount_paid + status)
--   7. Activity-log auth enforcement (overwrite admin_user_id server-side)
--   8. Invoice deletion guard (block delete when payments exist)
--   9. manage_invoice_installments() SECURITY DEFINER RPC
--  10. record_invoice_payment() — replace with idempotency_key + currency check
-- ════════════════════════════════════════════════════════════════════════════

-- ─── 1. Idempotency key ──────────────────────────────────────────────────────
-- Prevents duplicate payment submissions for the same logical operation.
ALTER TABLE public.sales_invoice_payments
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_sip_idempotency_key
  ON public.sales_invoice_payments (invoice_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- ─── 2. Currency-match trigger — installments ────────────────────────────────
CREATE OR REPLACE FUNCTION public.check_installment_currency_match()
  RETURNS TRIGGER LANGUAGE plpgsql AS
$$
DECLARE v_inv_currency TEXT;
BEGIN
  SELECT currency INTO v_inv_currency
  FROM public.sales_invoices WHERE id = NEW.invoice_id;

  IF v_inv_currency IS NOT NULL AND NEW.currency <> v_inv_currency THEN
    RAISE EXCEPTION
      'Installment currency (%) must match invoice currency (%)',
      NEW.currency, v_inv_currency;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trig_installment_currency_match
  ON public.sales_invoice_installments;
CREATE TRIGGER trig_installment_currency_match
  BEFORE INSERT OR UPDATE ON public.sales_invoice_installments
  FOR EACH ROW EXECUTE FUNCTION public.check_installment_currency_match();

-- ─── 3. Currency-match trigger — payments ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.check_payment_currency_match()
  RETURNS TRIGGER LANGUAGE plpgsql AS
$$
DECLARE v_inv_currency TEXT;
BEGIN
  SELECT currency INTO v_inv_currency
  FROM public.sales_invoices WHERE id = NEW.invoice_id;

  IF v_inv_currency IS NOT NULL AND NEW.currency <> v_inv_currency THEN
    RAISE EXCEPTION
      'Payment currency (%) must match invoice currency (%)',
      NEW.currency, v_inv_currency;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trig_payment_currency_match
  ON public.sales_invoice_payments;
CREATE TRIGGER trig_payment_currency_match
  BEFORE INSERT OR UPDATE ON public.sales_invoice_payments
  FOR EACH ROW EXECUTE FUNCTION public.check_payment_currency_match();

-- ─── 4. Restrict direct payment writes (SELECT-only via RLS) ─────────────────
-- SECURITY DEFINER functions bypass RLS so record_invoice_payment() still works.
-- Direct client inserts/updates/deletes are now blocked.
DROP POLICY IF EXISTS admin_finance_payments ON public.sales_invoice_payments;

CREATE POLICY admin_finance_payments_select
  ON public.sales_invoice_payments
  FOR SELECT TO authenticated
  USING (public.is_admin_or_finance());

-- ─── 5. Installment integrity guard ──────────────────────────────────────────
-- Prevents deletion or status-revert of paid installments.
CREATE OR REPLACE FUNCTION public.guard_installment_integrity()
  RETURNS TRIGGER LANGUAGE plpgsql AS
$$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'paid' THEN
      RAISE EXCEPTION
        'Cannot delete paid installment #% (id: %)',
        OLD.installment_seq, OLD.id
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'paid' AND NEW.status <> 'paid' THEN
    RAISE EXCEPTION
      'Cannot revert status of paid installment #%',
      OLD.installment_seq
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trig_guard_installment_integrity
  ON public.sales_invoice_installments;
CREATE TRIGGER trig_guard_installment_integrity
  BEFORE UPDATE OR DELETE ON public.sales_invoice_installments
  FOR EACH ROW EXECUTE FUNCTION public.guard_installment_integrity();

-- ─── 6. Invoice financial-columns guard ──────────────────────────────────────
-- Protects amount_paid from direct overwrites.
-- The record_invoice_payment() RPC sets app.payment_rpc_active=true (LOCAL)
-- before updating, so the trigger allows only those writes.
-- Also prevents reverting paid/partially_paid invoices to draft/issued when
-- payments have been recorded.
CREATE OR REPLACE FUNCTION public.guard_invoice_financial_cols()
  RETURNS TRIGGER LANGUAGE plpgsql AS
$$
BEGIN
  -- Block direct overwrites of amount_paid
  IF NEW.amount_paid IS DISTINCT FROM OLD.amount_paid
     AND current_setting('app.payment_rpc_active', TRUE) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION
      'amount_paid is managed by record_invoice_payment(). Direct updates are not allowed.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Block status reversals on invoices with recorded payments
  -- (allow: paid→partially_paid, paid→cancelled; block: paid→draft/issued)
  IF NEW.status IS DISTINCT FROM OLD.status
     AND OLD.status IN ('paid', 'partially_paid')
     AND NEW.status NOT IN ('paid', 'partially_paid', 'cancelled')
     AND current_setting('app.payment_rpc_active', TRUE) IS DISTINCT FROM 'true' THEN
    IF EXISTS (
      SELECT 1 FROM public.sales_invoice_payments WHERE invoice_id = OLD.id LIMIT 1
    ) THEN
      RAISE EXCEPTION
        'Cannot change status of an invoice with recorded payments to "%". Cancel or use the payment RPC.',
        NEW.status
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trig_guard_invoice_financial_cols ON public.sales_invoices;
CREATE TRIGGER trig_guard_invoice_financial_cols
  BEFORE UPDATE ON public.sales_invoices
  FOR EACH ROW EXECUTE FUNCTION public.guard_invoice_financial_cols();

-- ─── 7. Activity-log auth enforcement ────────────────────────────────────────
-- Overwrites any client-supplied admin_user_id/admin_email with the actual
-- authenticated caller, preventing falsification.
CREATE OR REPLACE FUNCTION public.activity_log_enforce_caller()
  RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, auth AS
$$
BEGIN
  NEW.admin_user_id := auth.uid();
  NEW.admin_email   := (SELECT email FROM auth.users WHERE id = auth.uid());
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.activity_log_enforce_caller() FROM PUBLIC;

DROP TRIGGER IF EXISTS trig_activity_log_enforce_caller ON public.activity_log;
CREATE TRIGGER trig_activity_log_enforce_caller
  BEFORE INSERT ON public.activity_log
  FOR EACH ROW EXECUTE FUNCTION public.activity_log_enforce_caller();

-- ─── 8. Invoice deletion guard ───────────────────────────────────────────────
-- Prevents deletion of invoices that have recorded payments.
CREATE OR REPLACE FUNCTION public.guard_invoice_deletion()
  RETURNS TRIGGER LANGUAGE plpgsql AS
$$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.sales_invoice_payments WHERE invoice_id = OLD.id LIMIT 1
  ) THEN
    RAISE EXCEPTION
      'Cannot delete invoice % — it has recorded payments. Cancel the invoice instead.',
      OLD.invoice_number
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trig_guard_invoice_deletion ON public.sales_invoices;
CREATE TRIGGER trig_guard_invoice_deletion
  BEFORE DELETE ON public.sales_invoices
  FOR EACH ROW EXECUTE FUNCTION public.guard_invoice_deletion();

-- ─── 9. manage_invoice_installments() ────────────────────────────────────────
-- Atomic installment schedule creation/replacement.
-- Validates total matches invoice total; enforces currency from invoice.
-- Prevents modification when any installment already has a payment.
CREATE OR REPLACE FUNCTION public.manage_invoice_installments(
  p_invoice_id    UUID,
  p_installments  JSONB
)
  RETURNS JSON
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public, auth
AS $$
DECLARE
  v_invoice      public.sales_invoices%ROWTYPE;
  v_total_due    NUMERIC(14,2) := 0;
  v_caller_id    UUID;
  v_caller_email TEXT;
  v_item         JSONB;
  v_count        INT           := 0;
BEGIN
  v_caller_id := auth.uid();
  SELECT email INTO v_caller_email FROM auth.users WHERE id = v_caller_id;

  IF NOT public.is_admin_or_finance() THEN
    RAISE EXCEPTION 'Access denied: admin or finance role required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_invoice
  FROM public.sales_invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found: %', p_invoice_id;
  END IF;

  IF v_invoice.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cannot manage installments of a cancelled invoice';
  END IF;

  -- Block replacement if any installment already has a payment
  IF EXISTS (
    SELECT 1
    FROM public.sales_invoice_payments sip
    JOIN public.sales_invoice_installments sii ON sii.id = sip.installment_id
    WHERE sii.invoice_id = p_invoice_id
  ) THEN
    RAISE EXCEPTION
      'Cannot replace installment schedule: one or more installments already have payments recorded';
  END IF;

  -- Count and sum new installments
  IF p_installments IS NOT NULL AND jsonb_array_length(p_installments) > 0 THEN
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_installments)
    LOOP
      v_total_due := v_total_due + (v_item->>'amount_due')::NUMERIC(14,2);
      v_count     := v_count + 1;
    END LOOP;

    IF abs(v_total_due - v_invoice.total_amount) > 0.02 THEN
      RAISE EXCEPTION
        'Installment total (QAR %) must equal invoice total (QAR %). Difference: QAR %',
        v_total_due, v_invoice.total_amount,
        abs(v_total_due - v_invoice.total_amount);
    END IF;
  END IF;

  -- Delete all pending/overdue installments (not paid/cancelled)
  DELETE FROM public.sales_invoice_installments
  WHERE invoice_id = p_invoice_id
    AND status IN ('pending', 'overdue');

  -- Insert new installments
  IF v_count > 0 THEN
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_installments)
    LOOP
      INSERT INTO public.sales_invoice_installments
        (invoice_id, installment_seq, due_date, amount_due, currency, notes)
      VALUES (
        p_invoice_id,
        (v_item->>'seq')::SMALLINT,
        (v_item->>'due_date')::DATE,
        (v_item->>'amount_due')::NUMERIC(14,2),
        v_invoice.currency,
        NULLIF(trim(COALESCE(v_item->>'notes', '')), '')
      );
    END LOOP;
  END IF;

  -- Mandatory activity log
  INSERT INTO public.activity_log
    (admin_user_id, admin_email, action, entity_type, entity_id, description, metadata)
  VALUES (
    v_caller_id, v_caller_email,
    'installment_schedule_updated', 'sales_invoice', p_invoice_id::text,
    CASE WHEN v_count = 0
      THEN 'Installment schedule cleared for invoice ' || v_invoice.invoice_number
      ELSE v_count::text || ' installments set for invoice ' || v_invoice.invoice_number
           || ' totaling QAR ' || v_total_due
    END,
    jsonb_build_object(
      'invoice_id',      p_invoice_id,
      'invoice_number',  v_invoice.invoice_number,
      'count',           v_count,
      'total_due',       v_total_due,
      'invoice_currency', v_invoice.currency
    )
  );

  RETURN json_build_object(
    'count',            v_count,
    'total_due',        v_total_due,
    'invoice_currency', v_invoice.currency
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.manage_invoice_installments(UUID, JSONB) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.manage_invoice_installments(UUID, JSONB) TO authenticated;

-- ─── 10. record_invoice_payment() — replace with corrections ─────────────────
-- Changes from the previous version:
--   • Accepts p_idempotency_key (TEXT) for deterministic duplicate detection
--   • Validates payment currency matches invoice currency
--   • Guards installment-level overpayment (amount for installment ≤ installment.amount_due)
--   • Sets app.payment_rpc_active=true (LOCAL) so the invoice financial-columns
--     guard (Section 6) allows the amount_paid + status UPDATE
DROP FUNCTION IF EXISTS public.record_invoice_payment(UUID,NUMERIC,DATE,UUID,TEXT,TEXT,TEXT,TEXT);

CREATE OR REPLACE FUNCTION public.record_invoice_payment(
  p_invoice_id      UUID,
  p_amount          NUMERIC,
  p_payment_date    DATE    DEFAULT CURRENT_DATE,
  p_installment_id  UUID    DEFAULT NULL,
  p_currency        TEXT    DEFAULT 'QAR',
  p_method          TEXT    DEFAULT 'bank',
  p_reference       TEXT    DEFAULT NULL,
  p_notes           TEXT    DEFAULT NULL,
  p_idempotency_key TEXT    DEFAULT NULL
)
  RETURNS JSON
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public, auth
AS $$
DECLARE
  v_caller_id          UUID;
  v_caller_email       TEXT;
  v_invoice            public.sales_invoices%ROWTYPE;
  v_installment        public.sales_invoice_installments%ROWTYPE;
  v_installment_paid   NUMERIC(14,2);
  v_payment_num        TEXT;
  v_payment_id         UUID;
  v_total_paid         NUMERIC(14,2);
  v_new_status         TEXT;
  v_ref                TEXT;
  v_idem               TEXT;
  v_notes_clean        TEXT;
  v_year               TEXT;
  v_seq                BIGINT;
BEGIN
  v_caller_id := auth.uid();
  SELECT email INTO v_caller_email FROM auth.users WHERE id = v_caller_id;

  -- ── Auth ──────────────────────────────────────────────────────────────────
  IF NOT public.is_admin_or_finance() THEN
    RAISE EXCEPTION 'Access denied: admin or finance role required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- ── Basic parameter validation ────────────────────────────────────────────
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be a positive number';
  END IF;

  IF p_method NOT IN ('bank','cash','cheque','card','other') THEN
    RAISE EXCEPTION 'Invalid payment method: %', p_method;
  END IF;

  v_ref         := NULLIF(trim(COALESCE(p_reference,      '')), '');
  v_idem        := NULLIF(trim(COALESCE(p_idempotency_key,'')), '');
  v_notes_clean := NULLIF(trim(COALESCE(p_notes,          '')), '');

  -- ── Lock invoice ──────────────────────────────────────────────────────────
  SELECT * INTO v_invoice
  FROM public.sales_invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found: %', p_invoice_id;
  END IF;

  IF v_invoice.status IN ('draft', 'cancelled') THEN
    RAISE EXCEPTION
      'Cannot record payment on a % invoice. Issue the invoice first.',
      v_invoice.status;
  END IF;

  -- ── Currency match ────────────────────────────────────────────────────────
  IF p_currency <> v_invoice.currency THEN
    RAISE EXCEPTION
      'Payment currency (%) must match invoice currency (%)',
      p_currency, v_invoice.currency;
  END IF;

  -- ── Idempotency guard ─────────────────────────────────────────────────────
  IF v_idem IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.sales_invoice_payments
      WHERE invoice_id  = p_invoice_id
        AND idempotency_key = v_idem
    ) THEN
      -- Idempotent: return the existing payment details
      DECLARE
        v_existing_id UUID;
        v_existing_num TEXT;
        v_existing_total NUMERIC(14,2);
      BEGIN
        SELECT id, payment_number INTO v_existing_id, v_existing_num
        FROM public.sales_invoice_payments
        WHERE invoice_id = p_invoice_id AND idempotency_key = v_idem
        LIMIT 1;

        SELECT COALESCE(SUM(amount),0) INTO v_existing_total
        FROM public.sales_invoice_payments WHERE invoice_id = p_invoice_id;

        RETURN json_build_object(
          'payment_id',      v_existing_id,
          'payment_number',  v_existing_num,
          'total_paid',      v_existing_total,
          'new_status',      v_invoice.status,
          'idempotent',      TRUE
        );
      END;
    END IF;
  END IF;

  -- ── Duplicate reference guard ─────────────────────────────────────────────
  IF v_ref IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.sales_invoice_payments
      WHERE invoice_id = p_invoice_id
        AND reference  = v_ref
        AND is_legacy  = FALSE
    ) THEN
      RAISE EXCEPTION
        'A payment with reference "%" already exists for invoice %',
        v_ref, v_invoice.invoice_number;
    END IF;
  END IF;

  -- ── Installment validation ────────────────────────────────────────────────
  IF p_installment_id IS NOT NULL THEN
    SELECT * INTO v_installment
    FROM public.sales_invoice_installments
    WHERE id         = p_installment_id
      AND invoice_id = p_invoice_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Installment % does not belong to invoice %',
        p_installment_id, p_invoice_id;
    END IF;

    IF v_installment.status = 'cancelled' THEN
      RAISE EXCEPTION 'Cannot pay against a cancelled installment';
    END IF;

    -- Installment-level overpayment guard
    SELECT COALESCE(SUM(amount), 0) INTO v_installment_paid
    FROM public.sales_invoice_payments WHERE installment_id = p_installment_id;

    IF v_installment_paid + p_amount > v_installment.amount_due + 0.01 THEN
      RAISE EXCEPTION
        'Payment would exceed installment amount (installment due: QAR %, already paid: QAR %, new: QAR %)',
        v_installment.amount_due, v_installment_paid, p_amount;
    END IF;
  END IF;

  -- ── Invoice-level overpayment guard ───────────────────────────────────────
  SELECT COALESCE(SUM(amount), 0) INTO v_total_paid
  FROM public.sales_invoice_payments WHERE invoice_id = p_invoice_id;

  IF v_total_paid + p_amount > v_invoice.total_amount + 0.01 THEN
    RAISE EXCEPTION
      'Payment would exceed invoice total (invoice: QAR %, already paid: QAR %, new: QAR %)',
      v_invoice.total_amount, v_total_paid, p_amount;
  END IF;

  -- ── Generate payment number ───────────────────────────────────────────────
  v_year        := to_char(CURRENT_DATE, 'YYYY');
  v_seq         := nextval('public.sip_payment_number_seq');
  v_payment_num := 'PAY-' || v_year || '-' || lpad(v_seq::text, 4, '0');

  -- ── Insert payment ────────────────────────────────────────────────────────
  INSERT INTO public.sales_invoice_payments
    (invoice_id, installment_id, payment_number, payment_date,
     amount, currency, method, reference, notes, idempotency_key)
  VALUES
    (p_invoice_id, p_installment_id, v_payment_num, p_payment_date,
     p_amount, p_currency, p_method, v_ref, v_notes_clean, v_idem)
  RETURNING id INTO v_payment_id;

  -- ── Update installment status ─────────────────────────────────────────────
  IF p_installment_id IS NOT NULL THEN
    SELECT COALESCE(SUM(amount), 0) INTO v_installment_paid
    FROM public.sales_invoice_payments WHERE installment_id = p_installment_id;

    IF v_installment_paid >= v_installment.amount_due - 0.01 THEN
      UPDATE public.sales_invoice_installments
      SET status = 'paid', updated_at = now()
      WHERE id = p_installment_id;
    END IF;
  END IF;

  -- ── Recalculate totals and derive invoice status ──────────────────────────
  SELECT COALESCE(SUM(amount), 0) INTO v_total_paid
  FROM public.sales_invoice_payments WHERE invoice_id = p_invoice_id;

  IF    v_total_paid >= v_invoice.total_amount - 0.01 THEN v_new_status := 'paid';
  ELSIF v_total_paid > 0                               THEN v_new_status := 'partially_paid';
  ELSE                                                      v_new_status := v_invoice.status;
  END IF;

  -- ── Authorize and perform atomic invoice update ───────────────────────────
  PERFORM set_config('app.payment_rpc_active', 'true', TRUE);

  UPDATE public.sales_invoices
  SET amount_paid = v_total_paid,
      status      = v_new_status,
      updated_at  = now()
  WHERE id = p_invoice_id;

  PERFORM set_config('app.payment_rpc_active', 'false', TRUE);

  -- ── Mandatory activity log ────────────────────────────────────────────────
  INSERT INTO public.activity_log
    (admin_user_id, admin_email, action, entity_type, entity_id, description, metadata)
  VALUES (
    v_caller_id, v_caller_email,
    'invoice_payment',
    'sales_invoice', p_invoice_id::text,
    'Payment ' || v_payment_num || ' — QAR ' || p_amount ||
      ' via ' || p_method || '. Status: ' || v_invoice.status || ' → ' || v_new_status,
    jsonb_build_object(
      'payment_id',       v_payment_id,
      'payment_number',   v_payment_num,
      'amount',           p_amount,
      'currency',         p_currency,
      'method',           p_method,
      'reference',        v_ref,
      'idempotency_key',  v_idem,
      'installment_id',   p_installment_id,
      'old_status',       v_invoice.status,
      'new_status',       v_new_status,
      'total_paid',       v_total_paid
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

REVOKE EXECUTE ON FUNCTION public.record_invoice_payment(UUID,NUMERIC,DATE,UUID,TEXT,TEXT,TEXT,TEXT,TEXT) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.record_invoice_payment(UUID,NUMERIC,DATE,UUID,TEXT,TEXT,TEXT,TEXT,TEXT) TO authenticated;
