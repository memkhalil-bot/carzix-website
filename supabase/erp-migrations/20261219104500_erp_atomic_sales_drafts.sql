-- Review/staging only until production release is approved.
-- Keep the existing counter callable from RPCs with an empty search_path; public CREATE is denied to anon/authenticated.
ALTER FUNCTION public.next_document_number(text) SET search_path TO pg_catalog, public, pg_temp;
-- Same permission and price checks as create_erp_quotation_draft.
-- Does not post, reserve or change existing financial records.
CREATE OR REPLACE FUNCTION public.create_erp_sales_document_draft(
  p_kind text, p_customer_id uuid, p_issue_date date, p_due_date date, p_notes text, p_items jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE
  c public.customers%ROWTYPE; tier_id uuid; item jsonb; v record;
  price numeric; qty numeric; discount numeric; line_total numeric; total numeric:=0;
  doc_id uuid; doc_number text; prepared jsonb:='[]'::jsonb;
  day_qatar date:=(now() AT TIME ZONE 'Asia/Qatar')::date;
  issue_day date:=coalesce(p_issue_date,day_qatar);
BEGIN
  IF auth.uid() IS NULL OR NOT public.erp_has_permission('sales','create') OR NOT public.erp_has_permission('sales','edit') THEN
    RAISE EXCEPTION 'Permission denied' USING ERRCODE='42501';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('order','invoice') THEN RAISE EXCEPTION 'Invalid document kind'; END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid items'; END IF;
  IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid item count'; END IF;
  IF p_kind='invoice' AND (p_due_date IS NULL OR p_due_date<issue_day OR issue_day>day_qatar) THEN RAISE EXCEPTION 'Invalid invoice dates'; END IF;
  IF p_kind='order' AND p_due_date<day_qatar THEN RAISE EXCEPTION 'Invalid delivery date'; END IF;
  SELECT * INTO STRICT c FROM public.customers WHERE id=p_customer_id AND is_active;
  tier_id:=c.price_tier_id;
  IF tier_id IS NULL THEN SELECT id INTO STRICT tier_id FROM public.price_tiers WHERE is_active AND is_default; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.price_tiers WHERE id=tier_id AND is_active) THEN RAISE EXCEPTION 'Invalid customer price tier'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    qty:=(item->>'quantity')::numeric; discount:=coalesce((item->>'discount_pct')::numeric,0);
    IF qty IS NULL OR qty<=0 OR qty>999999999 OR qty<>round(qty,3) OR discount NOT BETWEEN 0 AND 100 OR discount<>round(discount,2) THEN RAISE EXCEPTION 'Invalid quantity or discount'; END IF;
    SELECT pv.id,pv.size,p.name,p.name_ar INTO STRICT v FROM public.product_variants pv JOIN public.products p ON p.id=pv.product_id
      WHERE pv.id=(item->>'variant_id')::uuid AND pv.is_active AND p.status<>'discontinued';
    SELECT vp.unit_price INTO price FROM public.variant_prices vp
      WHERE vp.variant_id=v.id AND vp.price_tier_id=tier_id AND vp.is_approved AND vp.currency='QAR' AND vp.effective_from<=day_qatar AND (vp.effective_to IS NULL OR vp.effective_to>=day_qatar)
      ORDER BY vp.effective_from DESC LIMIT 1;
    IF price IS NULL OR price<=0 OR price IS DISTINCT FROM (item->>'unit_price')::numeric THEN RAISE EXCEPTION 'Approved price missing or changed'; END IF;
    -- Keep existing invoice 2-decimal and order stored 3-decimal line precision.
    line_total:=round(qty*price*(1-discount/100),CASE WHEN p_kind='invoice' THEN 2 ELSE 3 END);
    total:=total+line_total;
    prepared:=prepared||jsonb_build_array(jsonb_build_object('variant_id',v.id,'quantity',qty,'unit_price',price,'discount_pct',discount,
      'description',concat_ws(' ',v.name,v.size),'description_ar',concat_ws(' ',coalesce(v.name_ar,v.name),v.size),'line_total',line_total));
  END LOOP;
  IF p_kind='order' THEN
    -- Existing number function accepts only invoice/quotation. Use a unique order identifier; no counter/schema mutation.
    doc_number:='SO-'||extract(year FROM day_qatar)::text||'-'||upper(replace(gen_random_uuid()::text,'-',''));
    INSERT INTO public.sales_orders(order_number,customer_id,customer_name,expected_delivery,notes,status,subtotal,total_amount,vat_amount,created_by)
      VALUES(doc_number,c.id,c.name,p_due_date,p_notes,'draft',total,total,0,public.erp_my_employee()) RETURNING id INTO doc_id;
    INSERT INTO public.sales_order_items(order_id,variant_id,description,description_ar,quantity_ordered,unit_price,discount_pct,line_total,sort_order)
      SELECT doc_id,(x.value->>'variant_id')::uuid,x.value->>'description',x.value->>'description_ar',(x.value->>'quantity')::numeric,(x.value->>'unit_price')::numeric,(x.value->>'discount_pct')::numeric,(x.value->>'line_total')::numeric,x.ordinality::integer FROM jsonb_array_elements(prepared) WITH ORDINALITY x(value,ordinality);
  ELSE
    INSERT INTO public.sales_invoices(invoice_number,customer_id,customer_name,issue_date,due_date,notes,status,subtotal,vat_amount,total_amount,amount_paid,created_by)
      VALUES(public.next_document_number('invoice'),c.id,c.name,issue_day,p_due_date,p_notes,'draft',total,0,total,0,public.erp_my_employee()) RETURNING id INTO doc_id;
    INSERT INTO public.sales_invoice_items(invoice_id,variant_id,description,description_ar,quantity,unit_price,discount_pct,line_total,sort_order)
      SELECT doc_id,(x.value->>'variant_id')::uuid,x.value->>'description',x.value->>'description_ar',(x.value->>'quantity')::numeric,(x.value->>'unit_price')::numeric,(x.value->>'discount_pct')::numeric,(x.value->>'line_total')::numeric,x.ordinality::integer FROM jsonb_array_elements(prepared) WITH ORDINALITY x(value,ordinality);
  END IF;
  RETURN doc_id;
