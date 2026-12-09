-- ════════════════════════════════════════════════════════════════════════════
-- CARZIX — Governance v3: idempotency enforcement + status guard hardening
-- Migration: 20261209000003_governance_v3.sql
--
-- Sections
--   1. Require idempotency_key on new payments (BEFORE INSERT trigger)
--   2. Enforce required idempotency_key inside record_invoice_payment()
--   3. Replace guard_invoice_financial_cols() + extend trigger to INSERT OR UPDATE:
--        NEW: COALESCE fix for current_setting null-safety
--        NEW: INSERT guard blocks fabricated amount_paid and payment-derived statuses
--        a. Block paid/partially_paid from being set outside the RPC
--        b. Block ALL status transitions away from paid/partially_paid when
--           payments exist and the RPC is not active — including cancellation
--           (no refund/reversal workflow exists yet)
--        c. Keep existing: block direct amount_paid overwrite
-- ════════════════════════════════════════════════════════════════════════════

-- ─── 1. Require idempotency_key on new payment rows ──────────────────────────
-- Guards the INSERT path regardless of how a row reaches the table.
-- record_invoice_payment() always generates one; this is the safety net.
CREATE OR REPLACE FUNCTION public.guard_payment_idempotency_required()
  RETURNS TRIGGER LANGUAGE plpgsql AS
$$
BEGIN
  IF NEW.idempotency_key IS NULL OR trim(NEW.idempotency_key) = '' THEN
    RAISE EXCEPTION
      'idempotency_key is required for new payments — the payment system must supply one.'
      USING ERRCODE = 'not_null_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trig_guard_payment_idempotency_required
  ON public.sales_invoice_payments;
CREATE TRIGGER trig_guard_payment_idempotency_required
  BEFORE INSERT ON public.sales_invoice_payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_payment_idempotency_required();

-- ─── 2. record_invoice_payment() — enforce non-null idempotency_key ──────────
-- Keeps the DEFAULT NULL signature so existing TypeScript types remain valid,
-- but raises early when the key is not supplied.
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

  -- ── Idempotency key is required ───────────────────────────────────────────
  v_idem := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  IF v_idem IS NULL THEN
    RAISE EXCEPTION
      'p_idempotency_key is required. The client must supply a UUID generated once per payment intent.'
      USING ERRCODE = 'not_null_violation';
  END IF;

  -- ── Basic parameter validation ────────────────────────────────────────────
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be a positive number';
  END IF;

  IF p_method NOT IN ('bank','cash','cheque','card','other') THEN
    RAISE EXCEPTION 'Invalid payment method: %', p_method;
  END IF;

  v_ref         := NULLIF(trim(COALESCE(p_reference, '')), '');
  v_notes_clean := NULLIF(trim(COALESCE(p_notes,     '')), '');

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
  -- v_idem is guaranteed non-null at this point.
  IF EXISTS (
    SELECT 1 FROM public.sales_invoice_payments
    WHERE invoice_id       = p_invoice_id
      AND idempotency_key  = v_idem
  ) THEN
    -- Idempotent response: return the existing payment without side-effects.
    DECLARE
      v_existing_id    UUID;
      v_existing_num   TEXT;
      v_existing_total NUMERIC(14,2);
    BEGIN
      SELECT id, payment_number INTO v_existing_id, v_existing_num
      FROM public.sales_invoice_payments
      WHERE invoice_id = p_invoice_id AND idempotency_key = v_idem
      LIMIT 1;

      SELECT COALESCE(SUM(amount), 0) INTO v_existing_total
      FROM public.sales_invoice_payments WHERE invoice_id = p_invoice_id;

      RETURN json_build_object(
        'payment_id',     v_existing_id,
        'payment_number', v_existing_num,
        'total_paid',     v_existing_total,
        'new_status',     v_invoice.status,
        'idempotent',     TRUE
      );
    END;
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
    WHERE id = p_installment_id AND invoice_id = p_invoice_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Installment % does not belong to invoice %',
        p_installment_id, p_invoice_id;
    END IF;

    IF v_installment.status = 'cancelled' THEN
      RAISE EXCEPTION 'Cannot pay against a cancelled installment';
    END IF;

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

