-- ============================================================
-- 025 — Sales Returns / RMA Workflow
-- ============================================================

-- ── Enums ────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE return_status AS ENUM (
    'draft','pending_approval','approved','inspected','completed','cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE return_reason AS ENUM (
    'defective','wrong_item','customer_changed_mind','damaged_in_transit','other'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE return_disposition AS ENUM (
    'restock','damaged','rejected','pending_inspection'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Sales Return header ──────────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS return_seq START 1;

CREATE TABLE IF NOT EXISTS sales_returns (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  return_number    text NOT NULL UNIQUE
                     DEFAULT ('RMA-' || lpad(nextval('return_seq')::text, 6, '0')),
  invoice_id       uuid NOT NULL REFERENCES sales_invoices(id) ON DELETE RESTRICT,
  customer_id      uuid REFERENCES customers(id),
  customer_name    text NOT NULL,
  status           return_status NOT NULL DEFAULT 'draft',
  reason           return_reason NOT NULL DEFAULT 'other',
  reason_notes     text,
  total_amount     numeric(14,3) NOT NULL DEFAULT 0,
  credit_note_id   uuid REFERENCES credit_notes(id),
  approved_by      uuid REFERENCES employees(id),
  approved_at      timestamptz,
  inspected_by     uuid REFERENCES employees(id),
  inspected_at     timestamptz,
  completed_at     timestamptz,
  created_by       uuid REFERENCES employees(id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT return_total_non_negative CHECK (total_amount >= 0)
);

-- ── Sales Return line items ──────────────────────────────────
CREATE TABLE IF NOT EXISTS sales_return_items (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  return_id        uuid NOT NULL REFERENCES sales_returns(id) ON DELETE CASCADE,
  invoice_item_id  uuid REFERENCES sales_invoice_items(id),
  variant_id       uuid REFERENCES product_variants(id),
  description      text NOT NULL,
  quantity_returned numeric(12,3) NOT NULL CHECK (quantity_returned > 0),
  unit_price       numeric(12,3) NOT NULL CHECK (unit_price >= 0),
  line_total       numeric(14,3) NOT NULL,
  disposition      return_disposition NOT NULL DEFAULT 'pending_inspection',
  inspection_notes text,
  sort_order       integer NOT NULL DEFAULT 0
);

-- Prevent returning more than was invoiced on the same invoice item
CREATE OR REPLACE FUNCTION check_return_quantity()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_original_qty  numeric;
  v_returned_qty  numeric;
BEGIN
  IF NEW.invoice_item_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT quantity INTO v_original_qty
  FROM sales_invoice_items WHERE id = NEW.invoice_item_id;

  SELECT COALESCE(SUM(sri.quantity_returned), 0) INTO v_returned_qty
  FROM sales_return_items sri
  JOIN sales_returns sr ON sr.id = sri.return_id
  WHERE sri.invoice_item_id = NEW.invoice_item_id
    AND sr.status NOT IN ('cancelled')
    AND sri.id <> NEW.id;

  IF v_returned_qty + NEW.quantity_returned > v_original_qty THEN
    RAISE EXCEPTION 'Cannot return %.3f units: only %.3f remain returnable (%.3f already returned)',
      NEW.quantity_returned, v_original_qty - v_returned_qty, v_returned_qty;
  END IF;
  RETURN NEW;
END;
$$;

DO $$ BEGIN
  CREATE TRIGGER sales_return_items_qty_check
    BEFORE INSERT OR UPDATE ON sales_return_items
    FOR EACH ROW EXECUTE FUNCTION check_return_quantity();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TRIGGER sales_returns_updated_at
    BEFORE UPDATE ON sales_returns
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── RLS ──────────────────────────────────────────────────────
ALTER TABLE sales_returns       ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_return_items  ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN CREATE POLICY "returns_read"   ON sales_returns FOR SELECT USING (erp_has_permission('sales','view')); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE POLICY "returns_insert" ON sales_returns FOR INSERT WITH CHECK (erp_has_permission('sales','create')); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE POLICY "returns_update" ON sales_returns FOR UPDATE USING (erp_has_permission('sales','edit')); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE POLICY "returns_delete" ON sales_returns FOR DELETE USING (erp_has_permission('sales','delete')); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE POLICY "return_items_read"   ON sales_return_items FOR SELECT USING (erp_has_permission('sales','view')); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE POLICY "return_items_insert" ON sales_return_items FOR INSERT WITH CHECK (erp_has_permission('sales','create')); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE POLICY "return_items_update" ON sales_return_items FOR UPDATE USING (erp_has_permission('sales','edit')); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE POLICY "return_items_delete" ON sales_return_items FOR DELETE USING (erp_has_permission('sales','delete')); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Journal entry sequence (not created in earlier migrations)
CREATE SEQUENCE IF NOT EXISTS journal_entry_seq START 1;

-- ── process_sales_return RPC ─────────────────────────────────
-- Atomically:
--   1. Validates quantities
--   2. Creates inventory adjustments for restocked items
--   3. Creates credit note for the return value
--   4. Posts reversal journal entries
--   5. Marks commission for adjustment (sets flag in notes)
--   6. Transitions return to 'completed'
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
  -- Load and lock the return
  SELECT * INTO v_return FROM sales_returns WHERE id = p_return_id FOR UPDATE;

  IF v_return.status NOT IN ('approved','inspected') THEN
    RAISE EXCEPTION 'Return % is in status % — must be approved or inspected to process',
      v_return.return_number, v_return.status;
  END IF;

  -- Recalculate total from items
  SELECT COALESCE(SUM(line_total), 0) INTO v_return.total_amount
  FROM sales_return_items WHERE return_id = p_return_id;

  -- ── 1. Inventory adjustments for restocked items ──────────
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

  -- ── 2. Credit note ────────────────────────────────────────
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

  -- ── 3. Journal entry — reverse revenue & AR ───────────────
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

  -- ── 4. Flag commissions for adjustment ───────────────────
  -- Mark any approved/paid commissions in the same period for review
  UPDATE commissions
  SET notes = COALESCE(notes, '') || ' [Return ' || v_return.return_number || ' — review required]'
  WHERE employee_id IN (
    SELECT e.id FROM employees e
    WHERE e.id = (SELECT created_by FROM sales_invoices WHERE id = v_return.invoice_id)
  )
  AND period_start <= (SELECT issue_date FROM sales_invoices WHERE id = v_return.invoice_id)
  AND period_end   >= (SELECT issue_date FROM sales_invoices WHERE id = v_return.invoice_id)
  AND status IN ('approved','pending');

  -- ── 5. Finalise ──────────────────────────────────────────
  UPDATE sales_returns
  SET
    status         = 'completed',
    credit_note_id = v_cn_id,
    completed_at   = now(),
    total_amount   = v_return.total_amount
  WHERE id = p_return_id;

END;
$$;

DO $$ BEGIN
  GRANT EXECUTE ON FUNCTION process_sales_return(uuid) TO authenticated;
EXCEPTION WHEN undefined_object THEN NULL; END $$;
