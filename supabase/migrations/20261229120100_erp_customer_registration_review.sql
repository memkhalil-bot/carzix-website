-- Preserve the existing visit, GPS, photo and retry workflow. New requests only.
CREATE TABLE erp_field_private.customer_registration_reviews(
 visit_id uuid PRIMARY KEY REFERENCES public.customer_visits(id),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 reviewed_at timestamptz, reviewed_by uuid, review_note text,
 customer_id uuid REFERENCES public.customers(id)
);
ALTER TABLE erp_field_private.customer_registration_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON erp_field_private.customer_registration_reviews FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION erp_field_private.record_visit(
  p_request_id uuid, p_customer_id uuid, p_new_customer jsonb,
  p_purpose text, p_outcome text, p_notes text, p_next_date date,
  p_lat numeric, p_lng numeric, p_address text, p_competitor text, p_competitor_notes text
)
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
    -- New prospects remain attached to the visit; no active customer until approval.
    IF length(p_new_customer->>'phone')>80 OR length(p_new_customer::text)>12000 THEN RAISE EXCEPTION 'Invalid prospect details' USING ERRCODE='22023'; END IF;
    c:=NULL;
  ELSE
    SELECT id,name INTO STRICT c,nm FROM public.customers WHERE id=p_customer_id AND is_active;
  END IF;
  INSERT INTO public.customer_visits(visit_number,employee_id,customer_id,customer_name,visit_date,visit_time,purpose,outcome,notes,lat,lng,address_snapshot,next_visit_date,field_request_id)
  VALUES('VIS-'||p_request_id::text,a,c,nm,d,now(),p_purpose,p_outcome,p_notes,p_lat,p_lng,p_address,p_next_date,p_request_id) RETURNING id INTO v;
  IF nullif(btrim(p_competitor),'') IS NOT NULL THEN
    INSERT INTO public.competitor_records(visit_id,employee_id,competitor_name,notes,observed_date) VALUES(v,a,p_competitor,p_competitor_notes,d);
  END IF;
  INSERT INTO erp_field_private.visit_requests VALUES(p_request_id,a,payload,v);
  IF p_new_customer IS NOT NULL THEN
    INSERT INTO erp_field_private.customer_registration_reviews(visit_id) VALUES(v);
  END IF;
  RETURN v;
END $function$;

CREATE OR REPLACE FUNCTION public.erp_customer_registration_queue()
RETURNS TABLE(visit_id uuid,visit_number text,visit_date date,employee_name text,details jsonb,status text,review_note text,customer_id uuid,lat numeric,lng numeric)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF auth.uid() IS NULL OR public.erp_my_employee() IS NULL OR public.erp_has_permission('customers','approve') IS NOT TRUE
 THEN RAISE EXCEPTION 'CUSTOMER_REVIEW_FORBIDDEN' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT r.visit_id,v.visit_number,v.visit_date,e.full_name,q.payload->'new_customer',r.status,r.review_note,r.customer_id,v.lat,v.lng
 FROM erp_field_private.customer_registration_reviews r
 JOIN public.customer_visits v ON v.id=r.visit_id
 JOIN erp_field_private.visit_requests q ON q.visit_id=r.visit_id
 LEFT JOIN public.employees e ON e.id=v.employee_id
 ORDER BY (r.status='pending') DESC,v.visit_time DESC;
END $$;
CREATE OR REPLACE FUNCTION public.erp_review_customer_registration(p_visit_id uuid,p_approve boolean,p_note text,p_existing_customer uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE r erp_field_private.customer_registration_reviews%ROWTYPE; v public.customer_visits%ROWTYPE; d jsonb; c uuid; actor uuid:=public.erp_my_employee();
BEGIN
 IF auth.uid() IS NULL OR actor IS NULL OR public.erp_has_permission('customers','approve') IS NOT TRUE
 THEN RAISE EXCEPTION 'CUSTOMER_REVIEW_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p_approve IS NULL OR nullif(btrim(p_note),'') IS NULL THEN RAISE EXCEPTION 'CUSTOMER_REVIEW_NOTE_REQUIRED'; END IF;
 SELECT * INTO STRICT r FROM erp_field_private.customer_registration_reviews WHERE visit_id=p_visit_id FOR UPDATE;
 IF r.status<>'pending' THEN
  IF (r.status='approved')=p_approve THEN RETURN r.customer_id; END IF;
  RAISE EXCEPTION 'CUSTOMER_REVIEW_ALREADY_DECIDED';
 END IF;
 SELECT * INTO STRICT v FROM public.customer_visits WHERE id=p_visit_id FOR UPDATE;
 IF v.customer_id IS NOT NULL THEN RAISE EXCEPTION 'CUSTOMER_REVIEW_ALREADY_LINKED'; END IF;
 SELECT payload->'new_customer' INTO STRICT d FROM erp_field_private.visit_requests WHERE visit_id=p_visit_id;
 IF p_approve THEN
  IF p_existing_customer IS NOT NULL THEN
   SELECT id INTO STRICT c FROM public.customers WHERE id=p_existing_customer AND is_active;
  ELSE
   PERFORM pg_advisory_xact_lock(hashtextextended(regexp_replace(d->>'phone','[^0-9]','','g'),73));
   IF EXISTS(SELECT 1 FROM public.customers WHERE regexp_replace(coalesce(phone,''),'[^0-9]','','g')=regexp_replace(d->>'phone','[^0-9]','','g'))
   THEN RAISE EXCEPTION 'CUSTOMER_REVIEW_DUPLICATE'; END IF;
   INSERT INTO public.customers(customer_number,name,name_ar,phone,city,address_line1,notes,is_active,assigned_rep_id)
   VALUES('CUS-'||upper(substr(replace(p_visit_id::text,'-',''),1,10)),btrim(d->>'name'),nullif(d->>'name_ar',''),btrim(d->>'phone'),
    nullif(d->>'city',''),nullif(d->>'address',''),concat_ws(' | ',nullif(d->>'contact_name',''),nullif(d->>'whatsapp','')),true,
    v.employee_id)
   RETURNING id INTO c;
   IF nullif(btrim(d->>'contact_name'),'') IS NOT NULL THEN
    INSERT INTO public.customer_contacts(customer_id,full_name,phone,is_primary) VALUES(c,btrim(d->>'contact_name'),coalesce(nullif(d->>'whatsapp',''),d->>'phone'),true);
   END IF;
  END IF;
  UPDATE public.customer_visits SET customer_id=c WHERE id=p_visit_id;
 END IF;
 UPDATE erp_field_private.customer_registration_reviews SET status=CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
 reviewed_at=now(),reviewed_by=actor,review_note=btrim(p_note),customer_id=c WHERE visit_id=p_visit_id;
 RETURN c;
END $$;
REVOKE ALL ON FUNCTION public.erp_customer_registration_queue(),public.erp_review_customer_registration(uuid,boolean,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_customer_registration_queue(),public.erp_review_customer_registration(uuid,boolean,text,uuid) TO authenticated;
