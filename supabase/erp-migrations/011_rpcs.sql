-- Secure RPCs: all financial mutations go through here, never direct table writes

-- ───────────────────────────────────────────────────────
-- POST A SALES PAYMENT
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION record_payment(
  p_idempotency_key text,
  p_invoice_id      uuid,
  p_amount          numeric,
  p_method          payment_method,
  p_payment_date    date DEFAULT CURRENT_DATE,
  p_reference       text DEFAULT NULL,
  p_evidence_url    text DEFAULT NULL,
  p_notes           text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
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
$$;

-- ───────────────────────────────────────────────────────
-- CONFIRM A SALES INVOICE (draft → confirmed)
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION confirm_invoice(p_invoice_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF NOT erp_has_permission('sales', 'approve') THEN
    RAISE EXCEPTION 'Permission denied: sales.approve required';
  END IF;

  UPDATE sales_invoices
  SET status = 'confirmed',
      confirmed_by = erp_my_employee(),
      confirmed_at = now()
  WHERE id = p_invoice_id AND status = 'draft';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found or not in draft status';
  END IF;
END;
$$;

-- ───────────────────────────────────────────────────────
-- ADJUST INVENTORY (audit-safe)
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION adjust_inventory(
  p_variant_id   uuid,
  p_warehouse_id uuid,
  p_quantity     numeric,  -- positive = add, negative = remove
  p_txn_type     inventory_txn_type,
  p_unit_cost_usd numeric DEFAULT NULL,
  p_reference_type text DEFAULT NULL,
  p_reference_id  uuid DEFAULT NULL,
  p_note         text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_txn_id    uuid;
  v_txn_num   text;
  v_seq       bigint;
BEGIN
  IF NOT erp_has_permission('inventory', 'edit') THEN
    RAISE EXCEPTION 'Permission denied: inventory.edit required';
  END IF;

  SELECT nextval('inventory_txn_seq') INTO v_seq;
  v_txn_num := 'TXN-' || lpad(v_seq::text, 6, '0');

  INSERT INTO inventory_transactions (
    txn_number, txn_type, variant_id, warehouse_id, quantity,
    unit_cost_usd, reference_type, reference_id, note, performed_by
  ) VALUES (
    v_txn_num, p_txn_type, p_variant_id, p_warehouse_id, p_quantity,
    p_unit_cost_usd, p_reference_type, p_reference_id, p_note, erp_my_employee()
  ) RETURNING id INTO v_txn_id;

  -- UPDATE existing row first (avoids triggering qty_non_negative CHECK on INSERT row values).
  -- PostgreSQL evaluates CHECK constraints against the INSERT tuple before ON CONFLICT DO UPDATE
  -- resolves, so inserting quantity=-1 violates qty_non_negative even when the row has stock.
  SET LOCAL app.bypass_inventory_guard = 'true';
  UPDATE inventory SET
    average_cost_usd = CASE
      WHEN p_quantity > 0 AND p_unit_cost_usd IS NOT NULL
        THEN (quantity_on_hand * average_cost_usd + p_quantity * p_unit_cost_usd)
             / NULLIF(quantity_on_hand + p_quantity, 0)
      ELSE average_cost_usd
    END,
    quantity_on_hand = quantity_on_hand + p_quantity,
    updated_at       = now()
  WHERE variant_id   = p_variant_id
    AND warehouse_id = p_warehouse_id;

  IF NOT FOUND THEN
    INSERT INTO inventory (variant_id, warehouse_id, quantity_on_hand, average_cost_usd)
    VALUES (p_variant_id, p_warehouse_id, p_quantity, COALESCE(p_unit_cost_usd, 0));
  END IF;

  RETURN v_txn_id;
END;
$$;

-- Sequence for txn numbers
CREATE SEQUENCE IF NOT EXISTS inventory_txn_seq START 1;

-- ───────────────────────────────────────────────────────
-- DASHBOARD OVERVIEW (single call for home screen stats)
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION erp_dashboard_overview()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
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
  );
$$;

-- ───────────────────────────────────────────────────────
-- STOCK OVERVIEW (for inventory module)
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION erp_stock_overview()
RETURNS TABLE (
  variant_id        uuid,
  sku               text,
  product_name      text,
  product_name_ar   text,
  size              text,
  quantity_on_hand  numeric,
  minimum_stock     numeric,
  average_cost_usd  numeric,
  stock_value_usd   numeric,
  is_low_stock      boolean,
  warehouse_name    text
)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT
    pv.id,
    pv.sku,
    p.name,
    p.name_ar,
    pv.size,
    i.quantity_on_hand,
    i.minimum_stock,
    i.average_cost_usd,
    i.quantity_on_hand * i.average_cost_usd,
    i.quantity_on_hand <= i.minimum_stock AND i.minimum_stock > 0,
    w.name
  FROM inventory i
  JOIN product_variants pv ON pv.id = i.variant_id
  JOIN products p ON p.id = pv.product_id
  JOIN warehouses w ON w.id = i.warehouse_id
  WHERE erp_has_permission('inventory', 'view')
  ORDER BY p.name, pv.size;
$$;
