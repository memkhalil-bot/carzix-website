-- ============================================================
-- 026 — Security Hardening: SECURITY DEFINER function audit
-- ============================================================
-- Findings addressed:
--   CRITICAL: 9 financial report RPCs (024) have no internal
--             auth check — any authenticated user can read all
--             financial data regardless of ERP role.
--   CRITICAL: erp_dashboard_overview (011) has no internal
--             auth check — returns sensitive aggregate data.
--   HIGH:     process_sales_return (025) has no internal auth
--             check — any authenticated user can process returns.
--   MODERATE: ALL SECURITY DEFINER functions across migrations
--             001–025 were created without REVOKE FROM PUBLIC,
--             so the anon role (unauthenticated) could call
--             every function.
-- ============================================================

-- ── SECTION 1: Recreate unchecked financial report functions ──
-- Convert from LANGUAGE sql to plpgsql so we can raise an
-- exception (rather than returning empty rows) on auth failure.
-- All query logic is preserved verbatim.

CREATE OR REPLACE FUNCTION erp_top_products(p_limit integer DEFAULT 5)
RETURNS TABLE (
  product_name  text,
  sku           text,
  units_sold    numeric,
  revenue_qar   numeric
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public AS $$
BEGIN
  IF NOT erp_has_permission('finance', 'view') THEN
    RAISE EXCEPTION 'Permission denied: finance.view required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
    SELECT
      COALESCE(p.name, ii.description)       AS product_name,
      COALESCE(pv.sku, '—')                  AS sku,
      SUM(ii.quantity)                       AS units_sold,
      SUM(ii.line_total)                     AS revenue_qar
    FROM sales_invoice_items ii
    JOIN sales_invoices si ON si.id = ii.invoice_id
    LEFT JOIN product_variants pv ON pv.id = ii.variant_id
    LEFT JOIN products p ON p.id = pv.product_id
    WHERE si.status = 'confirmed'
      AND si.issue_date >= (CURRENT_DATE - INTERVAL '90 days')
    GROUP BY COALESCE(p.name, ii.description), COALESCE(pv.sku, '—')
    ORDER BY SUM(ii.line_total) DESC
    LIMIT p_limit;
END;
$$;

CREATE OR REPLACE FUNCTION erp_trial_balance(
  p_from date DEFAULT '2000-01-01',
  p_to   date DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  account_id    uuid,
  code          text,
  name          text,
  name_ar       text,
  account_type  text,
  total_debit   numeric,
  total_credit  numeric,
  balance       numeric
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public AS $$
BEGIN
  IF NOT erp_has_permission('finance', 'view') THEN
    RAISE EXCEPTION 'Permission denied: finance.view required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
    SELECT
      a.id,
      a.code,
      a.name,
      a.name_ar,
      a.account_type::text,
      COALESCE(SUM(l.debit_amount),  0)                                    AS total_debit,
      COALESCE(SUM(l.credit_amount), 0)                                    AS total_credit,
      CASE a.normal_balance
        WHEN 'debit'  THEN COALESCE(SUM(l.debit_amount),0) - COALESCE(SUM(l.credit_amount),0)
        WHEN 'credit' THEN COALESCE(SUM(l.credit_amount),0) - COALESCE(SUM(l.debit_amount),0)
      END                                                                  AS balance
    FROM chart_of_accounts a
    LEFT JOIN journal_entry_lines l ON l.account_id = a.id
    LEFT JOIN journal_entries je    ON je.id = l.entry_id
      AND je.status = 'posted'
      AND je.entry_date BETWEEN p_from AND p_to
    WHERE a.is_active
    GROUP BY a.id, a.code, a.name, a.name_ar, a.account_type, a.normal_balance
    ORDER BY a.code;
END;
$$;

CREATE OR REPLACE FUNCTION erp_profit_loss(
  p_from date DEFAULT (DATE_TRUNC('month', CURRENT_DATE))::date,
  p_to   date DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  section         text,
  account_code    text,
  account_name    text,
  account_name_ar text,
  amount          numeric
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public AS $$
BEGIN
  IF NOT erp_has_permission('finance', 'view') THEN
    RAISE EXCEPTION 'Permission denied: finance.view required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
    SELECT
      a.account_type::text   AS section,
      a.code                 AS account_code,
      a.name                 AS account_name,
      a.name_ar              AS account_name_ar,
      CASE a.normal_balance
        WHEN 'credit' THEN COALESCE(SUM(l.credit_amount),0) - COALESCE(SUM(l.debit_amount),0)
        WHEN 'debit'  THEN COALESCE(SUM(l.debit_amount),0) - COALESCE(SUM(l.credit_amount),0)
      END                    AS amount
    FROM chart_of_accounts a
    JOIN journal_entry_lines l ON l.account_id = a.id
    JOIN journal_entries je    ON je.id = l.entry_id
      AND je.status = 'posted'
      AND je.entry_date BETWEEN p_from AND p_to
    WHERE a.account_type IN ('revenue','expense')
      AND a.is_active
    GROUP BY a.id, a.code, a.name, a.name_ar, a.account_type, a.normal_balance
    HAVING (
      CASE a.normal_balance
        WHEN 'credit' THEN COALESCE(SUM(l.credit_amount),0) - COALESCE(SUM(l.debit_amount),0)
        WHEN 'debit'  THEN COALESCE(SUM(l.debit_amount),0) - COALESCE(SUM(l.credit_amount),0)
      END
    ) <> 0
    ORDER BY a.account_type DESC, a.code;
END;
$$;

CREATE OR REPLACE FUNCTION erp_balance_sheet(
  p_as_of date DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  section         text,
  account_code    text,
  account_name    text,
  account_name_ar text,
  balance         numeric
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public AS $$
BEGIN
  IF NOT erp_has_permission('finance', 'view') THEN
    RAISE EXCEPTION 'Permission denied: finance.view required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
    SELECT
      a.account_type::text   AS section,
      a.code                 AS account_code,
      a.name                 AS account_name,
      a.name_ar              AS account_name_ar,
      CASE a.normal_balance
        WHEN 'debit'  THEN COALESCE(SUM(l.debit_amount),0) - COALESCE(SUM(l.credit_amount),0)
        WHEN 'credit' THEN COALESCE(SUM(l.credit_amount),0) - COALESCE(SUM(l.debit_amount),0)
      END                    AS balance
    FROM chart_of_accounts a
    LEFT JOIN journal_entry_lines l ON l.account_id = a.id
    LEFT JOIN journal_entries je    ON je.id = l.entry_id
      AND je.status = 'posted'
      AND je.entry_date <= p_as_of
    WHERE a.account_type IN ('asset','liability','equity')
      AND a.is_active
    GROUP BY a.id, a.code, a.name, a.name_ar, a.account_type, a.normal_balance
    ORDER BY a.account_type, a.code;
END;
$$;

CREATE OR REPLACE FUNCTION erp_cash_flow(
  p_from date DEFAULT (DATE_TRUNC('month', CURRENT_DATE))::date,
  p_to   date DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  entry_date       date,
  reference_type   text,
  description      text,
  cash_in          numeric,
  cash_out         numeric,
  running_balance  numeric
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public AS $$
BEGIN
  IF NOT erp_has_permission('finance', 'view') THEN
    RAISE EXCEPTION 'Permission denied: finance.view required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
    WITH cash_lines AS (
      SELECT
        je.entry_date,
        je.reference_type,
        je.description,
        CASE a.normal_balance
          WHEN 'debit'  THEN l.debit_amount  - l.credit_amount
          WHEN 'credit' THEN l.credit_amount - l.debit_amount
        END AS net_movement
      FROM journal_entry_lines l
      JOIN journal_entries je    ON je.id = l.entry_id AND je.status = 'posted'
        AND je.entry_date BETWEEN p_from AND p_to
      JOIN chart_of_accounts a   ON a.id = l.account_id
      WHERE a.account_type = 'asset'
        AND LOWER(a.name) SIMILAR TO '%(cash|bank|petty)%'
    )
    SELECT
      cl.entry_date,
      COALESCE(cl.reference_type, 'manual'),
      cl.description,
      GREATEST(cl.net_movement,  0) AS cash_in,
      GREATEST(-cl.net_movement, 0) AS cash_out,
      SUM(cl.net_movement) OVER (ORDER BY cl.entry_date, cl.description) AS running_balance
    FROM cash_lines cl
    ORDER BY cl.entry_date, cl.description;
END;
$$;

CREATE OR REPLACE FUNCTION erp_ar_aging(
  p_as_of date DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  customer_id   uuid,
  customer_name text,
  current_amt   numeric,
  days_1_30     numeric,
  days_31_60    numeric,
  days_61_90    numeric,
  days_over_90  numeric,
  total_due     numeric
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public AS $$
BEGIN
  IF NOT erp_has_permission('finance', 'view') THEN
    RAISE EXCEPTION 'Permission denied: finance.view required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
    SELECT
      si.customer_id,
      si.customer_name,
      SUM(CASE WHEN (p_as_of - COALESCE(si.due_date, si.issue_date + 30)) <= 0  THEN si.amount_due ELSE 0 END) AS current_amt,
      SUM(CASE WHEN (p_as_of - COALESCE(si.due_date, si.issue_date + 30)) BETWEEN 1  AND 30  THEN si.amount_due ELSE 0 END) AS days_1_30,
      SUM(CASE WHEN (p_as_of - COALESCE(si.due_date, si.issue_date + 30)) BETWEEN 31 AND 60  THEN si.amount_due ELSE 0 END) AS days_31_60,
      SUM(CASE WHEN (p_as_of - COALESCE(si.due_date, si.issue_date + 30)) BETWEEN 61 AND 90  THEN si.amount_due ELSE 0 END) AS days_61_90,
      SUM(CASE WHEN (p_as_of - COALESCE(si.due_date, si.issue_date + 30)) > 90              THEN si.amount_due ELSE 0 END) AS days_over_90,
      SUM(si.amount_due) AS total_due
    FROM sales_invoices si
    WHERE si.status = 'confirmed'
      AND si.amount_due > 0
    GROUP BY si.customer_id, si.customer_name
    HAVING SUM(si.amount_due) > 0
    ORDER BY SUM(si.amount_due) DESC;
END;
$$;

CREATE OR REPLACE FUNCTION erp_ap_aging(
  p_as_of date DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  supplier_id   uuid,
  supplier_name text,
  current_amt   numeric,
  days_1_30     numeric,
  days_31_60    numeric,
  days_61_90    numeric,
  days_over_90  numeric,
  total_due     numeric
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public AS $$
BEGIN
  IF NOT erp_has_permission('finance', 'view') THEN
    RAISE EXCEPTION 'Permission denied: finance.view required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
    SELECT
      siv.supplier_id,
      siv.supplier_name,
      SUM(CASE WHEN (p_as_of - COALESCE(siv.due_date, siv.invoice_date + 30)) <= 0  THEN siv.amount_due ELSE 0 END) AS current_amt,
      SUM(CASE WHEN (p_as_of - COALESCE(siv.due_date, siv.invoice_date + 30)) BETWEEN 1  AND 30  THEN siv.amount_due ELSE 0 END) AS days_1_30,
      SUM(CASE WHEN (p_as_of - COALESCE(siv.due_date, siv.invoice_date + 30)) BETWEEN 31 AND 60  THEN siv.amount_due ELSE 0 END) AS days_31_60,
      SUM(CASE WHEN (p_as_of - COALESCE(siv.due_date, siv.invoice_date + 30)) BETWEEN 61 AND 90  THEN siv.amount_due ELSE 0 END) AS days_61_90,
      SUM(CASE WHEN (p_as_of - COALESCE(siv.due_date, siv.invoice_date + 30)) > 90              THEN siv.amount_due ELSE 0 END) AS days_over_90,
      SUM(siv.amount_due) AS total_due
    FROM supplier_invoices siv
    WHERE siv.status IN ('approved','partially_paid','overdue')
      AND siv.amount_due > 0
    GROUP BY siv.supplier_id, siv.supplier_name
    HAVING SUM(siv.amount_due) > 0
    ORDER BY SUM(siv.amount_due) DESC;
END;
$$;

CREATE OR REPLACE FUNCTION erp_general_ledger(
  p_account_id uuid,
  p_from       date DEFAULT '2000-01-01',
  p_to         date DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  entry_date     date,
  entry_number   text,
  description    text,
  reference_type text,
  debit          numeric,
  credit         numeric,
  balance        numeric
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public AS $$
BEGIN
  IF NOT erp_has_permission('finance', 'view') THEN
    RAISE EXCEPTION 'Permission denied: finance.view required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
    WITH opening AS (
      SELECT
        COALESCE(SUM(l.debit_amount),0) - COALESCE(SUM(l.credit_amount),0) AS opening_bal
      FROM journal_entry_lines l
      JOIN journal_entries je ON je.id = l.entry_id AND je.status = 'posted'
        AND je.entry_date < p_from
      WHERE l.account_id = p_account_id
    ),
    lines AS (
      SELECT
        je.entry_date,
        je.entry_number,
        COALESCE(l.description, je.description) AS description,
        COALESCE(je.reference_type, 'manual')   AS reference_type,
        l.debit_amount,
        l.credit_amount
      FROM journal_entry_lines l
      JOIN journal_entries je ON je.id = l.entry_id AND je.status = 'posted'
        AND je.entry_date BETWEEN p_from AND p_to
      WHERE l.account_id = p_account_id
    )
    SELECT
      lines.entry_date,
      lines.entry_number,
      lines.description,
      lines.reference_type,
      lines.debit_amount,
      lines.credit_amount,
      (SELECT opening_bal FROM opening)
        + SUM(lines.debit_amount - lines.credit_amount) OVER (ORDER BY lines.entry_date, lines.entry_number) AS balance
    FROM lines
    ORDER BY lines.entry_date, lines.entry_number;
END;
$$;

CREATE OR REPLACE FUNCTION erp_bank_reconciliation(
  p_from date DEFAULT (DATE_TRUNC('month', CURRENT_DATE))::date,
  p_to   date DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  entry_date     date,
  entry_number   text,
  description    text,
  reference_type text,
  account_code   text,
  account_name   text,
  debit          numeric,
  credit         numeric
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public AS $$
BEGIN
  IF NOT erp_has_permission('finance', 'view') THEN
    RAISE EXCEPTION 'Permission denied: finance.view required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
    SELECT
      je.entry_date,
      je.entry_number,
      COALESCE(l.description, je.description) AS description,
      COALESCE(je.reference_type, 'manual')   AS reference_type,
      a.code,
      a.name,
      l.debit_amount,
      l.credit_amount
    FROM journal_entry_lines l
    JOIN journal_entries je ON je.id = l.entry_id AND je.status = 'posted'
      AND je.entry_date BETWEEN p_from AND p_to
    JOIN chart_of_accounts a ON a.id = l.account_id
    WHERE a.account_type = 'asset'
      AND LOWER(a.name) SIMILAR TO '%(cash|bank|petty)%'
    ORDER BY je.entry_date, je.entry_number, l.sort_order;
END;
$$;

-- ── SECTION 2: Add auth guard to erp_dashboard_overview ───────

CREATE OR REPLACE FUNCTION erp_dashboard_overview()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER STABLE
AS $$
BEGIN
  IF NOT erp_has_permission('inventory', 'view') THEN
    RAISE EXCEPTION 'Permission denied: ERP access required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN (
    SELECT jsonb_build_object(
      'inventory_value_usd', (
        SELECT COALESCE(SUM(i.quantity_on_hand * i.average_cost_usd), 0)
        FROM inventory i
      ),
      'low_stock_count', (
        SELECT COUNT(*) FROM inventory
        WHERE quantity_on_hand <= minimum_stock AND minimum_stock > 0
      ),
      'total_skus', (SELECT COUNT(*) FROM product_variants WHERE is_active = true),
      'pending_requests', (
        SELECT COUNT(*) FROM product_requests
        WHERE status = 'new' AND is_test = false
      ),
      'draft_invoices', (
        SELECT COUNT(*) FROM sales_invoices
        WHERE status = 'draft' AND is_test = false
      ),
      'unpaid_invoices', (
        SELECT COALESCE(SUM(amount_due), 0) FROM sales_invoices
        WHERE status = 'confirmed' AND amount_due > 0 AND is_test = false
      ),
      'expenses_ytd', (
        SELECT COALESCE(SUM(amount_qar), 0) FROM expenses
        WHERE extract(year FROM expense_date) = extract(year FROM CURRENT_DATE)
          AND status = 'approved'
      )
    )
  );
END;
$$;

-- ── SECTION 3: Add auth guard to process_sales_return ─────────
-- Preserving exact existing logic; adding permission check only.

CREATE OR REPLACE FUNCTION process_sales_return(p_return_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public AS $$
DECLARE
  v_return      sales_returns;
  v_item        sales_return_items;
  v_inv         inventory%ROWTYPE;
  v_je_id       uuid;
  v_je_number   text;
  v_cn_id       uuid;
  v_cn_number   text;
  v_inv_cost    numeric;
BEGIN
  IF NOT erp_has_permission('sales', 'approve') THEN
    RAISE EXCEPTION 'Permission denied: sales.approve required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Load and lock the return
  SELECT * INTO v_return FROM sales_returns WHERE id = p_return_id FOR UPDATE;

  IF v_return.status NOT IN ('approved','inspected') THEN
    RAISE EXCEPTION 'Return % is in status % — must be approved or inspected to process',
      v_return.return_number, v_return.status;
  END IF;

  -- Recalculate total from items
  SELECT COALESCE(SUM(line_total), 0) INTO v_return.total_amount
  FROM sales_return_items WHERE return_id = p_return_id;

  -- Inventory adjustments for restocked items
  FOR v_item IN
    SELECT * FROM sales_return_items
    WHERE return_id = p_return_id AND disposition = 'restock'
  LOOP
    IF v_item.variant_id IS NOT NULL THEN
      PERFORM adjust_inventory(
        v_item.variant_id,
        v_item.quantity_returned,
        'return',
        p_return_id,
        'Sales return: ' || v_return.return_number
      );
    END IF;
  END LOOP;

  -- Credit note
  SELECT 'CN-RMA-' || lpad(nextval('credit_note_seq')::text, 6, '0') INTO v_cn_number;

  INSERT INTO credit_notes (
    cn_number, customer_id, customer_name, invoice_id,
    subtotal, total_amount, currency, reason_code, reason_detail,
    status, stock_returned, created_by
  )
  VALUES (
    v_cn_number,
    v_return.customer_id,
    v_return.customer_name,
    v_return.invoice_id,
    v_return.total_amount,
    v_return.total_amount,
    'QAR',
    'return',
    'Sales return ' || v_return.return_number,
    'confirmed',
    true,
    v_return.created_by
  )
  RETURNING id INTO v_cn_id;

  -- Journal entry — reverse revenue & AR
  SELECT 'JE-RMA-' || lpad(nextval('journal_entry_seq')::text, 6, '0') INTO v_je_number;

  INSERT INTO journal_entries (
    entry_number, status, entry_date,
    description, reference_type, reference_id
  )
  VALUES (
    v_je_number, 'posted', CURRENT_DATE,
    'Sales return ' || v_return.return_number || ' — credit note ' || v_cn_number,
    'sales_return', p_return_id
  )
  RETURNING id INTO v_je_id;

  -- Debit revenue (reversal), credit AR
  INSERT INTO journal_entry_lines (entry_id, account_id, debit_amount, credit_amount, sort_order)
  SELECT
    v_je_id,
    a.id,
    v_return.total_amount,
    0,
    1
  FROM chart_of_accounts a
  WHERE a.account_type = 'revenue' AND a.is_control AND a.is_active
  LIMIT 1;

  INSERT INTO journal_entry_lines (entry_id, account_id, debit_amount, credit_amount, sort_order)
  SELECT
    v_je_id,
    a.id,
    0,
    v_return.total_amount,
    2
  FROM chart_of_accounts a
  WHERE a.account_type = 'asset'
    AND LOWER(a.name) LIKE '%receivable%'
    AND a.is_active
  LIMIT 1;

  UPDATE journal_entries
  SET total_debit = v_return.total_amount, total_credit = v_return.total_amount
  WHERE id = v_je_id;

  -- Flag any commissions in the same period for review
  UPDATE commissions
  SET notes = COALESCE(notes, '') || ' [Return ' || v_return.return_number || ' — review required]'
  WHERE employee_id IN (
    SELECT e.id FROM employees e
    WHERE e.id = (SELECT created_by FROM sales_invoices WHERE id = v_return.invoice_id)
  )
  AND period_start <= (SELECT issue_date FROM sales_invoices WHERE id = v_return.invoice_id)
  AND period_end   >= (SELECT issue_date FROM sales_invoices WHERE id = v_return.invoice_id)
  AND status IN ('approved','pending');

  -- Finalise
  UPDATE sales_returns
  SET status         = 'completed',
      credit_note_id = v_cn_id,
      completed_at   = now(),
      total_amount   = v_return.total_amount
  WHERE id = p_return_id;
END;
$$;

-- ── SECTION 4: REVOKE PUBLIC from ALL SECURITY DEFINER functions
-- PostgreSQL grants EXECUTE to PUBLIC by default on CREATE FUNCTION.
-- This includes the anon role in Supabase. Revoke all, then re-grant
-- only what each role legitimately needs.

REVOKE EXECUTE ON FUNCTION next_document_number(text)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION erp_has_permission(text, permission_action)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION erp_my_employee()
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION erp_dashboard_overview()
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION erp_stock_overview()
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION record_payment(text, uuid, numeric, payment_method, date, text, text, text)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION confirm_invoice(uuid)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION adjust_inventory(uuid, uuid, numeric, inventory_txn_type, numeric, text, uuid, text)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION reserve_stock(uuid, uuid, numeric)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION release_stock_reservation(uuid, uuid, numeric)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION dispatch_delivery_note(uuid)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION apply_credit_note(uuid, uuid, numeric, text)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION record_supplier_payment(text, uuid, numeric, currency_code, numeric, payment_method, date, text, text, text)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION apply_landed_costs(uuid)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION submit_payment(numeric, payment_method, uuid, uuid, currency_code, numeric, date, text, text, text)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION verify_payment_submission(uuid, text)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION approve_payment_submission(uuid)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION refresh_target_achievement(uuid)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION calculate_commission(uuid, commission_basis)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION erp_top_products(integer)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION erp_trial_balance(date, date)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION erp_profit_loss(date, date)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION erp_balance_sheet(date)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION erp_cash_flow(date, date)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION erp_ar_aging(date)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION erp_ap_aging(date)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION erp_general_ledger(uuid, date, date)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION erp_bank_reconciliation(date, date)
  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION process_sales_return(uuid)
  FROM PUBLIC;

-- ── SECTION 5: GRANT to authenticated/anon for user-callable RPCs
-- Wrapped in DO blocks so the migration is a no-op on roles that
-- don't exist in local dev (authenticated/anon are Supabase-managed).

DO $$ BEGIN
  -- erp_has_permission is called from RLS policies which fire for any
  -- role querying ERP tables — including anon on published products.
  GRANT EXECUTE ON FUNCTION erp_has_permission(text, permission_action)
    TO authenticated, anon;

  -- erp_my_employee is called inside SECURITY DEFINER RPCs by
  -- authenticated users; needs to be callable from that chain.
  GRANT EXECUTE ON FUNCTION erp_my_employee()
    TO authenticated;

  -- ERP read/query functions — authenticated ERP employees only.
  -- Internal auth checks inside each function enforce ERP role.
  GRANT EXECUTE ON FUNCTION erp_dashboard_overview()             TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_stock_overview()                 TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_top_products(integer)            TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_trial_balance(date, date)        TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_profit_loss(date, date)          TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_balance_sheet(date)              TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_cash_flow(date, date)            TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_ar_aging(date)                   TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_ap_aging(date)                   TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_general_ledger(uuid, date, date) TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_bank_reconciliation(date, date)  TO authenticated;

  -- ERP mutation RPCs — authenticated ERP employees only.
  GRANT EXECUTE ON FUNCTION record_payment(text, uuid, numeric, payment_method, date, text, text, text)
    TO authenticated;
  GRANT EXECUTE ON FUNCTION confirm_invoice(uuid)
    TO authenticated;
  GRANT EXECUTE ON FUNCTION adjust_inventory(uuid, uuid, numeric, inventory_txn_type, numeric, text, uuid, text)
    TO authenticated;
  GRANT EXECUTE ON FUNCTION reserve_stock(uuid, uuid, numeric)
    TO authenticated;
  GRANT EXECUTE ON FUNCTION release_stock_reservation(uuid, uuid, numeric)
    TO authenticated;
  GRANT EXECUTE ON FUNCTION dispatch_delivery_note(uuid)
    TO authenticated;
  GRANT EXECUTE ON FUNCTION apply_credit_note(uuid, uuid, numeric, text)
    TO authenticated;
  GRANT EXECUTE ON FUNCTION record_supplier_payment(text, uuid, numeric, currency_code, numeric, payment_method, date, text, text, text)
    TO authenticated;
  GRANT EXECUTE ON FUNCTION apply_landed_costs(uuid)
    TO authenticated;
  GRANT EXECUTE ON FUNCTION submit_payment(numeric, payment_method, uuid, uuid, currency_code, numeric, date, text, text, text)
    TO authenticated;
  GRANT EXECUTE ON FUNCTION verify_payment_submission(uuid, text)
    TO authenticated;
  GRANT EXECUTE ON FUNCTION approve_payment_submission(uuid)
    TO authenticated;
  GRANT EXECUTE ON FUNCTION refresh_target_achievement(uuid)
    TO authenticated;
  GRANT EXECUTE ON FUNCTION calculate_commission(uuid, commission_basis)
    TO authenticated;
  GRANT EXECUTE ON FUNCTION process_sales_return(uuid)
    TO authenticated;
EXCEPTION WHEN undefined_object THEN NULL; END $$;

-- next_document_number: internal helper called only by SECURITY
-- DEFINER RPCs running as the function owner (postgres). No direct
-- access from app roles is needed or appropriate.
-- audit_trigger: PostgreSQL trigger function — not directly callable;
-- trigger machinery invokes it as the table owner. No grant needed.
