-- Remove warehouse records only after physical and reserved balances are zero.
CREATE POLICY inventory_delete_empty ON public.inventory
FOR DELETE TO authenticated
USING (public.erp_has_permission('inventory','delete') AND quantity_on_hand=0 AND quantity_reserved=0);

CREATE OR REPLACE FUNCTION public.erp_inventory_rows()
RETURNS TABLE(inventory_id uuid,variant_id uuid,warehouse_id uuid,sku text,product_name text,product_name_ar text,size text,quantity_on_hand numeric,quantity_reserved numeric,minimum_stock numeric,average_cost_usd numeric,stock_value_usd numeric,is_low_stock boolean,warehouse_name text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
 SELECT i.id,pv.id,i.warehouse_id,pv.sku,coalesce(p.name,pv.sku),p.name_ar,pv.size,i.quantity_on_hand,i.quantity_reserved,i.minimum_stock,i.average_cost_usd,i.quantity_on_hand*i.average_cost_usd,i.quantity_on_hand<=i.minimum_stock AND i.minimum_stock>0,w.name
 FROM public.inventory i JOIN public.product_variants pv ON pv.id=i.variant_id LEFT JOIN public.products p ON p.id=pv.product_id JOIN public.warehouses w ON w.id=i.warehouse_id
 WHERE public.erp_has_permission('inventory','view')
 ORDER BY p.name,pv.size,w.name;
$$;
REVOKE ALL ON FUNCTION public.erp_inventory_rows() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_inventory_rows() TO authenticated;

CREATE OR REPLACE FUNCTION public.erp_delete_empty_inventory(p_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE n integer; expected integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.erp_has_permission('inventory','delete') THEN
   RAISE EXCEPTION 'INVENTORY_DELETE_FORBIDDEN' USING ERRCODE='42501';
 END IF;
 IF p_ids IS NULL OR cardinality(p_ids)=0 OR cardinality(p_ids)>1000 OR array_position(p_ids,NULL) IS NOT NULL THEN
   RAISE EXCEPTION 'INVALID_INVENTORY_SELECTION';
 END IF;
 SELECT count(DISTINCT x) INTO expected FROM unnest(p_ids) x;
 DELETE FROM public.inventory WHERE id=ANY(p_ids) AND quantity_on_hand=0 AND quantity_reserved=0;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>expected THEN
   RAISE EXCEPTION 'INVENTORY_NOT_EMPTY_OR_CHANGED' USING ERRCODE='P0001';
 END IF;
 RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.erp_delete_empty_inventory(uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_delete_empty_inventory(uuid[]) TO authenticated;
