-- Allow GRN items to have no variant (free-text PO lines)
ALTER TABLE public.goods_receipt_items
  ALTER COLUMN variant_id DROP NOT NULL;

ALTER TABLE public.goods_receipt_items
  ADD COLUMN IF NOT EXISTS description text;

-- Update confirm_grn: skip adjust_inventory for null-variant items,
-- but still count them in the financial total.
CREATE OR REPLACE FUNCTION public.confirm_grn(
  p_grn_id       uuid,
  p_supplier_name text    DEFAULT NULL,
  p_invoice_date  date    DEFAULT CURRENT_DATE,
  p_due_date      date    DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $$
DECLARE
  v_grn           public.goods_receipts%ROWTYPE;
  item            record;
  v_rate          numeric;
  v_supplier_name text;
  v_total_qar     numeric := 0;
  v_si_id         uuid;
  v_si_number     text;
  v_je_id         uuid;
  v_je_number     text;
  v_seq           bigint;
  inv_acct        uuid := '8f066f18-05f7-4430-b5bc-b88f82a779c0';
  ap_acct         uuid := '4344df98-2aca-412b-8075-8464660c7994';
BEGIN
  IF auth.uid() IS NULL
     OR NOT erp_field_private.has_role(ARRAY['owner','admin'])
     OR NOT public.erp_has_permission('inventory','edit')
     OR NOT public.erp_has_permission('finance','create') THEN
    RAISE EXCEPTION 'CONFIRM_GRN_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO STRICT v_grn FROM public.goods_receipts WHERE id = p_grn_id FOR UPDATE;

  IF v_grn.status <> 'draft' THEN
    RAISE EXCEPTION 'GRN_ALREADY_CONFIRMED'
      USING DETAIL = 'GRN ' || v_grn.grn_number || ' is ' || v_grn.status;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.goods_receipt_items WHERE grn_id = p_grn_id) THEN
    RAISE EXCEPTION 'GRN_NO_ITEMS';
  END IF;

  IF v_grn.supplier_id IS NOT NULL THEN
    SELECT coalesce(name, '') INTO v_supplier_name
    FROM public.suppliers WHERE id = v_grn.supplier_id;
  END IF;
  v_supplier_name := coalesce(nullif(trim(v_supplier_name),''), nullif(trim(p_supplier_name),''));
  IF v_supplier_name IS NULL THEN
    RAISE EXCEPTION 'SUPPLIER_NAME_REQUIRED';
  END IF;

  SELECT usd_to_qar_rate INTO v_rate FROM public.company_settings LIMIT 1;
  IF v_rate IS NULL OR v_rate <= 0 THEN
    RAISE EXCEPTION 'MISSING_EXCHANGE_RATE';
  END IF;

  FOR item IN
    SELECT * FROM public.goods_receipt_items WHERE grn_id = p_grn_id ORDER BY id
  LOOP
    IF item.quantity_received <= 0 THEN RAISE EXCEPTION 'INVALID_GRN_ITEM_QTY'; END IF;
    IF item.unit_cost_usd IS NULL OR item.unit_cost_usd <= 0 THEN
      RAISE EXCEPTION 'INVALID_GRN_ITEM_COST';
    END IF;

    -- Only update inventory for items linked to a product variant
    IF item.variant_id IS NOT NULL THEN
      PERFORM public.adjust_inventory(
        item.variant_id, v_grn.warehouse_id,
        item.quantity_received, 'purchase'::inventory_txn_type,
        item.unit_cost_usd, 'grn_confirm', p_grn_id,
        'GRN confirmed: ' || v_grn.grn_number
      );
    END IF;

    v_total_qar := v_total_qar + round(item.quantity_received * item.unit_cost_usd * v_rate, 4);
  END LOOP;

  SELECT nextval('supplier_invoice_seq') INTO v_seq;
  v_si_number := 'SI-' || to_char(CURRENT_DATE,'YYYY') || '-' || lpad(v_seq::text, 4, '0');

  SET LOCAL app.bypass_financial_guard = 'true';
  INSERT INTO public.supplier_invoices (
    si_number, supplier_ref, grn_id, supplier_id, supplier_name,
    status, currency, exchange_rate,
    subtotal, freight_cost, other_costs, total_amount, amount_paid,
    invoice_date, due_date, received_date, notes, created_by
  ) VALUES (
    v_si_number, v_grn.grn_number, p_grn_id, v_grn.supplier_id, v_supplier_name,
    'received'::supplier_inv_status, 'QAR'::currency_code, v_rate,
    v_total_qar, 0, 0, v_total_qar, 0,
    p_invoice_date, p_due_date, CURRENT_DATE,
    'Auto-created from GRN confirmation: ' || v_grn.grn_number,
    public.erp_my_employee()
  ) RETURNING id INTO v_si_id;

  SELECT nextval('journal_entry_seq') INTO v_seq;
  v_je_number := 'JE-' || to_char(CURRENT_DATE,'YYYY') || '-' || lpad(v_seq::text, 5, '0');

  INSERT INTO public.journal_entries (
    entry_number, status, entry_date, description,
    reference_type, reference_id, total_debit, total_credit, posted_by
  ) VALUES (
    v_je_number, 'posted', p_invoice_date,
    'GRN confirmed — ' || v_grn.grn_number || ' / ' || v_supplier_name,
    'grn_confirm', v_si_id, v_total_qar, v_total_qar,
    public.erp_my_employee()
  ) RETURNING id INTO v_je_id;

  INSERT INTO public.journal_entry_lines
    (entry_id, account_id, debit_amount, credit_amount, description, sort_order)
  VALUES
    (v_je_id, inv_acct, v_total_qar, 0, 'Inventory — ' || v_grn.grn_number, 1),
    (v_je_id, ap_acct,  0, v_total_qar, 'Accounts Payable — ' || v_supplier_name, 2);

  UPDATE public.supplier_invoices SET journal_entry_id = v_je_id WHERE id = v_si_id;

  UPDATE public.goods_receipts
  SET status       = 'confirmed'::document_status,
      confirmed_by = public.erp_my_employee(),
      confirmed_at = now(),
      updated_at   = now()
  WHERE id = p_grn_id;

  RETURN v_si_id;
END;
$$;
