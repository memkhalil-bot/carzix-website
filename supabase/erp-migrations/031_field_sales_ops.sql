-- =============================================================
-- Migration 031: Field Sales Operational RPCs
-- Adds commission_records table, work session helpers,
-- stock transfer confirmation, invoice posting, and
-- extends the owner dashboard with field sales metrics.
-- =============================================================

-- ─────────────────────────────────────────────
-- Fix commission seed from migration 030
-- The 3% policy was seeded without owner approval.
-- Mark it inactive and insert a 5% draft for owner approval.
-- ─────────────────────────────────────────────
UPDATE public.commission_policies
   SET is_active = false,
       name    = 'Draft – Standard 3% (pending approval)',
       name_ar = 'مسودة – 3٪ قياسي (بانتظار الموافقة)'
WHERE name = 'Standard 3%'
  AND base_rate = 0.03;

INSERT INTO public.commission_policies (name, name_ar, calc_type, base_rate, applies_to, is_active)
VALUES ('Draft – Standard 5% (pending approval)',
        'مسودة – 5٪ قياسي (بانتظار الموافقة)',
        'percentage', 0.05, 'net_sales', false)
ON CONFLICT DO NOTHING;

-- ─────────────────────────────────────────────
-- Commission records (one per invoice)
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.commission_records (
  id               uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  employee_id      uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  invoice_id       uuid NOT NULL REFERENCES public.sales_invoices(id) ON DELETE CASCADE,
  policy_id        uuid REFERENCES public.commission_policies(id) ON DELETE SET NULL,
  invoice_amount   numeric(14,3) NOT NULL,
  base_amount      numeric(14,3) NOT NULL,
  rate             numeric(5,4)  NOT NULL,
  commission_amount numeric(14,3) NOT NULL CHECK (commission_amount >= 0),
  status           text NOT NULL DEFAULT 'calculated'
                     CHECK (status IN ('calculated','approved','paid','reversed')),
  period_month     date NOT NULL,
  approved_by      uuid REFERENCES public.employees(id),
  approved_at      timestamptz,
  paid_at          timestamptz,
  reversal_reason  text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (invoice_id)
);

ALTER TABLE public.commission_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY "commission_records_select" ON public.commission_records FOR SELECT
  USING (erp_has_permission('field_sales', 'view')
    OR employee_id = erp_my_employee());

CREATE POLICY "commission_records_staff" ON public.commission_records
  USING (erp_has_permission('field_sales', 'edit'));

CREATE INDEX IF NOT EXISTS idx_commission_records_employee
  ON public.commission_records(employee_id, period_month DESC);

-- ─────────────────────────────────────────────
-- Work session sequence
-- ─────────────────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS work_session_seq START 1;

