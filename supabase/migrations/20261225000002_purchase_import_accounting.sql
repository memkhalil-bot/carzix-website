-- Purchase Import + Accounting Integration
-- Adds: erp_purchase_import function, journal entries for purchase payments,
--       opening balance journal entry for initial stock count

-- ═══════════════════════════════════════════════════════
-- 1.  erp_purchase_import
--     Dr Inventory (1300) / Cr Accounts Payable (2000)
-- ═══════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.erp_purchase_import(
  p_supplier_id    uuid,
  p_supplier_name  text,
  p_supplier_ref   text,
  p_invoice_date   date,
  p_due_date       date,
  p_exchange_rate  numeric,
  p_rows           jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $$
DECLARE
  v_si_id         uuid;
  v_je_id         uuid;
  v_si_number     text;
  v_je_number     text;
  v_seq           bigint;
  item            record;
  stock           public.inventory%ROWTYPE;
  unit_cost_usd   numeric;
  total_qar       numeric := 0;
  inv_acct        uuid := '8f066f18-05f7-4430-b5bc-b88f82a779c0'; -- 1300 Inventory
  ap_acct         uuid := '4344df98-2aca-412b-8075-8464660c7994'; -- 2000 AP
BEGIN
  IF auth.uid() IS NULL
     OR NOT erp_field_private.has_role(ARRAY['owner','admin'])
     OR NOT public.erp_has_permission('inventory','edit')
     OR NOT public.erp_has_permission('finance','create') THEN
    RAISE EXCEPTION 'PURCHASE_IMPORT_FORBIDDEN' USING ERRCODE='42501';
  END IF;

  IF p_rows IS NULL OR jsonb_typeof(p_rows)<>'array'
     OR jsonb_array_length(p_rows) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'INVALID_PURCHASE_ROWS';
  END IF;
  IF p_supplier_name IS NULL OR trim(p_supplier_name)='' THEN
    RAISE EXCEPTION 'SUPPLIER_NAME_REQUIRED';
  END IF;
  IF p_invoice_date IS NULL THEN
    RAISE EXCEPTION 'INVOICE_DATE_REQUIRED';
  END IF;
  IF p_exchange_rate IS NULL OR p_exchange_rate<=0 THEN
    RAISE EXCEPTION 'EXCHANGE_RATE_REQUIRED';
  END IF;

  -- Validate no duplicate inventory_id in payload
  IF (SELECT count(DISTINCT inventory_id) FROM jsonb_to_recordset(p_rows)
      AS x(inventory_id uuid)) <> jsonb_array_length(p_rows) THEN
    RAISE EXCEPTION 'DUPLICATE_PURCHASE_ROWS';
  END IF;

  FOR item IN
    SELECT * FROM jsonb_to_recordset(p_rows)
    AS x(inventory_id uuid, quantity numeric, unit_cost_qar numeric)
    ORDER BY inventory_id
  LOOP
    IF item.inventory_id IS NULL
       OR item.quantity IS NULL OR item.quantity<=0 OR item.quantity>=1e9
       OR item.unit_cost_qar IS NULL OR item.unit_cost_qar<=0 OR item.unit_cost_qar>=1e8 THEN
      RAISE EXCEPTION 'INVALID_PURCHASE_ROW';
    END IF;

    SELECT * INTO STRICT stock FROM public.inventory WHERE id=item.inventory_id FOR UPDATE;

    unit_cost_usd := round(item.unit_cost_qar / p_exchange_rate, 4);

    PERFORM public.adjust_inventory(
      stock.variant_id, stock.warehouse_id,
      item.quantity, 'purchase', unit_cost_usd,
      'purchase_import', NULL,
      'Purchase import: ' || p_supplier_name
    );

    total_qar := total_qar + round(item.quantity * item.unit_cost_qar, 4);
  END LOOP;

  -- Supplier invoice
  SELECT nextval('supplier_invoice_seq') INTO v_seq;
  v_si_number := 'SI-' || to_char(CURRENT_DATE,'YYYY') || '-' || lpad(v_seq::text,4,'0');

  SET LOCAL app.bypass_financial_guard = 'true';
  INSERT INTO supplier_invoices (
    si_number, supplier_ref, supplier_id, supplier_name, status,
    currency, exchange_rate, subtotal, freight_cost, other_costs,
    total_amount, amount_paid, invoice_date, due_date, received_date,
    notes, created_by
  ) VALUES (
    v_si_number, p_supplier_ref, p_supplier_id, p_supplier_name,
    'received'::supplier_inv_status,
    'QAR'::currency_code, p_exchange_rate,
    total_qar, 0, 0, total_qar, 0,
    p_invoice_date, p_due_date, CURRENT_DATE,
    'Inventory purchase import',
    erp_my_employee()
  ) RETURNING id INTO v_si_id;

  -- Journal entry: Dr Inventory / Cr AP
  SELECT nextval('journal_entry_seq') INTO v_seq;
  v_je_number := 'JE-' || to_char(CURRENT_DATE,'YYYY') || '-' || lpad(v_seq::text,5,'0');

  INSERT INTO journal_entries (
    entry_number, status, entry_date, description,
    reference_type, reference_id, total_debit, total_credit, posted_by
  ) VALUES (
    v_je_number, 'posted', p_invoice_date,
    'Purchase import — ' || p_supplier_name
      || coalesce(' / ' || nullif(trim(p_supplier_ref),''), ''),
    'purchase_import', v_si_id,
    total_qar, total_qar,
    erp_my_employee()
  ) RETURNING id INTO v_je_id;

  INSERT INTO journal_entry_lines
    (entry_id, account_id, debit_amount, credit_amount, description, sort_order)
  VALUES
    (v_je_id, inv_acct, total_qar, 0,
     'Inventory — ' || p_supplier_name, 1),
    (v_je_id, ap_acct,  0, total_qar,
     'Accounts Payable — ' || p_supplier_name, 2);

  UPDATE supplier_invoices SET journal_entry_id=v_je_id WHERE id=v_si_id;

  RETURN v_si_id;
END;
$$;

-- ═══════════════════════════════════════════════════════
-- 2.  record_supplier_payment — add journal entry
--     Dr Accounts Payable (2000) / Cr Bank (1100)
-- ═══════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.record_supplier_payment(
  p_idempotency_key text,
  p_si_id           uuid,
  p_amount          numeric,
  p_currency        currency_code,
  p_exchange_rate   numeric,
  p_method          payment_method,
  p_payment_date    date    DEFAULT CURRENT_DATE,
  p_bank_reference  text    DEFAULT NULL,
  p_evidence_url    text    DEFAULT NULL,
  p_notes           text    DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
  v_payment_id    uuid;
  v_sp_number     text;
  v_seq           bigint;
  v_total         numeric;
  v_amount_qar    numeric;
  v_je_id         uuid;
  v_je_number     text;
  v_je_seq        bigint;
  ap_acct         uuid := '4344df98-2aca-412b-8075-8464660c7994'; -- 2000 AP
  bank_acct       uuid := '239b935e-fffd-47fc-8c4b-921269381834'; -- 1100 Bank
BEGIN
  IF NOT erp_has_permission('finance', 'create') THEN
    RAISE EXCEPTION 'Permission denied: finance.create required';
  END IF;

  -- Idempotency
  SELECT id INTO v_payment_id
  FROM supplier_payments WHERE idempotency_key=p_idempotency_key;
  IF FOUND THEN RETURN v_payment_id; END IF;

  -- Validate supplier invoice
  SELECT total_amount INTO v_total
  FROM supplier_invoices WHERE id=p_si_id AND status NOT IN ('cancelled','paid');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Supplier invoice % not found or already paid/cancelled', p_si_id;
  END IF;

  SELECT nextval('supplier_payment_seq') INTO v_seq;
  v_sp_number  := 'SP-' || to_char(CURRENT_DATE,'YYYY') || '-' || lpad(v_seq::text,4,'0');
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

  -- Journal entry: Dr AP / Cr Bank
  SELECT nextval('journal_entry_seq') INTO v_je_seq;
  v_je_number := 'JE-' || to_char(CURRENT_DATE,'YYYY') || '-' || lpad(v_je_seq::text,5,'0');

  INSERT INTO journal_entries (
    entry_number, status, entry_date, description,
    reference_type, reference_id, total_debit, total_credit, posted_by
  ) VALUES (
    v_je_number, 'posted', p_payment_date,
    'Supplier payment — ' || v_sp_number,
    'supplier_payment', v_payment_id,
    v_amount_qar, v_amount_qar,
    erp_my_employee()
  ) RETURNING id INTO v_je_id;

  INSERT INTO journal_entry_lines
    (entry_id, account_id, debit_amount, credit_amount, description, sort_order)
  VALUES
    (v_je_id, ap_acct,  v_amount_qar, 0,
     'Accounts Payable — payment ' || v_sp_number, 1),
    (v_je_id, bank_acct, 0, v_amount_qar,
     'Bank — payment ' || v_sp_number, 2);

  RETURN v_payment_id;
END;
$$;

-- ═══════════════════════════════════════════════════════
-- 3.  erp_apply_initial_stock_count
--     Allow re-import when only opening_balance journal entries exist.
--     Creates Dr Inventory / Cr Owner Capital after each import.
-- ═══════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.erp_apply_initial_stock_count(p_rows jsonb)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $$
DECLARE
  item       record;
  stock      public.inventory%ROWTYPE;
  rate       numeric;
  unit_cost  numeric;
  changed    integer := 0;
  total_qar  numeric := 0;
  v_je_id    uuid;
  v_je_number text;
  v_seq      bigint;
  inv_acct   uuid := '8f066f18-05f7-4430-b5bc-b88f82a779c0'; -- 1300 Inventory
  eq_acct    uuid := '919ec703-80c7-4ebb-b0f8-5d978f67b51d'; -- 3000 Owner Capital
BEGIN
  IF auth.uid() IS NULL
     OR NOT erp_field_private.has_role(ARRAY['owner','admin'])
     OR NOT public.erp_has_permission('inventory','edit') THEN
    RAISE EXCEPTION 'STOCK_IMPORT_FORBIDDEN' USING ERRCODE='42501';
  END IF;

  IF p_rows IS NULL OR jsonb_typeof(p_rows)<>'array'
     OR jsonb_array_length(p_rows) NOT BETWEEN 1 AND 1000 THEN
    RAISE EXCEPTION 'INVALID_STOCK_COUNT';
  END IF;

  LOCK TABLE public.inventory, public.inventory_transactions,
    public.sales_invoices, public.sales_orders, public.delivery_notes,
    public.goods_receipts, public.purchase_orders, public.supplier_invoices,
    public.rep_stock_transfers, public.rep_stock_custody, public.sales_returns,
    public.journal_entries
  IN SHARE ROW EXCLUSIVE MODE;

  -- Block if any OPERATIONAL transactions or documents exist
  IF EXISTS(SELECT 1 FROM public.inventory_transactions
              WHERE txn_type<>'opening_balance'
              AND coalesce(reference_type,'') NOT IN ('opening_balance_reset','initial_stock_reimport'))
  OR EXISTS(SELECT 1 FROM public.sales_invoices)
  OR EXISTS(SELECT 1 FROM public.sales_orders)
  OR EXISTS(SELECT 1 FROM public.delivery_notes)
  OR EXISTS(SELECT 1 FROM public.goods_receipts)
  OR EXISTS(SELECT 1 FROM public.purchase_orders)
  OR EXISTS(SELECT 1 FROM public.supplier_invoices)
  OR EXISTS(SELECT 1 FROM public.rep_stock_transfers)
  OR EXISTS(SELECT 1 FROM public.rep_stock_custody)
  OR EXISTS(SELECT 1 FROM public.sales_returns)
  OR EXISTS(SELECT 1 FROM public.inventory WHERE quantity_reserved<>0)
  -- Allow re-import when only opening_balance journal entries exist
  OR EXISTS(SELECT 1 FROM public.journal_entries
              WHERE coalesce(reference_type,'') <> 'opening_balance')
  THEN
    RAISE EXCEPTION 'INITIAL_STOCK_ONLY';
  END IF;

  IF (SELECT count(DISTINCT inventory_id)
      FROM jsonb_to_recordset(p_rows) AS x(inventory_id uuid))
     <> jsonb_array_length(p_rows) THEN
    RAISE EXCEPTION 'DUPLICATE_STOCK_ROWS';
  END IF;

  SELECT usd_to_qar_rate INTO rate FROM public.company_settings LIMIT 1;

  FOR item IN
    SELECT * FROM jsonb_to_recordset(p_rows)
    AS x(inventory_id uuid, expected numeric, counted numeric, unit_cost_qar numeric)
    ORDER BY inventory_id
  LOOP
    IF item.expected IS NULL OR item.counted IS NULL OR item.counted<0
       OR item.counted>=1000000000
       OR round(item.counted,3)<>item.counted
       OR (item.unit_cost_qar IS NOT NULL AND (
             item.unit_cost_qar<=0 OR item.unit_cost_qar>=100000000
             OR round(item.unit_cost_qar,4)<>item.unit_cost_qar)) THEN
      RAISE EXCEPTION 'INVALID_STOCK_COUNT';
    END IF;

    SELECT * INTO STRICT stock FROM public.inventory WHERE id=item.inventory_id FOR UPDATE;
    IF stock.quantity_on_hand<>item.expected THEN
      RAISE EXCEPTION 'STALE_STOCK_COUNT';
    END IF;
    IF item.unit_cost_qar IS NOT NULL AND (rate IS NULL OR rate<=0) THEN
      RAISE EXCEPTION 'MISSING_EXCHANGE_RATE';
    END IF;

    unit_cost := coalesce(round(item.unit_cost_qar/nullif(rate,0),4), stock.average_cost_usd);
    IF item.counted>0 AND (unit_cost IS NULL OR unit_cost<=0) THEN
      RAISE EXCEPTION 'STOCK_COST_REQUIRED';
    END IF;
    IF item.counted=stock.quantity_on_hand
       AND (item.unit_cost_qar IS NULL OR unit_cost=stock.average_cost_usd OR item.counted=0) THEN
      CONTINUE;
    END IF;

    IF stock.quantity_on_hand>0 AND item.unit_cost_qar IS NOT NULL
       AND unit_cost<>stock.average_cost_usd THEN
      PERFORM public.adjust_inventory(
        stock.variant_id, stock.warehouse_id, -stock.quantity_on_hand,
        'adjustment', stock.average_cost_usd,
        'initial_stock_reimport', NULL,
        'Initial Excel opening stock cost correction');
      stock.quantity_on_hand := 0;
    END IF;

    IF item.counted<>stock.quantity_on_hand THEN
      PERFORM public.adjust_inventory(
        stock.variant_id, stock.warehouse_id, item.counted-stock.quantity_on_hand,
        'adjustment', unit_cost,
        'initial_stock_reimport', NULL,
        'Owner-approved opening stock Excel import');
    END IF;

    changed := changed + 1;
  END LOOP;

  -- Calculate total inventory value (all rows, not just changed)
  SELECT coalesce(sum(quantity_on_hand * average_cost_usd * coalesce(rate,0)), 0)
  INTO total_qar
  FROM public.inventory
  WHERE quantity_on_hand > 0;

  IF total_qar > 0 THEN
    -- Delete previous opening balance journal entries
    DELETE FROM public.journal_entry_lines
    WHERE entry_id IN (SELECT id FROM public.journal_entries
                       WHERE coalesce(reference_type,'')='opening_balance');
    DELETE FROM public.journal_entries
    WHERE coalesce(reference_type,'')='opening_balance';

    -- Create new opening balance journal entry
    SELECT nextval('journal_entry_seq') INTO v_seq;
    v_je_number := 'JE-' || to_char(CURRENT_DATE,'YYYY') || '-' || lpad(v_seq::text,5,'0');

    INSERT INTO journal_entries (
      entry_number, status, entry_date, description,
      reference_type, total_debit, total_credit, posted_by
    ) VALUES (
      v_je_number, 'posted', CURRENT_DATE,
      'Opening inventory balance',
      'opening_balance',
      total_qar, total_qar,
      erp_my_employee()
    ) RETURNING id INTO v_je_id;

    INSERT INTO journal_entry_lines
      (entry_id, account_id, debit_amount, credit_amount, description, sort_order)
    VALUES
      (v_je_id, inv_acct, total_qar, 0, 'Opening inventory balance', 1),
      (v_je_id, eq_acct,  0, total_qar, 'Owner capital — opening stock', 2);
  END IF;

  RETURN changed;
END;
$$;

-- Grant execute to authenticated users (RLS enforced inside functions)
GRANT EXECUTE ON FUNCTION public.erp_purchase_import TO authenticated;
