-- ============================================================
-- Phase 6: Returns & Exchanges Full Lifecycle
-- Section 09 of CARZIX ERP Enhancement Requirements
-- ============================================================

-- Step 1: Add 'in_transit' status to return_status enum
ALTER TYPE return_status ADD VALUE IF NOT EXISTS 'in_transit' AFTER 'approved';

-- Step 2: Enhance sales_returns with receiving/warehouse fields
ALTER TABLE public.sales_returns
  ADD COLUMN IF NOT EXISTS received_at     timestamptz,
  ADD COLUMN IF NOT EXISTS received_by     uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS receiving_notes text,
  ADD COLUMN IF NOT EXISTS warehouse_id    uuid REFERENCES public.warehouses(id);

-- Step 3: Enhance sales_return_items with per-item inspection fields
ALTER TABLE public.sales_return_items
  ADD COLUMN IF NOT EXISTS condition_on_return text,
  ADD COLUMN IF NOT EXISTS quantity_accepted   numeric;

-- Step 4: submit_return_for_approval  draft → pending_approval
CREATE OR REPLACE FUNCTION public.submit_return_for_approval(p_return_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT erp_has_permission('sales', 'create'::permission_action) THEN
    RAISE EXCEPTION 'Insufficient permissions: requires sales create';
  END IF;
  UPDATE sales_returns
  SET status = 'pending_approval', updated_at = now()
  WHERE id = p_return_id AND status = 'draft';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Return not found or not in draft status';
  END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.submit_return_for_approval(uuid) TO authenticated;

-- Step 5: approve_sales_return  pending_approval → approved
CREATE OR REPLACE FUNCTION public.approve_sales_return(p_return_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT erp_has_permission('sales', 'approve'::permission_action) THEN
    RAISE EXCEPTION 'Insufficient permissions: requires sales approve';
  END IF;
  UPDATE sales_returns
  SET status      = 'approved',
      approved_by = auth.uid(),
      approved_at = now(),
      updated_at  = now()
  WHERE id = p_return_id AND status = 'pending_approval';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Return not found or not in pending_approval status';
  END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.approve_sales_return(uuid) TO authenticated;

-- Step 6: receive_sales_return  approved → in_transit
CREATE OR REPLACE FUNCTION public.receive_sales_return(
  p_return_id  uuid,
  p_notes      text DEFAULT NULL,
  p_warehouse_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT erp_has_permission('sales', 'edit'::permission_action) THEN
    RAISE EXCEPTION 'Insufficient permissions: requires sales edit';
  END IF;
  UPDATE sales_returns
  SET status           = 'in_transit',
      received_at      = now(),
      received_by      = auth.uid(),
      receiving_notes  = p_notes,
      warehouse_id     = COALESCE(p_warehouse_id, warehouse_id),
      updated_at       = now()
  WHERE id = p_return_id AND status = 'approved';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Return not found or not in approved status';
  END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.receive_sales_return(uuid, text, uuid) TO authenticated;

-- Step 7: inspect_sales_return  in_transit → inspected
-- p_items JSON: [{"id":"uuid","disposition":"restock|damaged|rejected",
--                "condition_on_return":"text","quantity_accepted":1,"inspection_notes":"text"}]
CREATE OR REPLACE FUNCTION public.inspect_sales_return(
  p_return_id uuid,
  p_items     jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item jsonb;
BEGIN
  IF NOT erp_has_permission('sales', 'edit'::permission_action) THEN
    RAISE EXCEPTION 'Insufficient permissions: requires sales edit';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    UPDATE sales_return_items
    SET disposition         = (v_item->>'disposition')::return_disposition,
        condition_on_return = v_item->>'condition_on_return',
        quantity_accepted   = CASE
                                WHEN (v_item->>'quantity_accepted') IS NOT NULL
                                 AND (v_item->>'quantity_accepted') != ''
                                THEN (v_item->>'quantity_accepted')::numeric
                                ELSE quantity_returned
                              END,
        inspection_notes    = v_item->>'inspection_notes'
    WHERE id = (v_item->>'id')::uuid AND return_id = p_return_id;
  END LOOP;

  UPDATE sales_returns
  SET status       = 'inspected',
      inspected_by = auth.uid(),
      inspected_at = now(),
      updated_at   = now()
  WHERE id = p_return_id AND status = 'in_transit';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Return not found or not in in_transit status';
  END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.inspect_sales_return(uuid, jsonb) TO authenticated;

-- Step 8: process_sales_return  inspected → completed
-- Drop existing void version first (return type changes from void → uuid)
DROP FUNCTION IF EXISTS public.process_sales_return(uuid);

-- Creates a credit note and restocks accepted items
CREATE OR REPLACE FUNCTION public.process_sales_return(p_return_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_return  public.sales_returns%ROWTYPE;
  v_cn_id   uuid;
  v_cn_num  text;
  v_cn_seq  bigint;
  v_total   numeric := 0;
  v_item    public.sales_return_items%ROWTYPE;
  v_wh_id   uuid;
  v_txn_seq bigint;
BEGIN
  IF NOT erp_has_permission('sales', 'approve'::permission_action) THEN
    RAISE EXCEPTION 'Insufficient permissions: requires sales approve';
  END IF;

  SELECT * INTO v_return
  FROM public.sales_returns
  WHERE id = p_return_id AND status = 'inspected';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Return not found or not in inspected status';
  END IF;

  -- Total for non-rejected items
  SELECT COALESCE(SUM(COALESCE(quantity_accepted, quantity_returned) * unit_price), 0)
  INTO v_total
  FROM public.sales_return_items
  WHERE return_id = p_return_id AND disposition != 'rejected';

  -- Create credit note when accepted amount > 0
  IF v_total > 0 THEN
    SELECT COALESCE(
      MAX(CAST(SUBSTRING(cn_number FROM 'CN-([0-9]+)') AS bigint)), 0
    ) + 1 INTO v_cn_seq
    FROM public.credit_notes;

    v_cn_num := 'CN-' || LPAD(v_cn_seq::text, 5, '0');

    INSERT INTO public.credit_notes (
      cn_number, invoice_id, customer_id, customer_name, status,
      reason_code, reason_detail, currency, exchange_rate,
      subtotal, vat_amount, total_amount, amount_applied, amount_remaining,
      issue_date, stock_returned, created_by
    ) VALUES (
      v_cn_num,
      v_return.invoice_id,
      v_return.customer_id,
      v_return.customer_name,
      'draft',
      'sales_return',
      'Return ' || v_return.return_number,
      'QAR', 1,
      v_total, 0, v_total, 0, v_total,
      CURRENT_DATE, TRUE, auth.uid()
    ) RETURNING id INTO v_cn_id;

    INSERT INTO public.credit_note_items (
      cn_id, variant_id, description, quantity, unit_price, line_total, restock, sort_order
    )
    SELECT
      v_cn_id,
      variant_id,
      description,
      COALESCE(quantity_accepted, quantity_returned),
      unit_price,
      COALESCE(quantity_accepted, quantity_returned) * unit_price,
      (disposition = 'restock'),
      sort_order
    FROM public.sales_return_items
    WHERE return_id = p_return_id AND disposition != 'rejected';
  END IF;

  -- Determine target warehouse
  v_wh_id := COALESCE(
    v_return.warehouse_id,
    (SELECT id FROM public.warehouses ORDER BY created_at LIMIT 1)
  );

  -- Restock inventory for items with known variant_id
  FOR v_item IN
    SELECT * FROM public.sales_return_items
    WHERE return_id = p_return_id
      AND disposition = 'restock'
      AND variant_id IS NOT NULL
  LOOP
    UPDATE public.inventory
    SET quantity_on_hand = quantity_on_hand + COALESCE(v_item.quantity_accepted, v_item.quantity_returned),
        updated_at       = now()
    WHERE variant_id = v_item.variant_id AND warehouse_id = v_wh_id;

    IF FOUND THEN
      SELECT COALESCE(
        MAX(CAST(SUBSTRING(txn_number FROM 'RET-([0-9]+)') AS bigint)), 0
      ) + 1 INTO v_txn_seq
      FROM public.inventory_transactions
      WHERE txn_number LIKE 'RET-%';

      INSERT INTO public.inventory_transactions (
        txn_number, txn_type, variant_id, warehouse_id, quantity,
        reference_type, reference_id, note, performed_by
      ) VALUES (
        'RET-' || LPAD(v_txn_seq::text, 5, '0'),
        'return',
        v_item.variant_id,
        v_wh_id,
        COALESCE(v_item.quantity_accepted, v_item.quantity_returned),
        'sales_return',
        p_return_id,
        'Sales return: ' || v_return.return_number,
        auth.uid()
      );
    END IF;
  END LOOP;

  -- Complete the return
  UPDATE public.sales_returns
  SET status         = 'completed',
      completed_at   = now(),
      credit_note_id = v_cn_id,
      updated_at     = now()
  WHERE id = p_return_id;

  RETURN v_cn_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.process_sales_return(uuid) TO authenticated;
