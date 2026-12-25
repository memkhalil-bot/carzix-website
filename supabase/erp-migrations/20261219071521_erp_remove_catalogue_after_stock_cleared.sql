CREATE OR REPLACE FUNCTION public.erp_remove_catalogue_variants(p_variant_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v uuid; p uuid; removed integer:=0; retained integer:=0; expected integer; locked_count integer;
BEGIN
 IF auth.uid() IS NULL OR NOT erp_field_private.has_role(ARRAY['owner','admin']) OR NOT public.erp_has_permission('inventory','delete') OR NOT public.erp_has_permission('products','delete') OR NOT public.erp_has_permission('products','edit') THEN
   RAISE EXCEPTION 'CATALOGUE_DELETE_FORBIDDEN' USING ERRCODE='42501';
 END IF;
 IF p_variant_ids IS NULL OR cardinality(p_variant_ids) NOT BETWEEN 1 AND 1000 OR array_position(p_variant_ids,NULL) IS NOT NULL THEN RAISE EXCEPTION 'INVALID_INVENTORY_SELECTION'; END IF;
 SELECT count(DISTINCT x) INTO expected FROM unnest(p_variant_ids) x;
 PERFORM id FROM public.product_variants WHERE id=ANY(p_variant_ids) ORDER BY id FOR UPDATE;
 GET DIAGNOSTICS locked_count=ROW_COUNT;
 IF locked_count<>expected THEN RAISE EXCEPTION 'CATALOGUE_SELECTION_CHANGED'; END IF;
 PERFORM i.id FROM public.inventory i WHERE i.variant_id=ANY(p_variant_ids) ORDER BY i.id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.inventory i WHERE i.variant_id=ANY(p_variant_ids) AND (i.quantity_on_hand<>0 OR i.quantity_reserved<>0))
 OR EXISTS(SELECT 1 FROM public.rep_stock_custody c WHERE c.variant_id=ANY(p_variant_ids) AND c.quantity_held<>0) THEN
   RAISE EXCEPTION 'CATALOGUE_STOCK_NOT_CLEARED';
 END IF;
 FOR v,p IN SELECT id,product_id FROM public.product_variants WHERE id=ANY(p_variant_ids) ORDER BY id LOOP
   DELETE FROM public.inventory WHERE variant_id=v AND quantity_on_hand=0 AND quantity_reserved=0;
   BEGIN
     DELETE FROM public.product_variants WHERE id=v;
     IF NOT FOUND THEN RAISE EXCEPTION 'CATALOGUE_DELETE_FORBIDDEN'; END IF;
     removed:=removed+1;
   EXCEPTION WHEN foreign_key_violation THEN
     UPDATE public.product_variants SET is_active=false WHERE id=v;
     IF NOT FOUND THEN RAISE EXCEPTION 'CATALOGUE_DELETE_FORBIDDEN'; END IF;
     retained:=retained+1;
   END;
   -- A parent product with no active sizes must not remain available for sale.
   IF NOT EXISTS(SELECT 1 FROM public.product_variants WHERE product_id=p AND is_active) THEN
     UPDATE public.products SET status='discontinued',is_published=false WHERE id=p;
   END IF;
 END LOOP;
 RETURN jsonb_build_object('deleted',removed,'removed_from_catalogue_with_history',retained);
END $$;
REVOKE ALL ON FUNCTION public.erp_remove_catalogue_variants(uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_remove_catalogue_variants(uuid[]) TO authenticated;