END $$;
REVOKE ALL ON FUNCTION public.create_erp_sales_document_draft(text,uuid,date,date,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_erp_sales_document_draft(text,uuid,date,date,text,jsonb) TO authenticated;

-- Customer history is never silently detached. All selected rows succeed or none do.
CREATE OR REPLACE FUNCTION public.erp_delete_unlinked_customers(p_customer_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE expected integer; locked integer;
BEGIN
  IF auth.uid() IS NULL OR NOT erp_field_private.has_role(ARRAY['owner','admin']) OR NOT public.erp_has_permission('sales','delete') OR NOT public.erp_has_permission('sales','edit') THEN
    RAISE EXCEPTION 'Permission denied' USING ERRCODE='42501';
  END IF;
  IF p_customer_ids IS NULL OR cardinality(p_customer_ids) NOT BETWEEN 1 AND 1000 OR array_position(p_customer_ids,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Invalid customer selection'; END IF;
  SELECT count(DISTINCT x) INTO expected FROM unnest(p_customer_ids) x;
  PERFORM id FROM public.customers WHERE id=ANY(p_customer_ids) ORDER BY id FOR UPDATE;
  GET DIAGNOSTICS locked=ROW_COUNT;
  IF locked<>expected THEN RAISE EXCEPTION 'Customer selection changed'; END IF;
  IF EXISTS(SELECT 1 FROM public.customer_visits WHERE customer_id=ANY(p_customer_ids)) THEN RAISE EXCEPTION 'CUSTOMER_HAS_HISTORY'; END IF;
  -- Sales documents use NO ACTION foreign keys; they reject deletes automatically.
  DELETE FROM public.customers WHERE id=ANY(p_customer_ids);
  GET DIAGNOSTICS locked=ROW_COUNT;
  IF locked<>expected THEN RAISE EXCEPTION 'Customer deletion denied'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.erp_delete_unlinked_customers(uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_delete_unlinked_customers(uuid[]) TO authenticated;
