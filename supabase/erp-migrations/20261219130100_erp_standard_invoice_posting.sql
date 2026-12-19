-- Owner-approved posting using the existing CARZIX account mapping and weighted-average cost.
-- Existing documents are not rewritten. A posted invoice is locked; reversals require a separate workflow.
CREATE OR REPLACE FUNCTION public.confirm_invoice(p_invoice_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog, public, pg_temp AS $$
DECLARE
  inv public.sales_invoices%ROWTYPE; cfg public.company_settings%ROWTYPE;
  dn public.delivery_notes%ROWTYPE; stock public.inventory%ROWTYPE;
  item record; emp uuid; wh uuid; ar_id uuid; rev_id uuid; cogs_id uuid; inv_id uuid; je uuid;
  item_count integer; total numeric; cost numeric:=0; line_cost numeric; wh_count integer;
BEGIN
  emp:=erp_field_private.actor_id();
  IF emp IS NULL OR NOT public.erp_has_permission('sales','approve') OR NOT public.erp_has_permission('inventory','edit') OR NOT public.erp_has_permission('finance','create') THEN
    RAISE EXCEPTION 'Posting requires sales approval, inventory edit and finance create permissions' USING ERRCODE='42501';
  END IF;
  SELECT * INTO inv FROM public.sales_invoices WHERE id=p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invoice not found'; END IF;
  IF inv.status='confirmed' AND EXISTS(SELECT 1 FROM public.journal_entries WHERE reference_type='sales_invoice' AND reference_id=inv.id AND status='posted') THEN RETURN; END IF;
  IF inv.status<>'draft' OR inv.invoice_number LIKE 'FIELD-%' OR inv.is_test OR inv.currency::text<>'QAR' OR inv.exchange_rate<>1 OR inv.vat_amount<>0 OR inv.amount_paid<>0 OR inv.customer_id IS NULL THEN RAISE EXCEPTION 'Only unpaid QAR draft invoices without tax can be posted'; END IF;
  IF EXISTS(SELECT 1 FROM public.journal_entries WHERE reference_type='sales_invoice' AND reference_id=inv.id) OR EXISTS(SELECT 1 FROM public.inventory_transactions WHERE reference_type='sales_invoice' AND reference_id=inv.id) THEN RAISE EXCEPTION 'Existing invoice posting requires reconciliation'; END IF;
  SELECT * INTO STRICT cfg FROM public.company_settings WHERE singleton_guard FOR SHARE;
  IF cfg.base_currency::text<>'QAR' OR cfg.usd_to_qar_rate<=0 OR cfg.default_vat_rate<>0 THEN RAISE EXCEPTION 'QAR exchange rate and zero VAT configuration required'; END IF;
  SELECT count(*),sum(line_total) INTO item_count,total FROM public.sales_invoice_items WHERE invoice_id=inv.id;
  IF item_count=0 OR total IS NULL OR total<=0 OR total<>inv.total_amount OR inv.subtotal<>total OR inv.discount_amount<>0 OR EXISTS(
    SELECT 1 FROM public.sales_invoice_items WHERE invoice_id=inv.id AND (variant_id IS NULL OR quantity<=0 OR unit_price<=0 OR discount_pct NOT BETWEEN 0 AND 100 OR line_total<>round(quantity*unit_price*(1-discount_pct/100),2))
  ) THEN RAISE EXCEPTION 'Invoice totals or items are invalid'; END IF;
  ar_id:=erp_field_private.account('1200','asset'); rev_id:=erp_field_private.account('4000','revenue');
  cogs_id:=erp_field_private.account('5000','expense'); inv_id:=erp_field_private.account('1300','asset');
  IF inv.dn_id IS NULL THEN
    IF inv.order_id IS NOT NULL THEN RAISE EXCEPTION 'Linked order must have a dispatched delivery note before posting'; END IF;
    SELECT count(*) INTO wh_count FROM public.warehouses WHERE is_active;
    IF wh_count<>1 THEN RAISE EXCEPTION 'Select warehouse via delivery note: exactly one active warehouse required for direct invoices'; END IF;
    SELECT id INTO STRICT wh FROM public.warehouses WHERE is_active;
    FOR item IN SELECT variant_id,sum(quantity) qty FROM public.sales_invoice_items WHERE invoice_id=inv.id GROUP BY variant_id ORDER BY variant_id LOOP
      SELECT * INTO stock FROM public.inventory WHERE warehouse_id=wh AND variant_id=item.variant_id FOR UPDATE;
      IF NOT FOUND OR stock.quantity_on_hand-stock.quantity_reserved<item.qty OR stock.average_cost_usd IS NULL OR stock.average_cost_usd<=0 THEN RAISE EXCEPTION 'Insufficient unreserved stock or missing product cost'; END IF;
      line_cost:=round(stock.average_cost_usd*item.qty*cfg.usd_to_qar_rate,2); cost:=cost+line_cost;
      PERFORM public.adjust_inventory(item.variant_id,wh,-item.qty,'sale'::public.inventory_txn_type,stock.average_cost_usd,'sales_invoice',inv.id,'Invoice '||inv.invoice_number);
    END LOOP;
  ELSE
    SELECT * INTO dn FROM public.delivery_notes WHERE id=inv.dn_id FOR UPDATE;
    IF NOT FOUND OR dn.status::text NOT IN ('dispatched','delivered') OR dn.customer_id IS DISTINCT FROM inv.customer_id OR (inv.order_id IS NOT NULL AND dn.order_id IS DISTINCT FROM inv.order_id) THEN RAISE EXCEPTION 'Delivery note is not dispatched for this customer/order'; END IF;
    IF EXISTS(SELECT 1 FROM public.sales_invoices WHERE dn_id=dn.id AND id<>inv.id AND status='confirmed') THEN RAISE EXCEPTION 'Delivery note already invoiced'; END IF;
    IF EXISTS(SELECT 1 FROM public.inventory_transactions WHERE reference_type='delivery_note' AND reference_id=dn.id AND (txn_type::text<>'sale' OR quantity>=0 OR warehouse_id<>dn.warehouse_id OR unit_cost_usd IS NULL OR unit_cost_usd<=0)) THEN RAISE EXCEPTION 'Delivery note cost snapshot missing or inconsistent'; END IF;
    IF EXISTS(
      WITH i AS (SELECT variant_id,sum(quantity) qty FROM public.sales_invoice_items WHERE invoice_id=inv.id GROUP BY variant_id),
      d AS (SELECT variant_id,sum(-quantity) qty FROM public.inventory_transactions WHERE reference_type='delivery_note' AND reference_id=dn.id GROUP BY variant_id)
      SELECT 1 FROM i FULL JOIN d USING(variant_id) WHERE i.qty IS DISTINCT FROM d.qty
    ) THEN RAISE EXCEPTION 'Invoice quantities must match dispatched stock exactly'; END IF;
    SELECT coalesce(sum(round(-quantity*unit_cost_usd*cfg.usd_to_qar_rate,2)),0) INTO cost FROM public.inventory_transactions WHERE reference_type='delivery_note' AND reference_id=dn.id;
    -- Dispatch already reduced stock. Only recognize cost in the journal, never deduct again.
  END IF;
  INSERT INTO public.journal_entries(entry_number,entry_date,description,reference_type,reference_id,status,posted_by)
  VALUES('JE-'||inv.invoice_number,inv.issue_date,'Sales invoice '||inv.invoice_number,'sales_invoice',inv.id,'draft',emp) RETURNING id INTO je;
  INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount) VALUES(je,ar_id,total,0),(je,rev_id,0,total);
  IF cost>0 THEN INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount) VALUES(je,cogs_id,cost,0),(je,inv_id,0,cost); END IF;
  UPDATE public.journal_entries SET status='posted',total_debit=total+cost,total_credit=total+cost,posted_at=now() WHERE id=je;
  UPDATE public.sales_invoices SET status='confirmed',confirmed_by=emp,confirmed_at=now() WHERE id=inv.id;
