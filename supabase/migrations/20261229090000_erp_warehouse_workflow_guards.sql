-- Store the planned receiving warehouse without modifying historical orders.
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS warehouse_id uuid REFERENCES public.warehouses(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_purchase_orders_warehouse ON public.purchase_orders(warehouse_id);

-- Delete only unused master data. Explicit permission checks plus FK protection.
CREATE OR REPLACE FUNCTION public.erp_delete_unused_master(p_kind text,p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_kind='warehouses' THEN
    IF NOT public.erp_has_permission('settings','edit') THEN RAISE EXCEPTION 'PERMISSION_DENIED'; END IF;
    DELETE FROM public.warehouses WHERE id=p_id;
  ELSIF p_kind='cost_centers' THEN
    IF NOT public.erp_has_permission('finance','create') THEN RAISE EXCEPTION 'PERMISSION_DENIED'; END IF;
    -- Expense FK is SET NULL, so explicitly preserve that association.
    PERFORM 1 FROM public.cost_centers WHERE id=p_id FOR UPDATE;
    IF EXISTS(SELECT 1 FROM public.expenses WHERE cost_center_id=p_id) THEN RAISE EXCEPTION 'COST_CENTER_IN_USE'; END IF;
    DELETE FROM public.cost_centers WHERE id=p_id;
  ELSE RAISE EXCEPTION 'INVALID_MASTER_KIND';
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_DELETED'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_delete_unused_master(text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_delete_unused_master(text,uuid) TO authenticated;

-- Complete a transfer as a single atomic pair of stock movements.
-- Stock remains at the source until confirmed receiving; recheck availability under lock.
CREATE OR REPLACE FUNCTION public.erp_warehouse_transfer_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE line record; source_stock record;
BEGIN
  IF auth.uid() IS NULL OR NOT public.erp_has_permission('inventory','edit') THEN
    RAISE EXCEPTION 'PERMISSION_DENIED';
  END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'draft' OR NEW.created_by<>auth.uid() THEN RAISE EXCEPTION 'INVALID_TRANSFER'; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' THEN
    IF OLD.status<>'draft' THEN RAISE EXCEPTION 'TRANSFER_NOT_DRAFT'; END IF;
    RETURN OLD;
  END IF;
  IF NEW.status=OLD.status THEN
    IF OLD.status<>'draft' AND (NEW.from_warehouse_id IS DISTINCT FROM OLD.from_warehouse_id OR NEW.to_warehouse_id IS DISTINCT FROM OLD.to_warehouse_id OR NEW.created_by IS DISTINCT FROM OLD.created_by) THEN RAISE EXCEPTION 'TRANSFER_IMMUTABLE'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.from_warehouse_id IS DISTINCT FROM OLD.from_warehouse_id OR NEW.to_warehouse_id IS DISTINCT FROM OLD.to_warehouse_id THEN RAISE EXCEPTION 'TRANSFER_WAREHOUSE_CHANGED'; END IF;
  IF NOT ((OLD.status='draft' AND NEW.status IN ('pending_approval','cancelled')) OR
          (OLD.status='pending_approval' AND NEW.status IN ('approved','cancelled')) OR
          (OLD.status='approved' AND NEW.status='in_transit') OR
          (OLD.status='in_transit' AND NEW.status='received')) THEN
    RAISE EXCEPTION 'INVALID_TRANSFER_TRANSITION';
  END IF;
  IF NEW.status='approved' AND NOT (public.erp_has_permission('admin','edit') OR public.erp_has_permission('finance','edit')) THEN RAISE EXCEPTION 'PERMISSION_DENIED'; END IF;
  IF NEW.status='cancelled' THEN RETURN NEW; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.warehouse_transfer_items WHERE transfer_id=OLD.id) THEN RAISE EXCEPTION 'TRANSFER_NO_ITEMS'; END IF;
  IF NEW.status='received' THEN
    -- Lock existing inventory rows in consistent order; concurrent conflicting receipts roll back.
    PERFORM 1 FROM public.inventory WHERE warehouse_id IN (OLD.from_warehouse_id,OLD.to_warehouse_id)
      AND variant_id IN (SELECT variant_id FROM public.warehouse_transfer_items WHERE transfer_id=OLD.id)
      ORDER BY variant_id,warehouse_id FOR UPDATE;
  END IF;
  FOR line IN SELECT variant_id,sum(quantity_requested) qty FROM public.warehouse_transfer_items WHERE transfer_id=OLD.id GROUP BY variant_id ORDER BY variant_id LOOP
    SELECT quantity_on_hand,quantity_reserved,average_cost_usd INTO source_stock FROM public.inventory
      WHERE warehouse_id=OLD.from_warehouse_id AND variant_id=line.variant_id;
    IF NOT FOUND OR line.qty<=0 OR source_stock.quantity_on_hand-source_stock.quantity_reserved<line.qty THEN
      RAISE EXCEPTION 'TRANSFER_INSUFFICIENT_AVAILABLE';
    END IF;
    IF NEW.status='received' THEN
      PERFORM public.adjust_inventory(line.variant_id,OLD.from_warehouse_id,-line.qty,'transfer',NULL,'warehouse_transfer',OLD.id,'Warehouse transfer out');
      PERFORM public.adjust_inventory(line.variant_id,OLD.to_warehouse_id,line.qty,'transfer',source_stock.average_cost_usd,'warehouse_transfer',OLD.id,'Warehouse transfer in');
    END IF;
  END LOOP;
  IF NEW.status='received' THEN
    UPDATE public.warehouse_transfer_items SET quantity_received=quantity_requested WHERE transfer_id=OLD.id;
    NEW.received_by=auth.uid(); NEW.received_at=now();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_warehouse_transfer_guard() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS erp_warehouse_transfer_guard ON public.warehouse_transfers;
CREATE TRIGGER erp_warehouse_transfer_guard BEFORE INSERT OR UPDATE OR DELETE ON public.warehouse_transfers
FOR EACH ROW EXECUTE FUNCTION public.erp_warehouse_transfer_guard();
-- Drafts only; foreign key cascades their unposted lines.
CREATE POLICY erp_warehouse_transfer_delete_draft ON public.warehouse_transfers FOR DELETE TO authenticated
USING (status='draft' AND public.erp_has_permission('inventory','edit'));

-- A price deletion must not cascade historical pricing records.
CREATE OR REPLACE FUNCTION public.erp_delete_unused_prices(p_variants uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.erp_has_permission('finance','edit') THEN RAISE EXCEPTION 'PERMISSION_DENIED'; END IF;
  IF coalesce(cardinality(p_variants),0)=0 THEN RAISE EXCEPTION 'NO_PRICE_SELECTION'; END IF;
  PERFORM 1 FROM public.variant_prices WHERE variant_id=ANY(p_variants) FOR UPDATE;
  IF EXISTS(SELECT 1 FROM public.variant_prices vp WHERE vp.variant_id=ANY(p_variants)
    AND (vp.is_approved OR EXISTS(SELECT 1 FROM public.product_price_history h WHERE h.variant_price_id=vp.id))) THEN
    RAISE EXCEPTION 'PRICE_HISTORY_PROTECTED';
  END IF;
  DELETE FROM public.variant_prices WHERE variant_id=ANY(p_variants);
  IF NOT FOUND THEN RAISE EXCEPTION 'NO_PRICE_SELECTION'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_delete_unused_prices(uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_delete_unused_prices(uuid[]) TO authenticated;

-- Attach evidence to historical expenses without changing their financial status.
CREATE OR REPLACE FUNCTION public.erp_attach_unposted_expense_receipt(p_id uuid,p_path text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.erp_has_permission('finance','edit') THEN RAISE EXCEPTION 'PERMISSION_DENIED'; END IF;
  IF split_part(p_path,'/',1)<>auth.uid()::text OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='erp-expense-receipts' AND name=p_path) THEN RAISE EXCEPTION 'EXPENSE_RECEIPT_FILE_INVALID'; END IF;
  UPDATE public.expenses SET receipt_object_path=p_path WHERE id=p_id AND journal_entry_id IS NULL AND receipt_object_path IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'EXPENSE_NOT_EDITABLE'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_attach_unposted_expense_receipt(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_attach_unposted_expense_receipt(uuid,text) TO authenticated;

-- Create header and lines together; reject insufficient stock, duplicates and inactive warehouses.
CREATE OR REPLACE FUNCTION public.erp_create_warehouse_transfer(p_from uuid,p_to uuid,p_notes text,p_items jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE new_id uuid; line record; available numeric; doc_number text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.erp_has_permission('inventory','edit') THEN RAISE EXCEPTION 'PERMISSION_DENIED'; END IF;
  IF p_from=p_to OR (SELECT count(*) FROM public.warehouses WHERE id IN (p_from,p_to) AND is_active)<>2
    OR jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items)=0 THEN RAISE EXCEPTION 'INVALID_TRANSFER'; END IF;
  FOR line IN SELECT variant_id,sum(quantity_requested) qty,count(*) n,min(quantity_requested) minimum FROM jsonb_to_recordset(p_items) AS x(variant_id uuid,quantity_requested numeric) GROUP BY variant_id ORDER BY variant_id LOOP
    IF line.variant_id IS NULL OR line.n<>1 OR line.minimum IS NULL OR line.minimum<=0 THEN RAISE EXCEPTION 'INVALID_TRANSFER_ITEM'; END IF;
    SELECT quantity_on_hand-quantity_reserved INTO available FROM public.inventory WHERE variant_id=line.variant_id AND warehouse_id=p_from FOR UPDATE;
    IF NOT FOUND OR available<line.qty THEN RAISE EXCEPTION 'TRANSFER_INSUFFICIENT_AVAILABLE'; END IF;
  END LOOP;
  doc_number:=public.next_document_number('WT');
  INSERT INTO public.warehouse_transfers(transfer_number,from_warehouse_id,to_warehouse_id,notes,status,created_by)
    VALUES(doc_number,p_from,p_to,p_notes,'draft',auth.uid()) RETURNING id INTO new_id;
  INSERT INTO public.warehouse_transfer_items(transfer_id,variant_id,quantity_requested,notes)
    SELECT new_id,variant_id,quantity_requested,notes FROM jsonb_to_recordset(p_items) AS x(variant_id uuid,quantity_requested numeric,notes text);
  RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_create_warehouse_transfer(uuid,uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_create_warehouse_transfer(uuid,uuid,text,jsonb) TO authenticated;

-- Preserve draft-only line changes; received quantity is written by the guarded posting trigger.
CREATE POLICY erp_wti_restrict_insert ON public.warehouse_transfer_items AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (public.erp_has_permission('inventory','edit') AND EXISTS(SELECT 1 FROM public.warehouse_transfers wt WHERE wt.id=transfer_id AND wt.status='draft'));
CREATE POLICY erp_wti_restrict_update ON public.warehouse_transfer_items AS RESTRICTIVE FOR UPDATE TO authenticated
USING (public.erp_has_permission('inventory','edit') AND EXISTS(SELECT 1 FROM public.warehouse_transfers wt WHERE wt.id=transfer_id AND wt.status='draft'))
WITH CHECK (public.erp_has_permission('inventory','edit') AND EXISTS(SELECT 1 FROM public.warehouse_transfers wt WHERE wt.id=transfer_id AND wt.status='draft'));
CREATE POLICY erp_wti_restrict_delete ON public.warehouse_transfer_items AS RESTRICTIVE FOR DELETE TO authenticated
USING (public.erp_has_permission('inventory','edit'));
CREATE POLICY erp_wt_restrict_read ON public.warehouse_transfers AS RESTRICTIVE FOR SELECT TO authenticated
USING(public.erp_has_permission('inventory','view'));
CREATE POLICY erp_wti_restrict_read ON public.warehouse_transfer_items AS RESTRICTIVE FOR SELECT TO authenticated
USING(public.erp_has_permission('inventory','view'));