-- ─────────────────────────────────────────────
-- RPC: start_work_session
-- Creates an active work session for the calling employee.
-- Raises if the employee already has an active session today.
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.start_work_session(
  p_lat numeric DEFAULT NULL,
  p_lng numeric DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_emp_id  uuid;
  v_seq     bigint;
  v_num     text;
  v_id      uuid;
BEGIN
  v_emp_id := erp_my_employee();
  IF v_emp_id IS NULL THEN
    RAISE EXCEPTION 'No active employee linked to this account';
  END IF;

  -- Prevent duplicate active sessions on the same date
  IF EXISTS (
    SELECT 1 FROM rep_work_sessions
    WHERE employee_id = v_emp_id
      AND status = 'active'
      AND start_time::date = CURRENT_DATE
  ) THEN
    RAISE EXCEPTION 'An active work session already exists for today';
  END IF;

  SELECT nextval('work_session_seq') INTO v_seq;
  v_num := 'WS-' || to_char(CURRENT_DATE, 'YYYYMMDD') || '-' || lpad(v_seq::text, 4, '0');

  INSERT INTO rep_work_sessions (session_number, employee_id, start_lat, start_lng, status)
  VALUES (v_num, v_emp_id, p_lat, p_lng, 'active')
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- ─────────────────────────────────────────────
-- RPC: end_work_session
-- Closes the given work session (must belong to the caller).
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.end_work_session(
  p_session_id uuid,
  p_lat        numeric DEFAULT NULL,
  p_lng        numeric DEFAULT NULL,
  p_notes      text    DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_emp_id uuid;
BEGIN
  v_emp_id := erp_my_employee();

  UPDATE rep_work_sessions SET
    end_time = now(),
    end_lat  = p_lat,
    end_lng  = p_lng,
    notes    = COALESCE(p_notes, notes),
    status   = 'closed'
  WHERE id          = p_session_id
    AND employee_id = v_emp_id
    AND status      = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active work session not found or does not belong to you';
  END IF;
END;
$$;

-- ─────────────────────────────────────────────
-- RPC: confirm_rep_stock_transfer
-- Confirms a pending transfer, moving inventory atomically.
-- For to_rep: deducts warehouse inventory, credits rep custody.
-- For from_rep: credits warehouse inventory, deducts rep custody.
-- Callers: field_sales.edit managers, OR the rep themselves (to_rep only).
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.confirm_rep_stock_transfer(p_transfer_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_transfer  rep_stock_transfers%ROWTYPE;
  v_item      rep_stock_transfer_items%ROWTYPE;
  v_emp_id    uuid;
  v_seq       bigint;
  v_txn_num   text;
  v_wh_qty    numeric;
  v_cust_qty  numeric;
BEGIN
  v_emp_id := erp_my_employee();

  SELECT * INTO v_transfer FROM rep_stock_transfers WHERE id = p_transfer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transfer not found';
  END IF;
  IF v_transfer.status != 'pending' THEN
    RAISE EXCEPTION 'Transfer is already %', v_transfer.status;
  END IF;

  -- Permission: manager with field_sales.edit, or the rep confirming their own inbound transfer
  IF NOT (erp_has_permission('field_sales', 'edit')
       OR (v_transfer.direction = 'to_rep' AND v_transfer.employee_id = v_emp_id)) THEN
    RAISE EXCEPTION 'Permission denied: field_sales.edit required, or you must be the receiving rep';
  END IF;

  SET LOCAL app.bypass_inventory_guard = 'true';

  FOR v_item IN
    SELECT * FROM rep_stock_transfer_items WHERE transfer_id = p_transfer_id
  LOOP
    SELECT nextval('inventory_txn_seq') INTO v_seq;
    v_txn_num := 'TXN-' || lpad(v_seq::text, 6, '0');

    IF v_transfer.direction = 'to_rep' THEN
      -- Validate warehouse has sufficient stock
      SELECT quantity_on_hand INTO v_wh_qty
        FROM inventory
       WHERE variant_id   = v_item.variant_id
         AND warehouse_id = v_transfer.warehouse_id;

      IF COALESCE(v_wh_qty, 0) < v_item.quantity THEN
        RAISE EXCEPTION 'Insufficient warehouse stock for variant %: available %, required %',
          v_item.variant_id, COALESCE(v_wh_qty, 0), v_item.quantity;
      END IF;

      -- Deduct from warehouse inventory
      INSERT INTO inventory_transactions (
        txn_number, txn_type, variant_id, warehouse_id, quantity,
        unit_cost_usd, reference_type, reference_id, note, performed_by
      ) VALUES (
        v_txn_num, 'transfer', v_item.variant_id, v_transfer.warehouse_id,
        -v_item.quantity, v_item.unit_cost_usd,
        'rep_stock_transfer', p_transfer_id,
        'Transfer to rep ' || v_transfer.employee_id::text, v_emp_id
      );

      UPDATE inventory SET
        quantity_on_hand = quantity_on_hand - v_item.quantity,
        updated_at       = now()
      WHERE variant_id   = v_item.variant_id
        AND warehouse_id = v_transfer.warehouse_id;

      -- Credit rep custody
      INSERT INTO rep_stock_custody (employee_id, variant_id, quantity_held, updated_at)
      VALUES (v_transfer.employee_id, v_item.variant_id, v_item.quantity, now())
      ON CONFLICT (employee_id, variant_id) DO UPDATE
        SET quantity_held = rep_stock_custody.quantity_held + EXCLUDED.quantity_held,
            updated_at    = now();

    ELSE -- from_rep
      -- Validate rep has sufficient custody stock
      SELECT quantity_held INTO v_cust_qty
        FROM rep_stock_custody
       WHERE employee_id = v_transfer.employee_id
         AND variant_id  = v_item.variant_id;

      IF COALESCE(v_cust_qty, 0) < v_item.quantity THEN
        RAISE EXCEPTION 'Insufficient rep custody stock for variant %: available %, required %',
          v_item.variant_id, COALESCE(v_cust_qty, 0), v_item.quantity;
      END IF;

      -- Credit warehouse inventory
      INSERT INTO inventory_transactions (
        txn_number, txn_type, variant_id, warehouse_id, quantity,
        unit_cost_usd, reference_type, reference_id, note, performed_by
      ) VALUES (
        v_txn_num, 'transfer', v_item.variant_id, v_transfer.warehouse_id,
        v_item.quantity, v_item.unit_cost_usd,
        'rep_stock_transfer', p_transfer_id,
        'Return from rep ' || v_transfer.employee_id::text, v_emp_id
      );

      UPDATE inventory SET
        quantity_on_hand = quantity_on_hand + v_item.quantity,
        updated_at       = now()
      WHERE variant_id   = v_item.variant_id
        AND warehouse_id = v_transfer.warehouse_id;

      IF NOT FOUND THEN
        INSERT INTO inventory (variant_id, warehouse_id, quantity_on_hand, average_cost_usd)
        VALUES (v_item.variant_id, v_transfer.warehouse_id, v_item.quantity,
                COALESCE(v_item.unit_cost_usd, 0));
      END IF;

      -- Deduct from rep custody
      UPDATE rep_stock_custody SET
        quantity_held = quantity_held - v_item.quantity,
        updated_at    = now()
      WHERE employee_id = v_transfer.employee_id
        AND variant_id  = v_item.variant_id;
    END IF;
  END LOOP;

  -- Mark transfer confirmed
  UPDATE rep_stock_transfers SET
    status       = 'confirmed',
    confirmed_by = v_emp_id,
    confirmed_at = now(),
    updated_at   = now()
  WHERE id = p_transfer_id;
END;
$$;

-- ─────────────────────────────────────────────
-- RPC: calculate_invoice_commission
-- Calculates commission for a field invoice and upserts commission_records.
-- Uses the rep's active target's policy for the invoice period.
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.calculate_invoice_commission(
  p_invoice_id  uuid,
  p_employee_id uuid
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_invoice       record;
  v_target        record;
  v_policy        commission_policies%ROWTYPE;
  v_base          numeric;
  v_commission    numeric;
  v_period_month  date;
BEGIN
  -- Caller must be field_sales.edit manager or the rep themselves
  IF NOT (erp_has_permission('field_sales', 'edit')
       OR erp_my_employee() = p_employee_id) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  SELECT total_amount, tax_qar, status INTO v_invoice
    FROM sales_invoices WHERE id = p_invoice_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  v_period_month := date_trunc('month', CURRENT_DATE)::date;

  -- Find an active target that covers today and has a policy
  SELECT rst.* INTO v_target
    FROM rep_sales_targets rst
   WHERE rst.employee_id          = p_employee_id
     AND rst.commission_policy_id IS NOT NULL
     AND rst.period_start         <= CURRENT_DATE
     AND rst.period_end           >= CURRENT_DATE
  ORDER BY rst.period_start DESC
  LIMIT 1;

  IF v_target IS NULL THEN
    RETURN 0;  -- no active target/policy → no commission
  END IF;

  SELECT * INTO v_policy FROM commission_policies WHERE id = v_target.commission_policy_id;

  IF NOT v_policy.is_active THEN
    RETURN 0;  -- policy not yet activated
  END IF;

  -- Calculate base amount
  CASE v_policy.applies_to
    WHEN 'net_sales'    THEN v_base := v_invoice.total_amount - COALESCE(v_invoice.tax_qar, 0);
    WHEN 'gross_profit' THEN v_base := v_invoice.total_amount - COALESCE(v_invoice.tax_qar, 0);
    ELSE v_base := v_invoice.total_amount;
  END CASE;

  v_commission := GREATEST(0, v_base * v_policy.base_rate);

  -- Upsert commission record (idempotent)
  INSERT INTO commission_records (
    employee_id, invoice_id, policy_id,
    invoice_amount, base_amount, rate, commission_amount, status, period_month
  )
  VALUES (
    p_employee_id, p_invoice_id, v_policy.id,
    v_invoice.total_amount, v_base, v_policy.base_rate, v_commission,
    'calculated', v_period_month
  )
  ON CONFLICT (invoice_id) DO UPDATE
    SET commission_amount = EXCLUDED.commission_amount,
        base_amount       = EXCLUDED.base_amount,
        rate              = EXCLUDED.rate,
        policy_id         = EXCLUDED.policy_id,
        status            = CASE
          WHEN commission_records.status IN ('paid','reversed') THEN commission_records.status
          ELSE 'calculated'
        END,
        updated_at        = now();

  RETURN v_commission;
END;
$$;

-- ─────────────────────────────────────────────
-- RPC: post_field_invoice
-- Called by the rep to deduct custody stock and calculate commission.
-- Validates sufficient custody, deducts atomically, records commission.
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.post_field_invoice(
  p_invoice_id  uuid,
  p_employee_id uuid,
  p_session_id  uuid DEFAULT NULL,
  p_visit_id    uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_item        record;
  v_held        numeric;
  v_commission  numeric := 0;
BEGIN
  -- Permission check
  IF NOT (erp_has_permission('field_sales', 'edit')
       OR erp_my_employee() = p_employee_id) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  -- Check invoice exists and is in draft
  IF NOT EXISTS (SELECT 1 FROM sales_invoices WHERE id = p_invoice_id AND status = 'draft') THEN
    RAISE EXCEPTION 'Invoice not found or not in draft status';
  END IF;

  -- Validate and lock custody rows
  FOR v_item IN
    SELECT sii.variant_id, sii.quantity
      FROM sales_invoice_items sii
     WHERE sii.invoice_id = p_invoice_id
  LOOP
    SELECT quantity_held INTO v_held
      FROM rep_stock_custody
     WHERE employee_id = p_employee_id
       AND variant_id  = v_item.variant_id
    FOR UPDATE;

    IF COALESCE(v_held, 0) < v_item.quantity THEN
      RAISE EXCEPTION 'Insufficient rep stock for variant %: available %, required %',
        v_item.variant_id, COALESCE(v_held, 0), v_item.quantity;
    END IF;
  END LOOP;

  -- Deduct from rep custody
  FOR v_item IN
    SELECT sii.variant_id, sii.quantity
      FROM sales_invoice_items sii
     WHERE sii.invoice_id = p_invoice_id
  LOOP
    UPDATE rep_stock_custody SET
      quantity_held = quantity_held - v_item.quantity,
      updated_at    = now()
    WHERE employee_id = p_employee_id
      AND variant_id  = v_item.variant_id;
  END LOOP;

  -- Link invoice to session and visit
  UPDATE sales_invoices SET
    status         = 'confirmed',
    rep_session_id = p_session_id,
    visit_id       = p_visit_id,
    updated_at     = now()
  WHERE id = p_invoice_id;

  -- Calculate commission (returns 0 if no active policy)
  v_commission := calculate_invoice_commission(p_invoice_id, p_employee_id);

  RETURN jsonb_build_object(
    'invoice_id',   p_invoice_id,
    'status',       'confirmed',
    'commission',   v_commission
  );
END;
$$;

-- ─────────────────────────────────────────────
-- Extend erp_dashboard_overview with field sales metrics
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.erp_dashboard_overview()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, auth
AS $$
DECLARE
  v_result jsonb := '{}';
  v_inv_val numeric;
  v_low_stock int;
  v_total_skus int;
  v_pending_requests int;
  v_draft_invoices int;
  v_unpaid_invoices int;
  v_expenses_ytd numeric;
  v_revenue_mtd numeric;
  v_revenue_ytd numeric;
  v_outstanding_receivables numeric;
  v_outstanding_payables numeric;
  v_overdue_invoices int;
  -- field sales
  v_active_reps int;
  v_visits_today int;
  v_sales_today numeric;
  v_new_customers_today int;
  v_pending_closings int;
  v_pending_commission numeric;
BEGIN
  -- Existing metrics
  SELECT COALESCE(SUM(i.quantity_on_hand * i.average_cost_usd), 0),
         COUNT(*) FILTER (WHERE i.quantity_on_hand <= COALESCE(pv.reorder_level, 5)),
         COUNT(DISTINCT i.variant_id)
    INTO v_inv_val, v_low_stock, v_total_skus
    FROM inventory i
    LEFT JOIN product_variants pv ON pv.id = i.variant_id;

  SELECT COUNT(*) INTO v_pending_requests
    FROM website_requests WHERE status = 'new';

  SELECT COUNT(*) FILTER (WHERE status = 'draft'),
         COUNT(*) FILTER (WHERE status = 'confirmed' AND balance_due > 0)
    INTO v_draft_invoices, v_unpaid_invoices
    FROM sales_invoices;

  SELECT COALESCE(SUM(amount), 0) INTO v_expenses_ytd
    FROM expenses
   WHERE date_part('year', expense_date) = date_part('year', CURRENT_DATE);

  SELECT COALESCE(SUM(total_amount), 0) INTO v_revenue_mtd
    FROM sales_invoices
   WHERE status NOT IN ('draft','cancelled')
     AND date_part('month', issue_date) = date_part('month', CURRENT_DATE)
     AND date_part('year',  issue_date) = date_part('year',  CURRENT_DATE);

  SELECT COALESCE(SUM(total_amount), 0) INTO v_revenue_ytd
    FROM sales_invoices
   WHERE status NOT IN ('draft','cancelled')
     AND date_part('year', issue_date) = date_part('year', CURRENT_DATE);

  SELECT COALESCE(SUM(balance_due), 0) INTO v_outstanding_receivables
    FROM sales_invoices
   WHERE status = 'confirmed' AND balance_due > 0;

  SELECT COUNT(*) INTO v_overdue_invoices
    FROM sales_invoices
   WHERE status = 'confirmed' AND balance_due > 0 AND due_date < CURRENT_DATE;

  SELECT COALESCE(SUM(amount_due - amount_paid), 0) INTO v_outstanding_payables
    FROM supplier_invoices
   WHERE status NOT IN ('cancelled') AND amount_due > amount_paid;

  -- Field sales metrics (only if permission exists, else zeros)
  IF erp_has_permission('field_sales', 'view') THEN
    SELECT COUNT(DISTINCT employee_id) INTO v_active_reps
      FROM rep_work_sessions
     WHERE status = 'active' AND start_time::date = CURRENT_DATE;

    SELECT COUNT(*) INTO v_visits_today
      FROM customer_visits
     WHERE visit_date = CURRENT_DATE;

    SELECT COALESCE(SUM(si.total_amount), 0) INTO v_sales_today
      FROM sales_invoices si
     WHERE si.status != 'cancelled'
       AND si.rep_session_id IS NOT NULL
       AND si.issue_date = CURRENT_DATE;

    SELECT COUNT(DISTINCT c.id) INTO v_new_customers_today
      FROM customers c
     WHERE c.created_at::date = CURRENT_DATE;

    SELECT COUNT(*) INTO v_pending_closings
      FROM daily_closings WHERE status = 'submitted';

    SELECT COALESCE(SUM(commission_amount), 0) INTO v_pending_commission
      FROM commission_records WHERE status = 'calculated';
  ELSE
    v_active_reps := 0; v_visits_today := 0; v_sales_today := 0;
    v_new_customers_today := 0; v_pending_closings := 0; v_pending_commission := 0;
  END IF;

  RETURN jsonb_build_object(
    'inventory_value_usd',      v_inv_val,
    'low_stock_count',          v_low_stock,
    'total_skus',               v_total_skus,
    'pending_requests',         v_pending_requests,
    'draft_invoices',           v_draft_invoices,
    'unpaid_invoices',          v_unpaid_invoices,
    'expenses_ytd',             v_expenses_ytd,
    'revenue_mtd',              v_revenue_mtd,
    'revenue_ytd',              v_revenue_ytd,
    'outstanding_receivables',  v_outstanding_receivables,
    'outstanding_payables',     v_outstanding_payables,
    'overdue_invoices',         v_overdue_invoices,
    -- field sales additions
    'field_active_reps',        v_active_reps,
    'field_visits_today',       v_visits_today,
    'field_sales_today',        v_sales_today,
    'field_new_customers_today', v_new_customers_today,
    'field_pending_closings',   v_pending_closings,
    'field_pending_commission', v_pending_commission
  );
END;
$$;

-- Transfer number sequence (for UI-initiated transfers)
CREATE SEQUENCE IF NOT EXISTS rep_transfer_seq START 1;

CREATE OR REPLACE FUNCTION public.next_transfer_number()
RETURNS text LANGUAGE sql VOLATILE SECURITY DEFINER AS $$
  SELECT 'RST-' || to_char(CURRENT_DATE, 'YYYY') || '-' || lpad(nextval('rep_transfer_seq')::text, 5, '0')
$$;