END $$;
REVOKE ALL ON FUNCTION public.confirm_invoice(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.confirm_invoice(uuid) TO authenticated;

-- Prevent clients from skipping the posting RPC. The pre-existing dedicated field invoice
-- function runs as the trusted database owner; its own immutable workflow stays unchanged.
CREATE OR REPLACE FUNCTION public.guard_standard_invoice_posting()
RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog, public, pg_temp AS $$
DECLARE trusted boolean;
BEGIN
  trusted:=current_user=(SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='public.confirm_invoice(uuid)'::regprocedure);
  IF TG_OP='INSERT' THEN
    IF (NEW.status='confirmed' OR NEW.invoice_number LIKE 'FIELD-%') AND NOT trusted THEN RAISE EXCEPTION 'Use invoice posting workflow' USING ERRCODE='42501'; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='UPDATE' AND (OLD.status IS DISTINCT FROM NEW.status AND NEW.status='confirmed' OR NEW.invoice_number LIKE 'FIELD-%' AND OLD.invoice_number NOT LIKE 'FIELD-%') AND NOT trusted THEN RAISE EXCEPTION 'Use invoice posting workflow' USING ERRCODE='42501'; END IF;
  IF OLD.invoice_number NOT LIKE 'FIELD-%' AND OLD.status='confirmed' THEN
    IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Posted invoice cannot be deleted; use reversal workflow'; END IF;
    IF (to_jsonb(NEW)-ARRAY['amount_paid','amount_due','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['amount_paid','amount_due','updated_at']) THEN
      -- Only the trusted posting call can perform the final draft -> confirmed transition.
      IF NOT (OLD.status='draft' AND NEW.status='confirmed' AND trusted) THEN RAISE EXCEPTION 'Posted invoice is immutable; use reversal workflow'; END IF;
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER standard_invoice_posting_guard BEFORE INSERT OR UPDATE OR DELETE ON public.sales_invoices FOR EACH ROW EXECUTE FUNCTION public.guard_standard_invoice_posting();

-- Serializes line edits with confirmation; field sales uses the dedicated existing guard.
CREATE OR REPLACE FUNCTION public.guard_standard_invoice_lines()
RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog, public, pg_temp AS $$
DECLARE k uuid; h public.sales_invoices%ROWTYPE;
BEGIN
  IF TG_OP='UPDATE' AND NEW.invoice_id IS DISTINCT FROM OLD.invoice_id THEN RAISE EXCEPTION 'Invoice line cannot be reparented'; END IF;
  k:=CASE WHEN TG_OP='DELETE' THEN OLD.invoice_id ELSE NEW.invoice_id END;
  SELECT * INTO h FROM public.sales_invoices WHERE id=k FOR UPDATE;
  IF FOUND AND h.invoice_number NOT LIKE 'FIELD-%' AND h.status<>'draft' THEN RAISE EXCEPTION 'Confirmed invoice lines cannot be changed'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER standard_invoice_line_guard BEFORE INSERT OR UPDATE OR DELETE ON public.sales_invoice_items FOR EACH ROW EXECUTE FUNCTION public.guard_standard_invoice_lines();

-- Dispatch records the weighted-average cost at the actual outbound transaction.
-- Lock the note and stock, and release only this order's reservation, never unrelated reservations.
CREATE OR REPLACE FUNCTION public.dispatch_delivery_note(p_dn_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog, public, pg_temp AS $$
DECLARE dn public.delivery_notes%ROWTYPE; i record; st public.inventory%ROWTYPE; oi public.sales_order_items%ROWTYPE; emp uuid;
BEGIN
  emp:=erp_field_private.actor_id();
  IF emp IS NULL OR NOT public.erp_has_permission('inventory','edit') THEN RAISE EXCEPTION 'Permission denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO dn FROM public.delivery_notes WHERE id=p_dn_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Delivery note not found'; END IF;
  IF dn.status::text IN ('dispatched','delivered') THEN RETURN; END IF;
  IF dn.status::text NOT IN ('picking','packed') THEN RAISE EXCEPTION 'Delivery note not in picking/packed status'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.delivery_note_items WHERE dn_id=dn.id) OR EXISTS(SELECT 1 FROM public.inventory_transactions WHERE reference_type='delivery_note' AND reference_id=dn.id) THEN RAISE EXCEPTION 'Delivery note items missing or previously moved'; END IF;
  FOR i IN SELECT * FROM public.delivery_note_items WHERE dn_id=dn.id ORDER BY variant_id,id LOOP
    IF i.variant_id IS NULL OR i.quantity_dispatched<=0 OR i.quantity_dispatched>i.quantity_ordered THEN RAISE EXCEPTION 'Invalid dispatch quantity'; END IF;
    SELECT * INTO st FROM public.inventory WHERE warehouse_id=dn.warehouse_id AND variant_id=i.variant_id FOR UPDATE;
    IF NOT FOUND OR st.average_cost_usd IS NULL OR st.average_cost_usd<=0 OR st.quantity_on_hand<i.quantity_dispatched THEN RAISE EXCEPTION 'Insufficient stock or missing cost'; END IF;
    IF i.order_item_id IS NOT NULL THEN
      SELECT * INTO oi FROM public.sales_order_items WHERE id=i.order_item_id FOR UPDATE;
      IF NOT FOUND OR oi.order_id IS DISTINCT FROM dn.order_id OR oi.variant_id<>i.variant_id OR oi.warehouse_id IS DISTINCT FROM dn.warehouse_id OR oi.quantity_reserved<i.quantity_dispatched OR st.quantity_reserved<i.quantity_dispatched OR oi.quantity_delivered+i.quantity_dispatched>oi.quantity_ordered THEN RAISE EXCEPTION 'Order reservation does not match delivery'; END IF;
      PERFORM public.release_stock_reservation(oi.id,dn.warehouse_id,i.quantity_dispatched);
      UPDATE public.sales_order_items SET quantity_delivered=quantity_delivered+i.quantity_dispatched WHERE id=oi.id;
    ELSIF dn.order_id IS NOT NULL OR st.quantity_on_hand-st.quantity_reserved<i.quantity_dispatched THEN
      RAISE EXCEPTION 'Delivery requires valid order reservation or available unreserved stock';
    END IF;
    PERFORM public.adjust_inventory(i.variant_id,dn.warehouse_id,-i.quantity_dispatched,'sale'::public.inventory_txn_type,st.average_cost_usd,'delivery_note',dn.id,'Dispatched via DN '||dn.dn_number);
  END LOOP;
  UPDATE public.delivery_notes SET status='dispatched',dispatched_by=emp,dispatched_at=now(),dispatch_date=(now() AT TIME ZONE 'Asia/Qatar')::date WHERE id=dn.id;
END $$;
REVOKE ALL ON FUNCTION public.dispatch_delivery_note(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dispatch_delivery_note(uuid) TO authenticated;

-- Posted invoice journals are immutable, including their lines.
CREATE OR REPLACE FUNCTION public.guard_posted_sales_journal()
RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog, public, pg_temp AS $$
DECLARE h public.journal_entries%ROWTYPE; k uuid;
BEGIN
 IF TG_TABLE_NAME='journal_entries' THEN
   IF OLD.reference_type='sales_invoice' AND OLD.status='posted' THEN RAISE EXCEPTION 'Posted sales journal requires a reversal'; END IF;
 ELSE
   IF TG_OP='UPDATE' AND OLD.entry_id<>NEW.entry_id THEN RAISE EXCEPTION 'Journal line cannot be reparented'; END IF;
   k:=CASE WHEN TG_OP='INSERT' THEN NEW.entry_id ELSE OLD.entry_id END;
   SELECT * INTO h FROM public.journal_entries WHERE id=k FOR UPDATE;
   IF FOUND AND h.reference_type='sales_invoice' AND h.status='posted' THEN RAISE EXCEPTION 'Posted sales journal lines are immutable'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER standard_invoice_journal_guard BEFORE UPDATE OR DELETE ON public.journal_entries FOR EACH ROW EXECUTE FUNCTION public.guard_posted_sales_journal();
CREATE TRIGGER standard_invoice_journal_line_guard BEFORE INSERT OR UPDATE OR DELETE ON public.journal_entry_lines FOR EACH ROW EXECUTE FUNCTION public.guard_posted_sales_journal();
