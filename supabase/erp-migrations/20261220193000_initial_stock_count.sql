-- Initial stock reimport only; operational stock counts require normal accounting workflow.
CREATE OR REPLACE FUNCTION public.erp_apply_initial_stock_count(p_rows jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog,public,pg_temp AS $
DECLARE item record; stock public.inventory%ROWTYPE; rate numeric; unit_cost numeric; changed integer:=0;
BEGIN
 IF auth.uid() IS NULL OR NOT erp_field_private.has_role(ARRAY['owner','admin']) OR NOT public.erp_has_permission('inventory','edit') THEN
  RAISE EXCEPTION 'STOCK_IMPORT_FORBIDDEN' USING ERRCODE='42501';
 END IF;
 IF p_rows IS NULL OR jsonb_typeof(p_rows)<>'array' OR jsonb_array_length(p_rows) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'INVALID_STOCK_COUNT'; END IF;
 LOCK TABLE public.inventory,public.inventory_transactions,public.sales_invoices,public.sales_orders,public.delivery_notes,public.goods_receipts,public.purchase_orders,public.supplier_invoices,public.rep_stock_transfers,public.rep_stock_custody,public.sales_returns,public.journal_entries IN SHARE ROW EXCLUSIVE MODE;
 IF EXISTS(SELECT 1 FROM public.inventory_transactions WHERE txn_type<>'opening_balance' AND coalesce(reference_type,'') NOT IN ('opening_balance_reset','initial_stock_reimport'))
 OR EXISTS(SELECT 1 FROM public.sales_invoices) OR EXISTS(SELECT 1 FROM public.sales_orders)
 OR EXISTS(SELECT 1 FROM public.delivery_notes) OR EXISTS(SELECT 1 FROM public.goods_receipts)
 OR EXISTS(SELECT 1 FROM public.purchase_orders) OR EXISTS(SELECT 1 FROM public.supplier_invoices)
 OR EXISTS(SELECT 1 FROM public.rep_stock_transfers) OR EXISTS(SELECT 1 FROM public.rep_stock_custody)
 OR EXISTS(SELECT 1 FROM public.sales_returns) OR EXISTS(SELECT 1 FROM public.journal_entries)
 OR EXISTS(SELECT 1 FROM public.inventory WHERE quantity_reserved<>0)
 THEN RAISE EXCEPTION 'INITIAL_STOCK_ONLY'; END IF;
 IF (SELECT count(DISTINCT inventory_id) FROM jsonb_to_recordset(p_rows) AS x(inventory_id uuid))<>jsonb_array_length(p_rows) THEN RAISE EXCEPTION 'DUPLICATE_STOCK_ROWS'; END IF;
 SELECT usd_to_qar_rate INTO rate FROM public.company_settings LIMIT 1;
 FOR item IN SELECT * FROM jsonb_to_recordset(p_rows) AS x(inventory_id uuid,expected numeric,counted numeric,unit_cost_qar numeric) ORDER BY inventory_id LOOP
  IF item.expected IS NULL OR item.counted IS NULL OR item.counted<0 OR item.counted>=1000000000 OR round(item.counted,3)<>item.counted OR (item.unit_cost_qar IS NOT NULL AND (item.unit_cost_qar<=0 OR item.unit_cost_qar>=100000000 OR round(item.unit_cost_qar,4)<>item.unit_cost_qar)) THEN RAISE EXCEPTION 'INVALID_STOCK_COUNT'; END IF;
  SELECT * INTO STRICT stock FROM public.inventory WHERE id=item.inventory_id FOR UPDATE;
  IF stock.quantity_on_hand<>item.expected THEN RAISE EXCEPTION 'STALE_STOCK_COUNT'; END IF;
  IF item.unit_cost_qar IS NOT NULL AND (rate IS NULL OR rate<=0) THEN RAISE EXCEPTION 'MISSING_EXCHANGE_RATE'; END IF;
  unit_cost:=coalesce(round(item.unit_cost_qar/nullif(rate,0),4),stock.average_cost_usd);
  IF item.counted>0 AND (unit_cost IS NULL OR unit_cost<=0) THEN RAISE EXCEPTION 'STOCK_COST_REQUIRED'; END IF;
  IF item.counted=stock.quantity_on_hand AND (item.unit_cost_qar IS NULL OR unit_cost=stock.average_cost_usd OR item.counted=0) THEN CONTINUE; END IF;
  -- If the opening unit cost was corrected, reverse the existing opening quantity before adding the replacement.
  IF stock.quantity_on_hand>0 AND item.unit_cost_qar IS NOT NULL AND unit_cost<>stock.average_cost_usd THEN
    PERFORM public.adjust_inventory(stock.variant_id,stock.warehouse_id,-stock.quantity_on_hand,'adjustment',stock.average_cost_usd,'initial_stock_reimport',NULL,'Initial Excel opening stock cost correction');
    stock.quantity_on_hand:=0;
  END IF;
  IF item.counted<>stock.quantity_on_hand THEN
    PERFORM public.adjust_inventory(stock.variant_id,stock.warehouse_id,item.counted-stock.quantity_on_hand,'adjustment',unit_cost,'initial_stock_reimport',NULL,'Owner-approved opening stock Excel import');
  END IF;
  changed:=changed+1;
 END LOOP;
 RETURN changed;
END $$;
REVOKE ALL ON FUNCTION public.erp_apply_initial_stock_count(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_apply_initial_stock_count(jsonb) TO authenticated;
