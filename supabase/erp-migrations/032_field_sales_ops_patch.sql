-- =============================================================
-- Migration 032: Patch 031 Field Sales Ops
-- Fixes three bugs in 031 and completes post_field_invoice
-- with full double-entry accounting.
--
-- Bug fixes:
--   1. calculate_invoice_commission: tax_qar → vat_amount
--   2. erp_dashboard_overview: balance_due → amount_due,
--      website_requests → product_requests, add is_test filters
--   3. post_field_invoice: add journal entries, payment recording,
--      confirmed_by/confirmed_at, inventory transaction audit trail
-- =============================================================

-- ─────────────────────────────────────────────
-- FIX 1: calculate_invoice_commission
-- Bug: queried tax_qar which does not exist; correct column is vat_amount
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
  IF NOT (erp_has_permission('field_sales', 'edit')
       OR erp_my_employee() = p_employee_id) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  -- FIX: use vat_amount instead of non-existent tax_qar
  SELECT total_amount, vat_amount, status INTO v_invoice
    FROM sales_invoices WHERE id = p_invoice_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found';
  END IF;

  v_period_month := date_trunc('month', CURRENT_DATE)::date;

  SELECT rst.* INTO v_target
    FROM rep_sales_targets rst
   WHERE rst.employee_id          = p_employee_id
     AND rst.commission_policy_id IS NOT NULL
     AND rst.period_start         <= CURRENT_DATE
     AND rst.period_end           >= CURRENT_DATE
  ORDER BY rst.period_start DESC
  LIMIT 1;

  IF v_target IS NULL THEN
    RETURN 0;
  END IF;

  SELECT * INTO v_policy FROM commission_policies WHERE id = v_target.commission_policy_id;

  IF NOT v_policy.is_active THEN
    RETURN 0;
  END IF;

  -- FIX: use vat_amount instead of non-existent tax_qar
  CASE v_policy.applies_to
    WHEN 'net_sales'    THEN v_base := v_invoice.total_amount - COALESCE(v_invoice.vat_amount, 0);
    WHEN 'gross_profit' THEN v_base := v_invoice.total_amount - COALESCE(v_invoice.vat_amount, 0);
    ELSE v_base := v_invoice.total_amount;
  END CASE;

  v_commission := GREATEST(0, v_base * v_policy.base_rate);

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
-- FIX 2 + COMPLETE: post_field_invoice
-- Adds: journal entries (revenue + COGS), payment recording,
--       confirmed_by/confirmed_at, inventory transaction audit trail.
-- New param: p_payment_method (default 'cash')
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.post_field_invoice(
  p_invoice_id      uuid,
  p_employee_id     uuid,
  p_session_id      uuid    DEFAULT NULL,
  p_visit_id        uuid    DEFAULT NULL,
  p_payment_method  text    DEFAULT 'cash'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_emp_id        uuid;
  v_invoice       record;
  v_item          record;
  v_held          numeric;
  v_commission    numeric := 0;

  -- Journal entry
  v_je_num        text;
  v_je_id         uuid;
  v_je_cogs_num   text;
  v_je_cogs_id    uuid;
  v_je_seq        bigint;

  -- Chart of accounts
  v_acct_cash     uuid;
  v_acct_bank     uuid;
  v_acct_ar       uuid;
  v_acct_revenue  uuid;
  v_acct_vat      uuid;
  v_acct_cogs     uuid;
  v_acct_inv      uuid;

  -- Debit account for revenue entry (depends on payment method)
  v_debit_acct    uuid;

  -- COGS
  v_total_cogs    numeric := 0;
  v_item_cost     numeric;
  v_txn_seq       bigint;
  v_txn_num       text;

  -- Payment
  v_idem_key      text;
BEGIN
  v_emp_id := erp_my_employee();

  IF NOT (erp_has_permission('field_sales', 'edit')
       OR v_emp_id = p_employee_id) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  -- Load invoice and validate
  SELECT id, total_amount, subtotal, discount_amount, vat_amount, status,
         is_test, invoice_number
    INTO v_invoice
    FROM sales_invoices
   WHERE id = p_invoice_id AND status = 'draft';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found or not in draft status';
  END IF;

  -- Validate payment method
  IF p_payment_method NOT IN ('cash','card','bank_transfer','credit') THEN
    RAISE EXCEPTION 'Invalid payment method: %', p_payment_method;
  END IF;

  -- ── Validate and lock custody rows ────────────────────────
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

  -- ── Load chart of accounts IDs by code ────────────────────
  SELECT id INTO v_acct_cash    FROM chart_of_accounts WHERE code = '1000' LIMIT 1;
  SELECT id INTO v_acct_bank    FROM chart_of_accounts WHERE code = '1100' LIMIT 1;
  SELECT id INTO v_acct_ar      FROM chart_of_accounts WHERE code = '1200' LIMIT 1;
  SELECT id INTO v_acct_revenue FROM chart_of_accounts WHERE code = '4000' LIMIT 1;
  SELECT id INTO v_acct_vat     FROM chart_of_accounts WHERE code = '2100' LIMIT 1;
  SELECT id INTO v_acct_cogs    FROM chart_of_accounts WHERE code = '5000' LIMIT 1;
  SELECT id INTO v_acct_inv     FROM chart_of_accounts WHERE code = '1300' LIMIT 1;

  -- Determine debit account from payment method
  v_debit_acct := CASE p_payment_method
    WHEN 'cash'          THEN COALESCE(v_acct_cash, v_acct_ar)
    WHEN 'card'          THEN COALESCE(v_acct_bank, v_acct_ar)
    WHEN 'bank_transfer' THEN COALESCE(v_acct_bank, v_acct_ar)
    ELSE v_acct_ar  -- 'credit' → accounts receivable
  END;

  -- ── Deduct from rep custody + build COGS ─────────────────
  SET LOCAL app.bypass_inventory_guard = 'true';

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

    -- Look up cost from last confirmed transfer for this rep + variant
    SELECT COALESCE(rsti.unit_cost_usd, 0) INTO v_item_cost
      FROM rep_stock_transfer_items rsti
      JOIN rep_stock_transfers rst ON rst.id = rsti.transfer_id
     WHERE rst.employee_id = p_employee_id
       AND rsti.variant_id = v_item.variant_id
       AND rst.status      = 'confirmed'
       AND rst.direction   = 'to_rep'
     ORDER BY rst.confirmed_at DESC
     LIMIT 1;

    v_total_cogs := v_total_cogs + (v_item.quantity * COALESCE(v_item_cost, 0));

    -- Inventory transaction for audit trail (sale from rep custody)
    SELECT nextval('inventory_txn_seq') INTO v_txn_seq;
    v_txn_num := 'TXN-' || lpad(v_txn_seq::text, 6, '0');

    INSERT INTO inventory_transactions (
      txn_number, txn_type, variant_id, warehouse_id, quantity,
      unit_cost_usd, reference_type, reference_id, note, performed_by
    )
    SELECT
      v_txn_num, 'sale', v_item.variant_id, rst.warehouse_id,
      -v_item.quantity, v_item_cost,
      'sales_invoice', p_invoice_id,
      'Field sale by rep ' || p_employee_id::text, v_emp_id
    FROM rep_stock_transfers rst
    WHERE rst.employee_id = p_employee_id
      AND rst.status      = 'confirmed'
      AND rst.direction   = 'to_rep'
      AND EXISTS (
        SELECT 1 FROM rep_stock_transfer_items
        WHERE transfer_id = rst.id AND variant_id = v_item.variant_id
      )
    ORDER BY rst.confirmed_at DESC
    LIMIT 1;
  END LOOP;

  -- ── Confirm invoice ────────────────────────────────────────
  UPDATE sales_invoices SET
    status         = 'confirmed',
    confirmed_by   = v_emp_id,
    confirmed_at   = now(),
    rep_session_id = p_session_id,
    visit_id       = p_visit_id,
    updated_at     = now()
  WHERE id = p_invoice_id;

  -- ── Journal Entry 1: Revenue ───────────────────────────────
  -- DR Cash/AR (total_amount)
  -- CR Product Sales (subtotal - discount_amount)
  -- CR Taxes Payable (vat_amount)
  IF v_acct_revenue IS NOT NULL AND v_debit_acct IS NOT NULL THEN
    SELECT nextval('journal_entry_seq') INTO v_je_seq;
    v_je_num := 'JE-FSI-' || lpad(v_je_seq::text, 6, '0');

    INSERT INTO journal_entries (
      entry_number, status, entry_date, description,
      reference_type, reference_id, created_by
    ) VALUES (
      v_je_num, 'draft', CURRENT_DATE,
      'Field sale: ' || v_invoice.invoice_number,
      'sales_invoice', p_invoice_id, v_emp_id
    ) RETURNING id INTO v_je_id;

    -- DR: Cash / Bank / AR = total_amount
    INSERT INTO journal_entry_lines (entry_id, account_id, debit_amount, credit_amount, description, sort_order)
    VALUES (v_je_id, v_debit_acct, v_invoice.total_amount, 0,
            'Receipt from customer', 1);

    -- CR: Product Sales = net_sales (subtotal - discount)
    INSERT INTO journal_entry_lines (entry_id, account_id, debit_amount, credit_amount, description, sort_order)
    VALUES (v_je_id, v_acct_revenue, 0,
            v_invoice.subtotal - COALESCE(v_invoice.discount_amount, 0),
            'Sales revenue', 2);

    -- CR: Taxes Payable = vat_amount (only if vat > 0)
    IF COALESCE(v_invoice.vat_amount, 0) > 0 AND v_acct_vat IS NOT NULL THEN
      INSERT INTO journal_entry_lines (entry_id, account_id, debit_amount, credit_amount, description, sort_order)
      VALUES (v_je_id, v_acct_vat, 0, v_invoice.vat_amount,
              'VAT collected', 3);
    END IF;

    -- Post: triggers enforce_journal_balance which verifies DR = CR
    UPDATE journal_entries
      SET status    = 'posted',
          posted_by = v_emp_id
     WHERE id = v_je_id;
  END IF;

  -- ── Journal Entry 2: COGS ─────────────────────────────────
  -- DR Cost of Goods Sold (cogs)
  -- CR Inventory (cogs)
  IF v_total_cogs > 0 AND v_acct_cogs IS NOT NULL AND v_acct_inv IS NOT NULL THEN
    SELECT nextval('journal_entry_seq') INTO v_je_seq;
    v_je_cogs_num := 'JE-FSC-' || lpad(v_je_seq::text, 6, '0');

    INSERT INTO journal_entries (
      entry_number, status, entry_date, description,
      reference_type, reference_id, created_by
    ) VALUES (
      v_je_cogs_num, 'draft', CURRENT_DATE,
      'Field sale COGS: ' || v_invoice.invoice_number,
      'sales_invoice', p_invoice_id, v_emp_id
    ) RETURNING id INTO v_je_cogs_id;

    INSERT INTO journal_entry_lines (entry_id, account_id, debit_amount, credit_amount, description, sort_order)
    VALUES (v_je_cogs_id, v_acct_cogs, v_total_cogs, 0, 'Cost of goods sold', 1);

    INSERT INTO journal_entry_lines (entry_id, account_id, debit_amount, credit_amount, description, sort_order)
    VALUES (v_je_cogs_id, v_acct_inv, 0, v_total_cogs, 'Inventory reduction', 2);

    UPDATE journal_entries
      SET status    = 'posted',
          posted_by = v_emp_id
     WHERE id = v_je_cogs_id;
  END IF;

  -- ── Payment recording (cash / card / bank_transfer) ────────
  -- Reps cannot call record_payment (requires finance.create).
  -- We replicate the core logic here inside the SECURITY DEFINER context.
  IF p_payment_method IN ('cash', 'card', 'bank_transfer') THEN
    v_idem_key := 'fsi-' || p_invoice_id::text;

    -- Idempotency guard
    IF NOT EXISTS (SELECT 1 FROM sales_payments WHERE idempotency_key = v_idem_key) THEN
      INSERT INTO sales_payments (
        idempotency_key, invoice_id, amount, currency, method,
        payment_date, notes, posted_by
      ) VALUES (
        v_idem_key, p_invoice_id, v_invoice.total_amount, 'QAR',
        p_payment_method::payment_method,
        CURRENT_DATE,
        'Field sale — ' || p_payment_method,
        v_emp_id
      );

      SET LOCAL app.bypass_financial_guard = 'true';
      UPDATE sales_invoices
         SET amount_paid = amount_paid + v_invoice.total_amount
       WHERE id = p_invoice_id;
    END IF;
  END IF;

  -- ── Commission ────────────────────────────────────────────
  v_commission := calculate_invoice_commission(p_invoice_id, p_employee_id);

  RETURN jsonb_build_object(
    'invoice_id',      p_invoice_id,
    'invoice_number',  v_invoice.invoice_number,
    'status',          'confirmed',
    'payment_method',  p_payment_method,
    'total_amount',    v_invoice.total_amount,
    'cogs',            v_total_cogs,
    'commission',      v_commission,
    'journal_revenue', v_je_id,
    'journal_cogs',    v_je_cogs_id
  );
END;
$$;

-- ─────────────────────────────────────────────
-- FIX 3: erp_dashboard_overview
-- Bugs: website_requests → product_requests,
--       balance_due → amount_due,
--       missing is_test = false filters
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
  SELECT COALESCE(SUM(i.quantity_on_hand * i.average_cost_usd), 0),
         COUNT(*) FILTER (WHERE i.quantity_on_hand <= COALESCE(pv.reorder_level, 5)),
         COUNT(DISTINCT i.variant_id)
    INTO v_inv_val, v_low_stock, v_total_skus
    FROM inventory i
    LEFT JOIN product_variants pv ON pv.id = i.variant_id;

  -- FIX: product_requests (not website_requests)
  SELECT COUNT(*) INTO v_pending_requests
    FROM product_requests WHERE status = 'new';

  -- FIX: amount_due (generated column) instead of non-existent balance_due
  -- FIX: is_test = false
  SELECT COUNT(*) FILTER (WHERE status = 'draft' AND is_test = false),
         COUNT(*) FILTER (WHERE status = 'confirmed' AND amount_due > 0 AND is_test = false)
    INTO v_draft_invoices, v_unpaid_invoices
    FROM sales_invoices;

  SELECT COALESCE(SUM(amount), 0) INTO v_expenses_ytd
    FROM expenses
   WHERE date_part('year', expense_date) = date_part('year', CURRENT_DATE);

  -- FIX: is_test = false
  SELECT COALESCE(SUM(total_amount), 0) INTO v_revenue_mtd
    FROM sales_invoices
   WHERE status NOT IN ('draft','cancelled')
     AND is_test = false
     AND date_part('month', issue_date) = date_part('month', CURRENT_DATE)
     AND date_part('year',  issue_date) = date_part('year',  CURRENT_DATE);

  SELECT COALESCE(SUM(total_amount), 0) INTO v_revenue_ytd
    FROM sales_invoices
   WHERE status NOT IN ('draft','cancelled')
     AND is_test = false
     AND date_part('year', issue_date) = date_part('year', CURRENT_DATE);

  -- FIX: amount_due (generated column) + is_test = false
  SELECT COALESCE(SUM(amount_due), 0) INTO v_outstanding_receivables
    FROM sales_invoices
   WHERE status = 'confirmed' AND amount_due > 0 AND is_test = false;

  SELECT COUNT(*) INTO v_overdue_invoices
    FROM sales_invoices
   WHERE status = 'confirmed' AND amount_due > 0
     AND is_test = false AND due_date < CURRENT_DATE;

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
       AND si.is_test = false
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
