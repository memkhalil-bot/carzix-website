-- ============================================================
-- 024 — Financial Report RPCs + erp_top_products
-- ============================================================

-- ── erp_top_products ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION erp_top_products(p_limit integer DEFAULT 5)
RETURNS TABLE (
  product_name  text,
  sku           text,
  units_sold    numeric,
  revenue_qar   numeric
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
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
  ORDER BY revenue_qar DESC
  LIMIT p_limit;
$$;

-- ── Trial Balance ────────────────────────────────────────────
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
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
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
$$;

-- ── Profit & Loss Statement ──────────────────────────────────
CREATE OR REPLACE FUNCTION erp_profit_loss(
  p_from date DEFAULT (DATE_TRUNC('month', CURRENT_DATE))::date,
  p_to   date DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  section       text,
  account_code  text,
  account_name  text,
  account_name_ar text,
  amount        numeric
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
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
$$;

-- ── Balance Sheet ────────────────────────────────────────────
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
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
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
$$;

-- ── Cash Flow (direct method — cash account movements) ───────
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
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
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
    entry_date,
    COALESCE(reference_type, 'manual'),
    description,
    GREATEST(net_movement,  0) AS cash_in,
    GREATEST(-net_movement, 0) AS cash_out,
    SUM(net_movement) OVER (ORDER BY entry_date, description) AS running_balance
  FROM cash_lines
  ORDER BY entry_date, description;
$$;

-- ── AR Aging ────────────────────────────────────────────────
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
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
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
$$;

-- ── AP Aging ────────────────────────────────────────────────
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
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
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
$$;

-- ── General Ledger ───────────────────────────────────────────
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
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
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
    entry_date,
    entry_number,
    description,
    reference_type,
    debit_amount,
    credit_amount,
    (SELECT opening_bal FROM opening)
      + SUM(debit_amount - credit_amount) OVER (ORDER BY entry_date, entry_number) AS balance
  FROM lines
  ORDER BY entry_date, entry_number;
$$;

-- ── Bank Reconciliation ──────────────────────────────────────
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
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public AS $$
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
$$;

-- Grant execute to authenticated role (Supabase; no-op on local dev)
DO $$ BEGIN
  GRANT EXECUTE ON FUNCTION erp_top_products(integer)            TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_trial_balance(date, date)        TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_profit_loss(date, date)          TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_balance_sheet(date)              TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_cash_flow(date, date)            TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_ar_aging(date)                   TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_ap_aging(date)                   TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_general_ledger(uuid, date, date) TO authenticated;
  GRANT EXECUTE ON FUNCTION erp_bank_reconciliation(date, date)  TO authenticated;
EXCEPTION WHEN undefined_object THEN NULL; END $$;
