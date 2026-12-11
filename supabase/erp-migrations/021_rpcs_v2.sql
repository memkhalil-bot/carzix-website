-- RPCs v2: new and corrected RPCs for modules added in 014–019
-- All functions are SECURITY DEFINER and enforce permissions before mutations.

-- ───────────────────────────────────────────────────────
-- RESERVE STOCK (sales order confirmation)
-- Creates a reservation against a specific order item + warehouse.
-- Uses quantity_reserved column on inventory (already exists).
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION reserve_stock(
  p_order_item_id  uuid,
  p_warehouse_id   uuid,
  p_quantity       numeric
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_variant_id  uuid;
  v_avail       numeric;
BEGIN
  IF NOT erp_has_permission('inventory', 'edit') THEN
    RAISE EXCEPTION 'Permission denied: inventory.edit required';
  END IF;

  SELECT variant_id INTO v_variant_id
  FROM sales_order_items WHERE id = p_order_item_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sales order item % not found', p_order_item_id;
  END IF;

  -- Available = on_hand - already_reserved
  SELECT quantity_on_hand - quantity_reserved INTO v_avail
  FROM inventory
  WHERE variant_id = v_variant_id AND warehouse_id = p_warehouse_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No inventory record for variant % in warehouse %', v_variant_id, p_warehouse_id;
  END IF;

  IF v_avail < p_quantity THEN
    RAISE EXCEPTION 'Insufficient stock: available=%, requested=%', v_avail, p_quantity;
  END IF;

  -- Update inventory reservation (not actual quantity)
  SET LOCAL app.bypass_inventory_guard = 'true';
  UPDATE inventory
  SET quantity_reserved = quantity_reserved + p_quantity,
      updated_at = now()
  WHERE variant_id = v_variant_id AND warehouse_id = p_warehouse_id;

  -- Track on order item
  UPDATE sales_order_items
  SET quantity_reserved = quantity_reserved + p_quantity
  WHERE id = p_order_item_id;
END;
$$;

-- ───────────────────────────────────────────────────────
-- RELEASE STOCK RESERVATION
-- Called when a sales order is cancelled or a reservation is reduced.
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION release_stock_reservation(
  p_order_item_id  uuid,
  p_warehouse_id   uuid,
  p_quantity       numeric
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_variant_id  uuid;
BEGIN
  IF NOT erp_has_permission('inventory', 'edit') THEN
    RAISE EXCEPTION 'Permission denied: inventory.edit required';
  END IF;

  SELECT variant_id INTO v_variant_id
  FROM sales_order_items WHERE id = p_order_item_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sales order item % not found', p_order_item_id;
  END IF;

  SET LOCAL app.bypass_inventory_guard = 'true';
  UPDATE inventory
  SET quantity_reserved = GREATEST(0, quantity_reserved - p_quantity),
      updated_at = now()
  WHERE variant_id = v_variant_id AND warehouse_id = p_warehouse_id;

  UPDATE sales_order_items
  SET quantity_reserved = GREATEST(0, quantity_reserved - p_quantity)
  WHERE id = p_order_item_id;
END;
$$;

-- ───────────────────────────────────────────────────────
-- DISPATCH DELIVERY NOTE
-- Marks a delivery note as dispatched and reduces actual inventory
-- (releasing reservation and committing the outbound transaction).
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION dispatch_delivery_note(p_dn_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_item       record;
  v_wh_id      uuid;
BEGIN
  IF NOT erp_has_permission('inventory', 'edit') THEN
    RAISE EXCEPTION 'Permission denied: inventory.edit required';
  END IF;

  SELECT warehouse_id INTO v_wh_id
  FROM delivery_notes WHERE id = p_dn_id AND status IN ('picking','packed');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery note not found or not in picking/packed status';
  END IF;

  FOR v_item IN
    SELECT * FROM delivery_note_items WHERE dn_id = p_dn_id
  LOOP
    -- Reduce inventory (actual outbound) using adjust_inventory RPC
    PERFORM adjust_inventory(
      v_item.variant_id,
      v_wh_id,
      -v_item.quantity_dispatched,
      'sale'::inventory_txn_type,
      NULL,  -- no cost on outbound (use existing average)
      'delivery_note',
      p_dn_id,
      'Dispatched via DN ' || (SELECT dn_number FROM delivery_notes WHERE id = p_dn_id)
    );

    -- Release reservation
    IF v_item.order_item_id IS NOT NULL THEN
      PERFORM release_stock_reservation(
        v_item.order_item_id,
        v_wh_id,
        v_item.quantity_dispatched
      );
      -- Update delivered quantity on order item
      UPDATE sales_order_items
      SET quantity_delivered = quantity_delivered + v_item.quantity_dispatched
      WHERE id = v_item.order_item_id;
    ELSE
      -- No order item — just release from inventory directly
      SET LOCAL app.bypass_inventory_guard = 'true';
      UPDATE inventory
      SET quantity_reserved = GREATEST(0, quantity_reserved - v_item.quantity_dispatched),
          updated_at = now()
      WHERE variant_id = v_item.variant_id AND warehouse_id = v_wh_id;
    END IF;
  END LOOP;

  -- Mark delivery note as dispatched
  UPDATE delivery_notes
  SET status = 'dispatched',
      dispatched_by = erp_my_employee(),
      dispatched_at = now(),
      dispatch_date = CURRENT_DATE
  WHERE id = p_dn_id;
END;
$$;

-- ───────────────────────────────────────────────────────
-- APPLY CREDIT NOTE TO INVOICE
-- Reduces invoice's amount_due by applying a credit note.
-- Does NOT create a cash payment — credit is a separate accounting entry.
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION apply_credit_note(
  p_cn_id       uuid,
  p_invoice_id  uuid,
  p_amount      numeric,
  p_note        text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_app_id       uuid;
  v_cn_remaining numeric;
  v_inv_due      numeric;
BEGIN
  IF NOT erp_has_permission('finance', 'create') THEN
    RAISE EXCEPTION 'Permission denied: finance.create required';
  END IF;

  -- Validate credit note
  SELECT amount_remaining INTO v_cn_remaining
  FROM credit_notes
  WHERE id = p_cn_id AND status = 'confirmed';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Credit note % not found or not confirmed', p_cn_id;
  END IF;
  IF p_amount > v_cn_remaining THEN
    RAISE EXCEPTION 'Application amount % exceeds credit note remaining balance %', p_amount, v_cn_remaining;
  END IF;

  -- Validate invoice
  SELECT amount_due INTO v_inv_due
  FROM sales_invoices
  WHERE id = p_invoice_id AND status = 'confirmed';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice % not found or not confirmed', p_invoice_id;
  END IF;
  IF p_amount > v_inv_due THEN
    RAISE EXCEPTION 'Application amount % exceeds invoice amount due %', p_amount, v_inv_due;
  END IF;

  -- Insert application record
  INSERT INTO credit_note_applications (cn_id, invoice_id, amount_applied, applied_by, note)
  VALUES (p_cn_id, p_invoice_id, p_amount, erp_my_employee(), p_note)
  ON CONFLICT (cn_id, invoice_id) DO NOTHING
  RETURNING id INTO v_app_id;

  IF v_app_id IS NULL THEN
    RAISE EXCEPTION 'Credit note % already applied to invoice %', p_cn_id, p_invoice_id;
  END IF;

  -- Update credit note applied amount
  SET LOCAL app.bypass_financial_guard = 'true';
  UPDATE credit_notes
  SET amount_applied = amount_applied + p_amount
  WHERE id = p_cn_id;

  -- Reduce invoice amount_paid (treat credit as a payment for balance purposes)
  SET LOCAL app.bypass_financial_guard = 'true';
  UPDATE sales_invoices
  SET amount_paid = amount_paid + p_amount
  WHERE id = p_invoice_id;

  RETURN v_app_id;
END;
$$;

-- ───────────────────────────────────────────────────────
-- RECORD SUPPLIER PAYMENT
-- Posts an AP payment after verification/approval.
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION record_supplier_payment(
  p_idempotency_key  text,
  p_si_id            uuid,
  p_amount           numeric,
  p_currency         currency_code,
  p_exchange_rate    numeric,
  p_method           payment_method,
  p_payment_date     date DEFAULT CURRENT_DATE,
  p_bank_reference   text DEFAULT NULL,
  p_evidence_url     text DEFAULT NULL,
  p_notes            text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_payment_id  uuid;
  v_sp_number   text;
  v_seq         bigint;
  v_total       numeric;
  v_amount_qar  numeric;
BEGIN
  IF NOT erp_has_permission('finance', 'create') THEN
    RAISE EXCEPTION 'Permission denied: finance.create required';
  END IF;

  -- Idempotency
  SELECT id INTO v_payment_id FROM supplier_payments WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN v_payment_id; END IF;

  -- Validate supplier invoice
  SELECT total_amount INTO v_total
  FROM supplier_invoices WHERE id = p_si_id AND status NOT IN ('cancelled','paid');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Supplier invoice % not found or already paid/cancelled', p_si_id;
  END IF;

  SELECT nextval('supplier_payment_seq') INTO v_seq;
  v_sp_number  := 'SP-' || to_char(CURRENT_DATE, 'YYYY') || '-' || lpad(v_seq::text, 4, '0');
  v_amount_qar := p_amount * p_exchange_rate;

  INSERT INTO supplier_payments (
    idempotency_key, sp_number, si_id, amount, currency, exchange_rate,
    amount_qar, method, payment_date, bank_reference, evidence_url, notes, posted_by
  ) VALUES (
    p_idempotency_key, v_sp_number, p_si_id, p_amount, p_currency, p_exchange_rate,
    v_amount_qar, p_method, p_payment_date, p_bank_reference, p_evidence_url, p_notes,
    erp_my_employee()
  ) RETURNING id INTO v_payment_id;

  SET LOCAL app.bypass_financial_guard = 'true';
  UPDATE supplier_invoices
  SET amount_paid = amount_paid + p_amount,
      status = CASE
        WHEN amount_paid + p_amount >= total_amount THEN 'paid'::supplier_inv_status
        ELSE 'partially_paid'::supplier_inv_status
      END
  WHERE id = p_si_id;

  RETURN v_payment_id;
END;
$$;

-- ───────────────────────────────────────────────────────
-- APPLY LANDED COSTS
-- Distributes landed cost amounts across GRN items and updates average_cost_usd.
-- Must be called after GRN is confirmed.
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION apply_landed_costs(p_lc_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_lc          record;
  v_line        record;
  v_base_value  numeric;
  v_total_value numeric := 0;
  v_lc_per_unit numeric;
  v_new_avg     numeric;
  v_wh_id       uuid;
BEGIN
  IF NOT erp_has_permission('procurement', 'edit') THEN
    RAISE EXCEPTION 'Permission denied: procurement.edit required';
  END IF;

  SELECT * INTO v_lc FROM landed_costs WHERE id = p_lc_id AND status = 'draft';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Landed cost % not found or already applied', p_lc_id;
  END IF;

  -- Compute total base value for proportional allocation (by_value method)
  IF v_lc.allocation_method = 'by_value' THEN
    SELECT SUM(quantity_received * base_cost_usd) INTO v_total_value
    FROM landed_cost_lines WHERE lc_id = p_lc_id;
    IF COALESCE(v_total_value, 0) = 0 THEN
      RAISE EXCEPTION 'Cannot allocate by value: total base value is zero';
    END IF;
  END IF;

  -- Get warehouse from GRN
  SELECT warehouse_id INTO v_wh_id FROM goods_receipts WHERE id = v_lc.grn_id;

  FOR v_line IN SELECT * FROM landed_cost_lines WHERE lc_id = p_lc_id LOOP
    v_base_value := v_line.quantity_received * v_line.base_cost_usd;

    -- Calculate allocated landed cost for this line
    v_lc_per_unit := CASE v_lc.allocation_method
      WHEN 'by_value'    THEN (v_lc.total_amount_usd * v_base_value / v_total_value)
                               / NULLIF(v_line.quantity_received, 0)
      WHEN 'by_quantity' THEN v_lc.total_amount_usd
                               / (SELECT SUM(quantity_received) FROM landed_cost_lines WHERE lc_id = p_lc_id)
      ELSE v_line.landed_cost_per_unit  -- manual: already set
    END;

    -- Update line with final numbers
    UPDATE landed_cost_lines SET
      allocated_amount_usd = v_lc_per_unit * v_line.quantity_received,
      landed_cost_per_unit = v_lc_per_unit,
      total_unit_cost_usd  = v_line.base_cost_usd + v_lc_per_unit
    WHERE id = v_line.id;

    -- Update inventory weighted average to include landed cost
    SET LOCAL app.bypass_inventory_guard = 'true';
    UPDATE inventory inv SET
      average_cost_usd = (
        (inv.quantity_on_hand * inv.average_cost_usd
         + v_line.quantity_received * v_lc_per_unit)
        / NULLIF(inv.quantity_on_hand, 0)
      ),
      updated_at = now()
    WHERE inv.variant_id   = v_line.variant_id
      AND inv.warehouse_id = v_wh_id;
  END LOOP;

  -- Mark as applied
  UPDATE landed_costs
  SET status     = 'confirmed',
      applied_at = now(),
      applied_by = erp_my_employee()
  WHERE id = p_lc_id;
END;
$$;

-- ───────────────────────────────────────────────────────
-- SUBMIT PAYMENT (creates payment submission for review)
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION submit_payment(
  p_amount        numeric,
  p_method        payment_method,
  p_invoice_id    uuid DEFAULT NULL,
  p_si_id         uuid DEFAULT NULL,
  p_currency      currency_code DEFAULT 'QAR',
  p_exchange_rate numeric DEFAULT 1.0,
  p_payment_date  date DEFAULT CURRENT_DATE,
  p_bank_reference text DEFAULT NULL,
  p_evidence_url  text DEFAULT NULL,
  p_notes         text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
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
$$;

-- ───────────────────────────────────────────────────────
-- VERIFY PAYMENT SUBMISSION (finance team)
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION verify_payment_submission(
  p_submission_id  uuid,
  p_note           text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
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
$$;

-- ───────────────────────────────────────────────────────
-- APPROVE AND POST PAYMENT SUBMISSION
-- Creates the actual payment record and updates invoice amount_paid.
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION approve_payment_submission(p_submission_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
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
$$;
