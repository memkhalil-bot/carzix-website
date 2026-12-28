-- Staged, non-destructive: do not apply until tested and reviewed.
-- No historical record is amended; prevent new inconsistent GRN/AP postings.
-- Existing duplicate active GRN invoices must be reconciled before index creation.
CREATE UNIQUE INDEX IF NOT EXISTS supplier_invoices_one_active_per_grn
  ON public.supplier_invoices(grn_id) WHERE grn_id IS NOT NULL AND status <> 'cancelled';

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
  v_po            public.purchase_orders%ROWTYPE;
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

  PERFORM 1 FROM public.goods_receipt_items WHERE grn_id=p_grn_id FOR UPDATE;
  -- Reject incomplete stock mapping before any movement or journal entry.
  IF EXISTS (SELECT 1 FROM public.goods_receipt_items WHERE grn_id=p_grn_id AND variant_id IS NULL) THEN
    RAISE EXCEPTION 'GRN_UNLINKED_PRODUCT';
  END IF;
  -- Do not silently replace an existing supplier invoice or its amount.
  IF EXISTS (SELECT 1 FROM public.supplier_invoices WHERE grn_id=p_grn_id AND status <> 'cancelled') THEN
    RAISE EXCEPTION 'GRN_EXISTING_SUPPLIER_INVOICE';
  END IF;
  IF v_grn.supplier_id IS NULL OR v_grn.warehouse_id IS NULL THEN
    RAISE EXCEPTION 'GRN_SUPPLIER_WAREHOUSE_REQUIRED';
  END IF;
  IF v_grn.po_id IS NOT NULL THEN
    SELECT * INTO STRICT v_po FROM public.purchase_orders WHERE id=v_grn.po_id FOR UPDATE;
    IF v_po.status IN ('cancelled','rejected') OR v_po.supplier_id IS DISTINCT FROM v_grn.supplier_id THEN
      RAISE EXCEPTION 'GRN_INVALID_PURCHASE_ORDER';
    END IF;
    -- GRN unit_cost_usd is denominated in USD. Other currencies require
    -- explicit cost conversion, not the USD accounting path.
    IF v_po.currency <> 'USD' THEN RAISE EXCEPTION 'GRN_PO_CURRENCY_UNSUPPORTED'; END IF;
    PERFORM 1 FROM public.purchase_order_items WHERE po_id=v_grn.po_id FOR UPDATE;
    IF EXISTS (
      SELECT 1 FROM public.goods_receipt_items g
      LEFT JOIN public.purchase_order_items p ON p.id=g.po_item_id
      WHERE g.grn_id=p_grn_id AND (p.id IS NULL OR p.po_id<>v_grn.po_id
         OR p.variant_id IS DISTINCT FROM g.variant_id OR p.unit_cost IS DISTINCT FROM g.unit_cost_usd)
    ) THEN RAISE EXCEPTION 'GRN_PO_LINE_MISMATCH'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.goods_receipt_items g
      JOIN public.purchase_order_items p ON p.id=g.po_item_id
      WHERE g.grn_id=p_grn_id GROUP BY p.id,p.quantity_ordered,p.quantity_received
      HAVING SUM(g.quantity_received) > p.quantity_ordered - p.quantity_received
    ) THEN RAISE EXCEPTION 'GRN_EXCEEDS_ORDER_QUANTITY'; END IF;
  ELSIF EXISTS (SELECT 1 FROM public.goods_receipt_items WHERE grn_id=p_grn_id AND po_item_id IS NOT NULL) THEN
    RAISE EXCEPTION 'GRN_PO_LINE_MISMATCH';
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
  IF v_grn.po_id IS NOT NULL AND v_po.exchange_rate IS DISTINCT FROM v_rate THEN
    RAISE EXCEPTION 'GRN_EXCHANGE_RATE_REVIEW_REQUIRED';
  END IF;
  IF v_rate IS NULL OR v_rate <= 0 OR v_rate::text IN ('NaN','Infinity','-Infinity') THEN
    RAISE EXCEPTION 'MISSING_EXCHANGE_RATE';
  END IF;

  FOR item IN
    SELECT * FROM public.goods_receipt_items WHERE grn_id = p_grn_id ORDER BY id
  LOOP
    IF item.quantity_received IS NULL OR item.quantity_received <= 0 OR item.quantity_received::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'INVALID_GRN_ITEM_QTY'; END IF;
    IF item.unit_cost_usd IS NULL OR item.unit_cost_usd <= 0 OR item.unit_cost_usd::text IN ('NaN','Infinity','-Infinity') THEN
      RAISE EXCEPTION 'INVALID_GRN_ITEM_COST';
    END IF;

    IF item.variant_id IS NULL THEN RAISE EXCEPTION 'GRN_UNLINKED_PRODUCT'; END IF;
      PERFORM public.adjust_inventory(
        item.variant_id, v_grn.warehouse_id,
        item.quantity_received, 'purchase'::inventory_txn_type,
        item.unit_cost_usd, 'grn_confirm', p_grn_id,
        'GRN confirmed: ' || v_grn.grn_number
      );

    v_total_qar := v_total_qar + round(item.quantity_received * item.unit_cost_usd * v_rate, 4);
  END LOOP;

  SELECT nextval('supplier_invoice_seq') INTO v_seq;
  v_si_number := 'SI-' || to_char(CURRENT_DATE,'YYYY') || '-' || lpad(v_seq::text, 4, '0');

  SET LOCAL app.bypass_financial_guard = 'true';
  INSERT INTO public.supplier_invoices (
    si_number, supplier_ref, grn_id, po_id, supplier_id, supplier_name,
    status, currency, exchange_rate,
    subtotal, freight_cost, other_costs, total_amount, amount_paid,
    invoice_date, due_date, received_date, notes, created_by
  ) VALUES (
    v_si_number, v_grn.grn_number, p_grn_id, v_grn.po_id, v_grn.supplier_id, v_supplier_name,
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

  IF v_grn.po_id IS NOT NULL THEN
    UPDATE public.purchase_order_items p
    SET quantity_received=p.quantity_received+g.qty
    FROM (SELECT po_item_id,sum(quantity_received) qty FROM public.goods_receipt_items
          WHERE grn_id=p_grn_id GROUP BY po_item_id) g
    WHERE p.id=g.po_item_id;
    -- PO status is an approval_status enum, not a delivery status.
    -- Receipt progress is derived from quantity_received instead.
  END IF;
  RETURN v_si_id;
END;
$$;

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
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $$
DECLARE
  v_payment_id    uuid;
  v_sp_number     text;
  v_seq           bigint;
  v_invoice       public.supplier_invoices%ROWTYPE;
  v_existing      public.supplier_payments%ROWTYPE;
  v_amount_qar    numeric;
  v_je_id         uuid;
  v_je_number     text;
  v_je_seq        bigint;
  ap_acct         uuid := '4344df98-2aca-412b-8075-8464660c7994'; -- 2000 AP
  bank_acct       uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.erp_has_permission('finance','create') THEN
    RAISE EXCEPTION 'SUPPLIER_PAYMENT_FORBIDDEN' USING ERRCODE='42501';
  END IF;
  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key)='' OR p_amount IS NULL
     OR p_amount <= 0 OR p_amount::text IN ('NaN','Infinity','-Infinity')
     OR p_amount <> round(p_amount,3)
     OR p_exchange_rate IS NULL OR p_exchange_rate <=0
     OR p_exchange_rate::text IN ('NaN','Infinity','-Infinity')
     OR p_currency IS NULL OR p_method IS NULL OR p_payment_date IS NULL THEN
    RAISE EXCEPTION 'SUPPLIER_PAYMENT_INVALID';
  END IF;
  -- Serialize retries by invoice. Same key must describe the same operation.
  SELECT * INTO STRICT v_invoice FROM public.supplier_invoices WHERE id=p_si_id FOR UPDATE;
  SELECT * INTO v_existing FROM public.supplier_payments WHERE idempotency_key=p_idempotency_key;
  IF FOUND THEN
    IF v_existing.si_id IS DISTINCT FROM p_si_id OR v_existing.amount IS DISTINCT FROM p_amount
       OR v_existing.currency IS DISTINCT FROM p_currency OR v_existing.exchange_rate IS DISTINCT FROM p_exchange_rate
       OR v_existing.method IS DISTINCT FROM p_method OR v_existing.payment_date IS DISTINCT FROM p_payment_date
       OR v_existing.bank_reference IS DISTINCT FROM p_bank_reference THEN
      RAISE EXCEPTION 'SUPPLIER_PAYMENT_KEY_CONFLICT';
    END IF;
    RETURN v_existing.id;
  END IF;
  IF v_invoice.status NOT IN ('received','approved','partially_paid','overdue')
     OR v_invoice.journal_entry_id IS NULL
     OR NOT EXISTS(SELECT 1 FROM public.journal_entries WHERE id=v_invoice.journal_entry_id AND status='posted') THEN
    RAISE EXCEPTION 'SUPPLIER_PAYMENT_INVOICE_NOT_POSTED';
  END IF;
  IF p_amount > v_invoice.amount_due THEN RAISE EXCEPTION 'SUPPLIER_PAYMENT_EXCEEDS_DUE'; END IF;
  IF p_currency IS DISTINCT FROM v_invoice.currency
     OR p_exchange_rate IS DISTINCT FROM (CASE WHEN v_invoice.currency='QAR' THEN 1 ELSE v_invoice.exchange_rate END) THEN
    RAISE EXCEPTION 'SUPPLIER_PAYMENT_CURRENCY_REVIEW_REQUIRED';
  END IF;
  IF p_method NOT IN ('cash','bank_transfer','cheque','pos') THEN RAISE EXCEPTION 'SUPPLIER_PAYMENT_METHOD_INVALID'; END IF;
  SELECT id INTO STRICT bank_acct FROM public.chart_of_accounts
    WHERE code=CASE WHEN p_method='cash' THEN '1000' ELSE '1100' END AND is_active;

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
     (CASE WHEN p_method='cash' THEN 'Cash' ELSE 'Bank' END) || ' — payment ' || v_sp_number, 2);

  UPDATE public.supplier_payments SET journal_entry_id=v_je_id WHERE id=v_payment_id;
  RETURN v_payment_id;
