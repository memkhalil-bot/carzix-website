-- Fix adjust_inventory: replace INSERT...ON CONFLICT with UPDATE-first pattern.
-- PostgreSQL evaluates CHECK constraints on the INSERT row values before ON CONFLICT
-- DO UPDATE runs, so inserting -1 violates qty_non_negative even when the existing
-- row has sufficient stock. Using UPDATE WHERE first avoids this.

CREATE OR REPLACE FUNCTION public.adjust_inventory(
  p_variant_id     uuid,
  p_warehouse_id   uuid,
  p_quantity       numeric,
  p_txn_type       inventory_txn_type,
  p_unit_cost_usd  numeric DEFAULT NULL,
  p_reference_type text    DEFAULT NULL,
  p_reference_id   uuid    DEFAULT NULL,
  p_note           text    DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_txn_id  uuid;
  v_txn_num text;
  v_seq     bigint;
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

  SET LOCAL app.bypass_inventory_guard = 'true';

  -- UPDATE existing row first (avoids triggering qty_non_negative on INSERT values)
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

  -- INSERT only if no existing row (new variant/warehouse combination)
  IF NOT FOUND THEN
    INSERT INTO inventory (variant_id, warehouse_id, quantity_on_hand, average_cost_usd)
    VALUES (p_variant_id, p_warehouse_id, p_quantity, COALESCE(p_unit_cost_usd, 0));
  END IF;

  RETURN v_txn_id;
END;
$$;
