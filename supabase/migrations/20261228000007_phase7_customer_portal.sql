-- ============================================================
-- Phase 7: Customer Portal (بوابة العميل)
-- Secure per-quotation token + customer response + delivery confirm
-- ============================================================

-- ── Portal columns on quotations ──────────────────────────────
ALTER TABLE public.quotations
  ADD COLUMN IF NOT EXISTS portal_token         uuid,
  ADD COLUMN IF NOT EXISTS portal_viewed_at     timestamptz,
  ADD COLUMN IF NOT EXISTS portal_responded_at  timestamptz,
  ADD COLUMN IF NOT EXISTS portal_response      text,
  ADD COLUMN IF NOT EXISTS portal_rejection_reason text;

-- Back-fill unique tokens for every existing quotation
UPDATE public.quotations
SET portal_token = uuid_generate_v4()
WHERE portal_token IS NULL;

-- Enforce NOT NULL + auto-generate for new rows
ALTER TABLE public.quotations ALTER COLUMN portal_token SET NOT NULL;
ALTER TABLE public.quotations ALTER COLUMN portal_token SET DEFAULT uuid_generate_v4();

CREATE UNIQUE INDEX IF NOT EXISTS idx_quotations_portal_token
  ON public.quotations (portal_token);

-- ── Delivery confirmation on sales_orders ─────────────────────
ALTER TABLE public.sales_orders
  ADD COLUMN IF NOT EXISTS delivery_confirmed_at         timestamptz,
  ADD COLUMN IF NOT EXISTS delivery_confirmed_via_portal boolean NOT NULL DEFAULT false;

-- ================================================================
-- RPC: get_portal_quote
-- Returns all data the customer portal needs for a given token.
-- Marks first view time. Callable by anon (SECURITY DEFINER).
-- ================================================================
CREATE OR REPLACE FUNCTION public.get_portal_quote(p_token uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_q      RECORD;
  v_so     RECORD;
  v_si     RECORD;
  v_viewed timestamptz;
BEGIN
  SELECT * INTO v_q FROM quotations WHERE portal_token = p_token;
  IF NOT FOUND THEN RETURN NULL; END IF;

  -- Record first portal view
  v_viewed := v_q.portal_viewed_at;
  IF v_viewed IS NULL THEN
    UPDATE quotations SET portal_viewed_at = now() WHERE id = v_q.id
      RETURNING portal_viewed_at INTO v_viewed;
  END IF;

  -- Look up associated sales order (most recent)
  SELECT id, order_number, status, expected_delivery,
         delivery_confirmed_at, delivery_confirmed_via_portal
    INTO v_so FROM sales_orders
   WHERE quotation_id = v_q.id ORDER BY created_at DESC LIMIT 1;

  -- Look up associated invoice (via order first, then directly)
  IF v_so.id IS NOT NULL THEN
    SELECT id, invoice_number, total_amount, amount_paid, amount_due,
           issue_date, due_date, status
      INTO v_si FROM sales_invoices
     WHERE order_id = v_so.id ORDER BY created_at DESC LIMIT 1;
  END IF;
  IF v_si.id IS NULL THEN
    SELECT id, invoice_number, total_amount, amount_paid, amount_due,
           issue_date, due_date, status
      INTO v_si FROM sales_invoices
     WHERE quotation_id = v_q.id ORDER BY created_at DESC LIMIT 1;
  END IF;

  RETURN json_build_object(
    'quotation', json_build_object(
      'id',                      v_q.id,
      'quotation_number',        v_q.quotation_number,
      'customer_name',           v_q.customer_name,
      'status',                  v_q.status,
      'currency',                v_q.currency,
      'subtotal',                v_q.subtotal,
      'discount_amount',         v_q.discount_amount,
      'vat_amount',              v_q.vat_amount,
      'total_amount',            v_q.total_amount,
      'valid_until',             v_q.valid_until,
      'notes',                   v_q.notes,
      'portal_response',         v_q.portal_response,
      'portal_rejection_reason', v_q.portal_rejection_reason,
      'portal_responded_at',     v_q.portal_responded_at,
      'portal_viewed_at',        v_viewed,
      'created_at',              v_q.created_at
    ),
    'items', (
      SELECT json_agg(json_build_object(
        'description',    COALESCE(qi.description, ''),
        'description_ar', qi.description_ar,
        'quantity',       qi.quantity,
        'unit_price',     qi.unit_price,
        'discount_pct',   qi.discount_pct,
        'line_total',     qi.line_total
      ) ORDER BY qi.sort_order)
      FROM quotation_items qi
      WHERE qi.quotation_id = v_q.id
    ),
    'sales_order', CASE WHEN v_so.id IS NOT NULL THEN json_build_object(
      'order_number',                   v_so.order_number,
      'status',                         v_so.status,
      'expected_delivery',              v_so.expected_delivery,
      'delivery_confirmed_at',          v_so.delivery_confirmed_at,
      'delivery_confirmed_via_portal',  v_so.delivery_confirmed_via_portal
    ) ELSE NULL END,
    'invoice', CASE WHEN v_si.id IS NOT NULL THEN json_build_object(
      'invoice_number', v_si.invoice_number,
      'total_amount',   v_si.total_amount,
      'amount_paid',    v_si.amount_paid,
      'amount_due',     v_si.amount_due,
      'issue_date',     v_si.issue_date,
      'due_date',       v_si.due_date,
      'status',         v_si.status
    ) ELSE NULL END
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.get_portal_quote(uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.get_portal_quote(uuid) TO authenticated;

-- ================================================================
-- RPC: portal_respond_quotation
-- Customer accepts or rejects the quotation via portal token.
-- Callable by anon.
-- ================================================================
CREATE OR REPLACE FUNCTION public.portal_respond_quotation(
  p_token    uuid,
  p_response text,
  p_reason   text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_response NOT IN ('accepted', 'rejected') THEN
    RAISE EXCEPTION 'Invalid response: must be accepted or rejected';
  END IF;

  UPDATE quotations
  SET portal_response         = p_response,
      portal_responded_at     = now(),
      portal_rejection_reason = CASE WHEN p_response = 'rejected' THEN p_reason ELSE NULL END,
      updated_at              = now()
  WHERE portal_token = p_token
    AND status <> 'cancelled';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quotation not found or is cancelled';
  END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.portal_respond_quotation(uuid, text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.portal_respond_quotation(uuid, text, text) TO authenticated;

-- ================================================================
-- RPC: portal_confirm_delivery
-- Customer confirms receipt of goods via portal token.
-- Callable by anon.
-- ================================================================
CREATE OR REPLACE FUNCTION public.portal_confirm_delivery(p_token uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_qid uuid;
BEGIN
  SELECT id INTO v_qid FROM quotations WHERE portal_token = p_token;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Quotation not found';
  END IF;

  UPDATE sales_orders
  SET delivery_confirmed_at         = now(),
      delivery_confirmed_via_portal = true,
      updated_at                    = now()
  WHERE quotation_id = v_qid
    AND delivery_confirmed_at IS NULL;
END;
$$;
GRANT EXECUTE ON FUNCTION public.portal_confirm_delivery(uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.portal_confirm_delivery(uuid) TO authenticated;