END;
$$;


REVOKE EXECUTE ON FUNCTION public.confirm_grn(uuid,text,date,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_grn(uuid,text,date,date) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.record_supplier_payment(text,uuid,numeric,public.currency_code,numeric,public.payment_method,date,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_supplier_payment(text,uuid,numeric,public.currency_code,numeric,public.payment_method,date,text,text,text) TO authenticated;

-- Correct existing draft lines by explicit SKU selection, not fuzzy matching.
-- SECURITY INVOKER: the caller must already have procurement RLS access.
CREATE OR REPLACE FUNCTION public.link_draft_purchase_item(p_item_id uuid, p_variant_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $$
DECLARE
  v_po_id uuid;
  v_item public.purchase_order_items%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.erp_has_permission('procurement','edit') THEN
    RAISE EXCEPTION 'PROCUREMENT_LINK_FORBIDDEN' USING ERRCODE='42501';
  END IF;
  IF p_variant_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.product_variants WHERE id=p_variant_id) THEN
    RAISE EXCEPTION 'GRN_UNLINKED_PRODUCT';
  END IF;
  SELECT po_id INTO STRICT v_po_id FROM public.purchase_order_items WHERE id=p_item_id;
  PERFORM 1 FROM public.goods_receipts WHERE po_id=v_po_id ORDER BY id FOR UPDATE;
  PERFORM 1 FROM public.purchase_orders WHERE id=v_po_id AND status NOT IN ('cancelled','rejected') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'GRN_INVALID_PURCHASE_ORDER'; END IF;
  SELECT * INTO STRICT v_item FROM public.purchase_order_items WHERE id=p_item_id FOR UPDATE;
  IF v_item.po_id IS DISTINCT FROM v_po_id OR v_item.quantity_received<>0
    OR (v_item.variant_id IS NOT NULL AND v_item.variant_id IS DISTINCT FROM p_variant_id)
    OR EXISTS (
      SELECT 1 FROM public.goods_receipt_items gi JOIN public.goods_receipts gr ON gr.id=gi.grn_id
      WHERE gi.po_item_id=p_item_id AND (gr.status<>'draft' OR gr.po_id IS DISTINCT FROM v_po_id
        OR (gi.variant_id IS NOT NULL AND gi.variant_id IS DISTINCT FROM p_variant_id))
    ) THEN RAISE EXCEPTION 'GRN_PO_LINE_MISMATCH'; END IF;
  UPDATE public.purchase_order_items SET variant_id=p_variant_id WHERE id=p_item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROCUREMENT_LINK_FORBIDDEN'; END IF;
  UPDATE public.goods_receipt_items SET variant_id=p_variant_id
  WHERE po_item_id=p_item_id AND variant_id IS NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.link_draft_purchase_item(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_draft_purchase_item(uuid,uuid) TO authenticated;

-- Restrict sensitive HR salary RPC to the existing HR screen roles. Formula unchanged.
CREATE OR REPLACE FUNCTION public.calculate_gratuity(
  p_employee_id uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public','pg_temp'
AS $$
DECLARE
  v_hire_date   date;
  v_basic       numeric;
  v_years       numeric;
  v_weekly_wage numeric;
  v_gratuity    numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT public.erp_has_permission('employees','view')
     OR NOT erp_field_private.has_role(ARRAY['owner','admin','finance']) THEN
    RAISE EXCEPTION 'GRATUITY_FORBIDDEN' USING ERRCODE='42501';
  END IF;
  SELECT hire_date, COALESCE(basic_salary, 0)
  INTO v_hire_date, v_basic
  FROM employees WHERE id = p_employee_id;

  IF v_hire_date IS NULL THEN
    RETURN jsonb_build_object('years_service', 0, 'gratuity_amount', 0);
  END IF;

  v_years       := EXTRACT(EPOCH FROM (CURRENT_DATE - v_hire_date)) / (365.25 * 24 * 3600);
  v_weekly_wage := v_basic * 12.0 / 52.0;

  IF v_years < 1 THEN
    v_gratuity := 0;
  ELSIF v_years <= 5 THEN
    v_gratuity := v_years * 3 * v_weekly_wage;
  ELSE
    v_gratuity := (5 * 3 + (v_years - 5) * 4) * v_weekly_wage;
  END IF;

  RETURN jsonb_build_object(
    'years_service',   ROUND(v_years::numeric, 2),
    'gratuity_amount', ROUND(v_gratuity::numeric, 2),
    'basic_salary',    v_basic,
    'hire_date',       v_hire_date
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.calculate_gratuity(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.calculate_gratuity(uuid) TO authenticated;
