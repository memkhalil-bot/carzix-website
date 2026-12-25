CREATE OR REPLACE FUNCTION public.create_erp_quotation_draft(p_customer_id uuid,p_expiry_date date,p_notes text,p_items jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE c public.customers%ROWTYPE; tier_id uuid; item jsonb; v record; price numeric; qty numeric; discount numeric; gross_line numeric; line_total numeric; gross_total numeric:=0; total numeric:=0; qid uuid; prepared jsonb:='[]'::jsonb; day_qatar date:=(now() AT TIME ZONE 'Asia/Qatar')::date;
BEGIN
 IF auth.uid() IS NULL OR NOT public.erp_has_permission('sales','create') OR NOT public.erp_has_permission('sales','edit') THEN RAISE EXCEPTION 'Permission denied' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid quotation items'; END IF;
 IF p_expiry_date IS NOT NULL AND p_expiry_date<day_qatar THEN RAISE EXCEPTION 'Invalid expiry date'; END IF;
 SELECT * INTO STRICT c FROM public.customers WHERE id=p_customer_id AND is_active;
 tier_id:=c.price_tier_id;
 IF tier_id IS NULL THEN SELECT id INTO STRICT tier_id FROM public.price_tiers WHERE is_active AND is_default; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.price_tiers WHERE id=tier_id AND is_active) THEN RAISE EXCEPTION 'Invalid customer price tier'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
  qty:=(item->>'quantity')::numeric;
  discount:=coalesce((item->>'discount_pct')::numeric,0);
  IF qty IS NULL OR qty<=0 OR qty<>round(qty,3) OR discount NOT BETWEEN 0 AND 100 OR discount<>round(discount,2) THEN RAISE EXCEPTION 'Invalid quantity or discount'; END IF;
  SELECT pv.id,pv.size,p.name,p.name_ar INTO STRICT v FROM public.product_variants pv JOIN public.products p ON p.id=pv.product_id WHERE pv.id=(item->>'variant_id')::uuid AND pv.is_active AND p.status<>'discontinued';
  SELECT vp.unit_price INTO price FROM public.variant_prices vp WHERE vp.variant_id=v.id AND vp.price_tier_id=tier_id AND vp.is_approved AND vp.currency='QAR' AND vp.effective_from<=day_qatar AND (vp.effective_to IS NULL OR vp.effective_to>=day_qatar) ORDER BY vp.effective_from DESC LIMIT 1;
  IF price IS NULL OR price<=0 OR price IS DISTINCT FROM (item->>'unit_price')::numeric THEN RAISE EXCEPTION 'Approved price missing or changed'; END IF;
  gross_line:=round(qty*price,2);line_total:=round(qty*price*(1-discount/100),2);gross_total:=gross_total+gross_line;total:=total+line_total;
  prepared:=prepared||jsonb_build_array(jsonb_build_object('variant_id',v.id,'quantity',qty,'unit_price',price,'discount_pct',discount,'description',concat_ws(' ',v.name,v.size),'description_ar',concat_ws(' ',coalesce(v.name_ar,v.name),v.size),'line_total',line_total));
 END LOOP;
 INSERT INTO public.quotations(quotation_number,customer_id,customer_name,valid_until,notes,status,subtotal,discount_amount,total_amount,created_by) VALUES(public.next_document_number('quotation'),c.id,c.name,p_expiry_date,p_notes,'draft',gross_total,gross_total-total,total,public.erp_my_employee()) RETURNING id INTO qid;
 INSERT INTO public.quotation_items(quotation_id,variant_id,description,description_ar,quantity,unit_price,discount_pct,line_total,sort_order)
 SELECT qid,(x.value->>'variant_id')::uuid,x.value->>'description',x.value->>'description_ar',(x.value->>'quantity')::numeric,(x.value->>'unit_price')::numeric,(x.value->>'discount_pct')::numeric,(x.value->>'line_total')::numeric,x.ordinality::integer FROM jsonb_array_elements(prepared) WITH ORDINALITY x(value,ordinality);
 RETURN qid;
END $$;
REVOKE ALL ON FUNCTION public.create_erp_quotation_draft(uuid,date,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_erp_quotation_draft(uuid,date,text,jsonb) TO authenticated;