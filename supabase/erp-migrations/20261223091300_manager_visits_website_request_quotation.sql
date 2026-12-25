-- Allow full-access managers to record their own visits; representatives still need an active session.
CREATE OR REPLACE FUNCTION erp_field_private.record_visit(p_request_id uuid, p_customer_id uuid, p_new_customer jsonb, p_purpose text, p_outcome text, p_notes text, p_next_date date, p_lat numeric, p_lng numeric, p_address text, p_competitor text, p_competitor_notes text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE a uuid; c uuid; v uuid; nm text; old erp_field_private.visit_requests%ROWTYPE; payload jsonb; d date:=(now() AT TIME ZONE 'Asia/Qatar')::date;
BEGIN
 PERFORM erp_field_private.require_release();
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT erp_field_private.has_role(ARRAY['sales_rep','owner','admin']) THEN RAISE EXCEPTION 'Active field sales employee or administrator required' USING ERRCODE='42501'; END IF;
 IF p_request_id IS NULL OR (p_customer_id IS NULL)=(p_new_customer IS NULL)
 OR p_purpose IS NULL OR p_purpose NOT IN ('sales','collection','delivery','prospecting','service','other')
 OR (p_outcome IS NOT NULL AND p_outcome NOT IN ('order_placed','payment_collected','follow_up','not_interested','not_available','other'))
 THEN RAISE EXCEPTION 'Invalid visit request' USING ERRCODE='22023'; END IF;
 PERFORM erp_field_private.validate_gps(p_lat,p_lng);
 payload:=jsonb_build_object('customer',p_customer_id,'new_customer',p_new_customer,'purpose',p_purpose,'outcome',p_outcome,'notes',p_notes,'next_date',p_next_date,'lat',p_lat,'lng',p_lng,'address',p_address,'competitor',p_competitor,'competitor_notes',p_competitor_notes);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_request_id::text,3));
 SELECT * INTO old FROM erp_field_private.visit_requests WHERE request_id=p_request_id;
 IF FOUND THEN IF old.employee_id<>a OR old.payload<>payload THEN RAISE EXCEPTION 'Request reused with changed data' USING ERRCODE='22023'; END IF; RETURN old.visit_id; END IF;
 IF NOT erp_field_private.has_role(ARRAY['owner','admin']) THEN
 PERFORM 1 FROM public.rep_work_sessions WHERE employee_id=a AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Start work session first' USING ERRCODE='42501'; END IF;
 END IF;
 IF p_new_customer IS NOT NULL THEN
  nm:=nullif(btrim(p_new_customer->>'name'),'');
  IF nm IS NULL OR length(nm)>200 OR nullif(btrim(p_new_customer->>'phone'),'') IS NULL THEN RAISE EXCEPTION 'New customer name and phone are required' USING ERRCODE='22023'; END IF;
  INSERT INTO public.customers(customer_number,name,name_ar,phone,city,address_line1,notes,is_active)
  VALUES('FIELD-CUS-'||p_request_id::text,nm,nullif(p_new_customer->>'name_ar',''),p_new_customer->>'phone',nullif(p_new_customer->>'city',''),nullif(p_new_customer->>'address',''),concat_ws(' | ',nullif(p_new_customer->>'contact_name',''),nullif(p_new_customer->>'whatsapp','')),true) RETURNING id INTO c;
 ELSE
  SELECT id,name INTO STRICT c,nm FROM public.customers WHERE id=p_customer_id AND is_active;
 END IF;
 INSERT INTO public.customer_visits(visit_number,employee_id,customer_id,customer_name,visit_date,visit_time,purpose,outcome,notes,lat,lng,address_snapshot,next_visit_date,field_request_id)
 VALUES('VIS-'||p_request_id::text,a,c,nm,d,now(),p_purpose,p_outcome,p_notes,p_lat,p_lng,p_address,p_next_date,p_request_id) RETURNING id INTO v;
 IF nullif(btrim(p_competitor),'') IS NOT NULL THEN
 INSERT INTO public.competitor_records(visit_id,employee_id,competitor_name,notes,observed_date) VALUES(v,a,p_competitor,p_competitor_notes,d);
 END IF;
 INSERT INTO erp_field_private.visit_requests VALUES(p_request_id,a,payload,v);
 RETURN v;
END $function$
;
CREATE OR REPLACE FUNCTION public.erp_field_sales_capabilities()
 RETURNS jsonb LANGUAGE sql STABLE SET search_path TO ''
AS $$ SELECT jsonb_build_object('sessions',erp_field_private.release_enabled() AND erp_field_private.has_role(ARRAY['sales_rep']),
 'transfers',erp_field_private.release_enabled() AND erp_field_private.has_role(ARRAY['owner','admin']),
 'invoices',erp_field_private.release_enabled() AND erp_field_private.has_role(ARRAY['sales_rep']),
 'closing',erp_field_private.release_enabled() AND erp_field_private.has_role(ARRAY['sales_rep','owner','admin']),
 'visits',erp_field_private.release_enabled() AND erp_field_private.has_role(ARRAY['sales_rep','owner','admin'])) $$;

ALTER TABLE public.product_requests ADD COLUMN IF NOT EXISTS requested_quantity integer CHECK (requested_quantity > 0 AND requested_quantity <= 9999),
 ADD COLUMN IF NOT EXISTS client_whatsapp text,
 ADD COLUMN IF NOT EXISTS client_city text,
 ADD COLUMN IF NOT EXISTS client_business_type text;

-- Existing quotation creation retains all price/discount checks. Link and change status in the same transaction.
CREATE OR REPLACE FUNCTION public.erp_create_quotation_from_request(p_request_id uuid,p_customer_id uuid,p_expiry_date date,p_notes text,p_items jsonb,p_quantity_policy boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $$
DECLARE req public.product_requests%ROWTYPE; qid uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.erp_has_permission('website','edit') OR NOT public.erp_has_permission('sales','create') OR NOT public.erp_has_permission('sales','edit') THEN
  RAISE EXCEPTION 'Permission denied' USING ERRCODE='42501';
 END IF;
 SELECT * INTO STRICT req FROM public.product_requests WHERE id=p_request_id FOR UPDATE;
 IF req.converted_to_quotation_id IS NOT NULL OR req.status NOT IN ('new','contacted') THEN
  RAISE EXCEPTION 'Request has already been quoted or closed' USING ERRCODE='22023';
 END IF;
 IF p_quantity_policy THEN qid:=public.create_erp_quantity_quotation_draft(p_customer_id,p_expiry_date,p_notes,p_items);
 ELSE qid:=public.create_erp_quotation_draft(p_customer_id,p_expiry_date,p_notes,p_items); END IF;
 UPDATE public.product_requests SET converted_to_quotation_id=qid,status='quoted' WHERE id=p_request_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Request could not be linked'; END IF;
 RETURN qid;
END $$;
REVOKE ALL ON FUNCTION public.erp_create_quotation_from_request(uuid,uuid,date,text,jsonb,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_create_quotation_from_request(uuid,uuid,date,text,jsonb,boolean) TO authenticated;
NOTIFY pgrst,'reload schema';
