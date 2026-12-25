-- Quantity discounts are based on the customer's approved Wholesale list, never a manual price.
-- Total full cartons across SKUs. Higher bands require separate deposit/contract authorization.
CREATE OR REPLACE FUNCTION public.erp_validate_carton_discount(p_customer_id uuid,p_items jsonb)
RETURNS numeric LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE cartons numeric; discount numeric; missing integer; invalid integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.erp_has_permission('sales','create') OR NOT public.erp_has_permission('sales','edit') THEN RAISE EXCEPTION 'Permission denied' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid items'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.customers c JOIN public.price_tiers t ON t.id=c.price_tier_id WHERE c.id=p_customer_id AND c.is_active AND t.is_active AND lower(t.name)='wholesale') THEN RAISE EXCEPTION 'Quantity policy requires the Wholesale customer price list'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_items) x(variant_id uuid,quantity numeric) WHERE variant_id IS NULL OR quantity IS NULL OR quantity<=0 OR quantity>999999999 OR quantity<>round(quantity,3)) THEN RAISE EXCEPTION 'Invalid quantity'; END IF;
 SELECT coalesce(sum(floor(g.qty/v.units_per_carton)),0),count(*) FILTER (WHERE v.units_per_carton IS NULL),count(*) FILTER (WHERE v.id IS NULL OR NOT v.is_active) INTO cartons,missing,invalid
 FROM (SELECT variant_id,sum(quantity) qty FROM jsonb_to_recordset(p_items) x(variant_id uuid,quantity numeric) GROUP BY variant_id) g
 LEFT JOIN public.product_variants v ON v.id=g.variant_id;
 IF missing>0 OR invalid>0 THEN RAISE EXCEPTION 'Configure carton size for all items'; END IF;
 IF cartons>50 THEN RAISE EXCEPTION 'This band requires verified deposit or management contract; use approved manual discount'; END IF;
 discount:=CASE WHEN cartons>=21 THEN 12 WHEN cartons>=11 THEN 8 WHEN cartons>=6 THEN 5 ELSE 0 END;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_items) x(discount_pct numeric) WHERE discount_pct IS DISTINCT FROM discount) THEN RAISE EXCEPTION 'Carton discount changed; refresh the order'; END IF;
 RETURN discount;
END $$;
REVOKE ALL ON FUNCTION public.erp_validate_carton_discount(uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_validate_carton_discount(uuid,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_erp_quantity_sales_draft(p_kind text,p_customer_id uuid,p_issue_date date,p_due_date date,p_notes text,p_items jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
BEGIN
 PERFORM public.erp_validate_carton_discount(p_customer_id,p_items);
 RETURN public.create_erp_sales_document_draft(p_kind,p_customer_id,p_issue_date,p_due_date,p_notes,p_items);
END $$;
REVOKE ALL ON FUNCTION public.create_erp_quantity_sales_draft(text,uuid,date,date,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_erp_quantity_sales_draft(text,uuid,date,date,text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_erp_quantity_quotation_draft(p_customer_id uuid,p_expiry_date date,p_notes text,p_items jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
BEGIN
 PERFORM public.erp_validate_carton_discount(p_customer_id,p_items);
 RETURN public.create_erp_quotation_draft(p_customer_id,p_expiry_date,p_notes,p_items);
END $$;
REVOKE ALL ON FUNCTION public.create_erp_quantity_quotation_draft(uuid,date,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_erp_quantity_quotation_draft(uuid,date,text,jsonb) TO authenticated;