-- ─── 3. Replace guard_invoice_financial_cols() ───────────────────────────────
-- Changes from the previous version:
--   NEW: Extend trigger to BEFORE INSERT OR UPDATE.
--        On INSERT block fabricated amount_paid and payment-derived statuses.
--   NEW: COALESCE fix — current_setting(…, TRUE) returns NULL when the GUC has
--        never been set in the session; NULL = 'true' is NULL, not FALSE, so
--        NOT v_rpc_active was also NULL and every guard silently skipped.
--        COALESCE(…, 'false') ensures the default is always FALSE.
--   a. Block setting paid/partially_paid outside the RPC.
--   b. Block ALL transitions away from paid/partially_paid when payments exist
--      and the RPC is not active — including cancellation.
--   c. Block direct amount_paid overwrite outside the RPC (UPDATE only).
CREATE OR REPLACE FUNCTION public.guard_invoice_financial_cols()
  RETURNS TRIGGER LANGUAGE plpgsql AS
$$
DECLARE
  v_rpc_active   BOOLEAN;
  v_has_payments BOOLEAN;
BEGIN
  v_rpc_active := COALESCE(current_setting('app.payment_rpc_active', TRUE), 'false') = 'true';

  -- ── INSERT path ───────────────────────────────────────────────────────────
  -- The RPC never inserts new invoices; these checks are unconditional.
  IF TG_OP = 'INSERT' THEN
    -- Block fabricated amount_paid on new invoices
    IF NEW.amount_paid IS NOT NULL AND NEW.amount_paid <> 0 THEN
      RAISE EXCEPTION
        'amount_paid must be 0 (or omitted) on a new invoice. It is managed by record_invoice_payment().'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- Block payment-derived statuses on new invoices
    IF NEW.status IN ('paid', 'partially_paid') THEN
      RAISE EXCEPTION
        'Invoice status "%" cannot be set when creating an invoice. It is derived from recorded payments.',
        NEW.status
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    RETURN NEW;
  END IF;

  -- ── UPDATE path ───────────────────────────────────────────────────────────

  -- (c) Block direct amount_paid overwrite
  IF NEW.amount_paid IS DISTINCT FROM OLD.amount_paid AND NOT v_rpc_active THEN
    RAISE EXCEPTION
      'amount_paid is managed by record_invoice_payment(). Direct updates are not allowed.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- (a) Block setting paid / partially_paid outside the RPC
  IF NEW.status IS DISTINCT FROM OLD.status
     AND NEW.status IN ('paid', 'partially_paid')
     AND NOT v_rpc_active THEN
    RAISE EXCEPTION
      'Invoice status "%" can only be set by the payment system (record_invoice_payment). Direct assignment is not allowed.',
      NEW.status
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- (b) Block any transition away from paid/partially_paid when payments exist
  --     and the RPC is not authorising the update.
  --     Covers: → draft, → issued, → cancelled (all are blocked until a
  --     refund/reversal workflow is available).
  IF NEW.status IS DISTINCT FROM OLD.status
     AND OLD.status IN ('paid', 'partially_paid')
     AND NOT v_rpc_active THEN
    SELECT EXISTS (
      SELECT 1 FROM public.sales_invoice_payments
      WHERE invoice_id = OLD.id LIMIT 1
    ) INTO v_has_payments;

    IF v_has_payments THEN
      RAISE EXCEPTION
        'Cannot change status from "%" to "%": this invoice has recorded payments. A refund or reversal workflow must be completed first.',
        OLD.status, NEW.status
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Extend the trigger to also fire on INSERT so the guard covers both paths.
-- Idempotent: DROP IF EXISTS then CREATE.
DROP TRIGGER IF EXISTS trig_guard_invoice_financial_cols ON public.sales_invoices;
CREATE TRIGGER trig_guard_invoice_financial_cols
  BEFORE INSERT OR UPDATE ON public.sales_invoices
  FOR EACH ROW EXECUTE FUNCTION public.guard_invoice_financial_cols();
