-- Phase 8: Sales & Fulfillment — full order-to-cash workflow
-- Adds POD (Proof of Delivery), order cancellation, DN-from-order, order closure

-- ──────────────────────────────────────────────────────────────
-- 1. Schema additions
-- ──────────────────────────────────────────────────────────────

-- Proof-of-delivery fields on delivery_notes
ALTER TABLE public.delivery_notes
  ADD COLUMN IF NOT EXISTS pod_received_by  text,
  ADD COLUMN IF NOT EXISTS pod_signed_at    timestamptz,
  ADD COLUMN IF NOT EXISTS pod_notes        text;

-- Cancellation / closure fields on sales_orders
ALTER TABLE public.sales_orders
  ADD COLUMN IF NOT EXISTS cancelled_at   timestamptz,
  ADD COLUMN IF NOT EXISTS cancel_reason  text,
  ADD COLUMN IF NOT EXISTS closed_at      timestamptz;

-- ──────────────────────────────────────────────────────────────
-- 2. create_dn_from_order
--    Creates a delivery note pre-populated from a sales order's
--    pending items (quantity_ordered - quantity_delivered).
--    Returns the new delivery_note id.
-- ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.create_dn_from_order(
  p_order_id    uuid,
  p_warehouse_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order       RECORD;
  v_dn_number   text;
  v_dn_id       uuid;
  v_item        RECORD;
  v_wh_id       uuid;
  v_pending_qty numeric;
BEGIN
  -- Permission check
  IF NOT erp_has_permission('sales', 'create') THEN
    RAISE EXCEPTION 'permission denied';
  END IF;

  -- Load the order
  SELECT * INTO v_order FROM public.sales_orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sales order not found';
  END IF;
  IF v_order.status NOT IN ('confirmed', 'draft') THEN
    RAISE EXCEPTION 'order must be draft or confirmed to create a delivery note (current: %)', v_order.status;
  END IF;

  -- Determine warehouse: use provided, else order items' warehouse, else default
  v_wh_id := p_warehouse_id;
  IF v_wh_id IS NULL THEN
    SELECT warehouse_id INTO v_wh_id
      FROM public.sales_order_items
      WHERE order_id = p_order_id AND warehouse_id IS NOT NULL
      LIMIT 1;
  END IF;
  IF v_wh_id IS NULL THEN
    SELECT id INTO v_wh_id FROM public.warehouses ORDER BY created_at LIMIT 1;
  END IF;
  IF v_wh_id IS NULL THEN
    RAISE EXCEPTION 'no warehouse available';
  END IF;

  -- Generate DN number
  v_dn_number := next_document_number('DN');

  -- Create the delivery note
  INSERT INTO public.delivery_notes (
    dn_number, order_id, customer_id, customer_name,
    warehouse_id, dispatch_date, status, notes
  )
  VALUES (
    v_dn_number, p_order_id, v_order.customer_id, v_order.customer_name,
    v_wh_id, CURRENT_DATE, 'draft', v_order.notes
  )
  RETURNING id INTO v_dn_id;

  -- Insert items for each order line with pending quantity
  FOR v_item IN
    SELECT * FROM public.sales_order_items WHERE order_id = p_order_id
  LOOP
    v_pending_qty := v_item.quantity_ordered - v_item.quantity_delivered;
    IF v_pending_qty > 0 THEN
      INSERT INTO public.delivery_note_items (
        dn_id, order_item_id, variant_id, description,
        quantity_ordered, quantity_dispatched, sort_order
      ) VALUES (
        v_dn_id, v_item.id, v_item.variant_id,
        COALESCE(v_item.description, ''),
        v_pending_qty, v_pending_qty, v_item.sort_order
      );
    END IF;
  END LOOP;

  RETURN v_dn_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_dn_from_order(uuid, uuid) TO authenticated;

-- ──────────────────────────────────────────────────────────────
-- 3. confirm_delivery_pod
--    Marks a delivery note as delivered (Proof of Delivery).
--    Updates order item quantity_delivered.
--    Marks order as 'confirmed' (delivered state tracked via DN).
-- ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.confirm_delivery_pod(
  p_dn_id       uuid,
  p_received_by text DEFAULT NULL,
  p_pod_notes   text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dn          RECORD;
  v_item        RECORD;
  v_all_delivered boolean := true;
  v_delivered_qty numeric;
  v_ordered_qty   numeric;
BEGIN
  IF NOT erp_has_permission('sales', 'edit') THEN
    RAISE EXCEPTION 'permission denied';
  END IF;

  SELECT * INTO v_dn FROM public.delivery_notes WHERE id = p_dn_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'delivery note not found';
  END IF;
  IF v_dn.status NOT IN ('dispatched', 'draft') THEN
    RAISE EXCEPTION 'delivery note must be dispatched to confirm delivery (current: %)', v_dn.status;
  END IF;

  -- Update the delivery note
  UPDATE public.delivery_notes
  SET
    status        = 'delivered',
    delivery_date = CURRENT_DATE,
    pod_received_by = p_received_by,
    pod_signed_at   = now(),
    pod_notes       = p_pod_notes
  WHERE id = p_dn_id;

  -- Update order item quantity_delivered for each DN item linked to an order item
  FOR v_item IN
    SELECT * FROM public.delivery_note_items WHERE dn_id = p_dn_id AND order_item_id IS NOT NULL
  LOOP
    UPDATE public.sales_order_items
    SET quantity_delivered = quantity_delivered + v_item.quantity_dispatched
    WHERE id = v_item.order_item_id;
  END LOOP;

  -- Check if all items on the sales order are now fully delivered
  IF v_dn.order_id IS NOT NULL THEN
    FOR v_item IN
      SELECT quantity_ordered, quantity_delivered
        FROM public.sales_order_items
        WHERE order_id = v_dn.order_id
    LOOP
      IF v_item.quantity_delivered < v_item.quantity_ordered THEN
        v_all_delivered := false;
      END IF;
    END LOOP;

    IF v_all_delivered THEN
      UPDATE public.sales_orders
      SET delivery_confirmed_at = now()
      WHERE id = v_dn.order_id;
    END IF;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.confirm_delivery_pod(uuid, text, text) TO authenticated;

-- ──────────────────────────────────────────────────────────────
-- 4. cancel_sales_order
--    Cancels a sales order and releases any stock reservations.
-- ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.cancel_sales_order(
  p_order_id  uuid,
  p_reason    text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order RECORD;
  v_item  RECORD;
BEGIN
  IF NOT erp_has_permission('sales', 'edit') THEN
    RAISE EXCEPTION 'permission denied';
  END IF;

  SELECT * INTO v_order FROM public.sales_orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sales order not found';
  END IF;
  IF v_order.status NOT IN ('draft', 'confirmed') THEN
    RAISE EXCEPTION 'only draft or confirmed orders can be cancelled (current: %)', v_order.status;
  END IF;

  -- Release stock reservations
  FOR v_item IN
    SELECT * FROM public.sales_order_items
    WHERE order_id = p_order_id AND quantity_reserved > 0
  LOOP
    -- Zero out the reservation on this order item
    UPDATE public.sales_order_items
    SET quantity_reserved = 0
    WHERE id = v_item.id;

    -- Reduce the reserved quantity in inventory (physical stock unchanged)
    UPDATE public.inventory
    SET quantity_reserved = GREATEST(0, quantity_reserved - v_item.quantity_reserved)
    WHERE variant_id = v_item.variant_id
      AND warehouse_id = COALESCE(v_item.warehouse_id,
            (SELECT id FROM public.warehouses ORDER BY created_at LIMIT 1));
  END LOOP;

  -- Cancel the order
  UPDATE public.sales_orders
  SET
    status       = 'cancelled',
    cancelled_at = now(),
    cancel_reason = p_reason
  WHERE id = p_order_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.cancel_sales_order(uuid, text) TO authenticated;

-- ──────────────────────────────────────────────────────────────
-- 5. close_sales_order
--    Archives a fully-delivered sales order as "closed".
-- ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.close_sales_order(
  p_order_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order RECORD;
BEGIN
  IF NOT erp_has_permission('sales', 'edit') THEN
    RAISE EXCEPTION 'permission denied';
  END IF;

  SELECT * INTO v_order FROM public.sales_orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sales order not found';
  END IF;
  IF v_order.status NOT IN ('confirmed', 'cancelled') THEN
    -- Allow closing confirmed or even already-cancelled orders as archived
    RAISE EXCEPTION 'order cannot be closed in its current state: %', v_order.status;
  END IF;

  UPDATE public.sales_orders
  SET
    status    = 'archived',
    closed_at = now()
  WHERE id = p_order_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.close_sales_order(uuid) TO authenticated;
