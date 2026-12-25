-- REVIEW CANDIDATE ONLY: safe field catalog, visits and explicit release switch.
BEGIN;
CREATE TABLE IF NOT EXISTS erp_field_private.release_control(singleton boolean PRIMARY KEY CHECK(singleton),enabled boolean NOT NULL DEFAULT false);
INSERT INTO erp_field_private.release_control(singleton,enabled) VALUES(true,false) ON CONFLICT DO NOTHING;
ALTER TABLE erp_field_private.release_control ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON erp_field_private.release_control FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION erp_field_private.release_enabled()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT coalesce((SELECT enabled FROM erp_field_private.release_control WHERE singleton),false) $$;
CREATE OR REPLACE FUNCTION erp_field_private.require_release()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$ BEGIN IF NOT erp_field_private.release_enabled() THEN RAISE EXCEPTION 'Field operations disabled pending release approval' USING ERRCODE='42501'; END IF; END $$;
REVOKE ALL ON FUNCTION erp_field_private.release_enabled(),erp_field_private.require_release() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION erp_field_private.release_enabled(),erp_field_private.require_release() TO authenticated;
CREATE OR REPLACE FUNCTION public.erp_field_sales_capabilities()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT jsonb_build_object('sessions',erp_field_private.release_enabled() AND erp_field_private.has_role(ARRAY['sales_rep']),
 'transfers',erp_field_private.release_enabled() AND erp_field_private.has_role(ARRAY['owner','admin']),
 'invoices',erp_field_private.release_enabled() AND erp_field_private.has_role(ARRAY['sales_rep']),
 'closing',erp_field_private.release_enabled() AND erp_field_private.has_role(ARRAY['sales_rep','owner','admin']),
 'visits',erp_field_private.release_enabled() AND erp_field_private.has_role(ARRAY['sales_rep'])) $$;

CREATE OR REPLACE FUNCTION erp_field_private.field_invoice_catalog(p_customer_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE a uuid; tier uuid; d date:=(now() AT TIME ZONE 'Asia/Qatar')::date; c public.customers%ROWTYPE;
BEGIN
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT erp_field_private.has_role(ARRAY['sales_rep']) THEN RAISE EXCEPTION 'Active representative required' USING ERRCODE='42501'; END IF;
 IF p_customer_id IS NOT NULL THEN
 SELECT * INTO STRICT c FROM public.customers WHERE id=p_customer_id AND is_active;
 tier:=c.price_tier_id;
 IF tier IS NULL THEN SELECT id INTO STRICT tier FROM public.price_tiers WHERE is_active AND is_default; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.price_tiers WHERE id=tier AND is_active) THEN RAISE EXCEPTION 'Customer price tier unavailable' USING ERRCODE='22023'; END IF;
 END IF;
 RETURN jsonb_build_object(
 'employee_id',a,'issue_date',d,
 'session_id',(SELECT id FROM public.rep_work_sessions WHERE employee_id=a AND status='active'),
 'company',(SELECT jsonb_build_object('name',company_name,'name_ar',company_name_ar) FROM public.company_settings WHERE singleton_guard),
 'customers',CASE WHEN p_customer_id IS NULL THEN coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT id,name,name_ar,customer_number FROM public.customers WHERE is_active ORDER BY name,id LIMIT 1000) q),'[]'::jsonb) ELSE '[]'::jsonb END,
 'custody',coalesce((SELECT jsonb_agg(jsonb_build_object('variant_id',h.variant_id,'quantity_held',h.quantity_held,'sku',v.sku,'name',p.name,'name_ar',p.name_ar) ORDER BY v.sku)
 FROM public.rep_stock_custody h JOIN public.product_variants v ON v.id=h.variant_id LEFT JOIN public.products p ON p.id=v.product_id WHERE h.employee_id=a AND h.quantity_held>0 AND v.is_active),'[]'::jsonb),
 'prices',coalesce((SELECT jsonb_agg(jsonb_build_object('variant_id',h.variant_id,'unit_price',price.unit_price))
 FROM public.rep_stock_custody h JOIN public.product_variants v ON v.id=h.variant_id
 JOIN LATERAL (SELECT unit_price FROM public.variant_prices WHERE variant_id=h.variant_id AND price_tier_id=tier AND is_approved AND currency='QAR' AND effective_from<=d AND (effective_to IS NULL OR effective_to>=d) ORDER BY effective_from DESC LIMIT 1) price ON price.unit_price>0
 WHERE h.employee_id=a AND h.quantity_held>0 AND v.is_active),'[]'::jsonb));
END $$;

ALTER TABLE public.customer_visits ADD COLUMN IF NOT EXISTS field_request_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS field_visit_request_unique ON public.customer_visits(field_request_id) WHERE field_request_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS erp_field_private.visit_requests(
 request_id uuid PRIMARY KEY, employee_id uuid NOT NULL REFERENCES public.employees(id),payload jsonb NOT NULL,visit_id uuid NOT NULL UNIQUE REFERENCES public.customer_visits(id)
);
ALTER TABLE erp_field_private.visit_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON erp_field_private.visit_requests FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION erp_field_private.record_visit(p_request_id uuid,p_customer_id uuid,p_new_customer jsonb,p_purpose text,p_outcome text,p_notes text,p_next_date date,p_lat numeric,p_lng numeric,p_address text,p_competitor text,p_competitor_notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE a uuid; c uuid; v uuid; nm text; old erp_field_private.visit_requests%ROWTYPE; payload jsonb; d date:=(now() AT TIME ZONE 'Asia/Qatar')::date;
BEGIN
 PERFORM erp_field_private.require_release();
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT erp_field_private.has_role(ARRAY['sales_rep']) THEN RAISE EXCEPTION 'Active representative required' USING ERRCODE='42501'; END IF;
 IF p_request_id IS NULL OR (p_customer_id IS NULL)=(p_new_customer IS NULL)
 OR p_purpose IS NULL OR p_purpose NOT IN ('sales','collection','delivery','prospecting','service','other')
 OR (p_outcome IS NOT NULL AND p_outcome NOT IN ('order_placed','payment_collected','follow_up','not_interested','not_available','other'))
 THEN RAISE EXCEPTION 'Invalid visit request' USING ERRCODE='22023'; END IF;
 PERFORM erp_field_private.validate_gps(p_lat,p_lng);
 payload:=jsonb_build_object('customer',p_customer_id,'new_customer',p_new_customer,'purpose',p_purpose,'outcome',p_outcome,'notes',p_notes,'next_date',p_next_date,'lat',p_lat,'lng',p_lng,'address',p_address,'competitor',p_competitor,'competitor_notes',p_competitor_notes);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_request_id::text,3));
 SELECT * INTO old FROM erp_field_private.visit_requests WHERE request_id=p_request_id;
 IF FOUND THEN IF old.employee_id<>a OR old.payload<>payload THEN RAISE EXCEPTION 'Request reused with changed data' USING ERRCODE='22023'; END IF; RETURN old.visit_id; END IF;
 PERFORM 1 FROM public.rep_work_sessions WHERE employee_id=a AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Start work session first' USING ERRCODE='42501'; END IF;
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
END $$;
CREATE OR REPLACE FUNCTION erp_field_private.can_access_photo(p_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT erp_field_private.actor_id() IS NOT NULL AND p_path ~ '^visits/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|heic|gif)$' AND EXISTS(SELECT 1 FROM public.customer_visits v WHERE v.id::text=split_part(p_path,'/',2) AND (erp_field_private.has_role(ARRAY['owner','admin']) OR (erp_field_private.has_role(ARRAY['sales_rep']) AND v.employee_id=erp_field_private.actor_id()))) $$;
REVOKE ALL ON FUNCTION erp_field_private.can_access_photo(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION erp_field_private.can_access_photo(text) TO authenticated;
-- Supabase Storage must exist; fixture provides same schema for policy assertions.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES('erp-visit-photos','erp-visit-photos',false,5242880,ARRAY['image/jpeg','image/png','image/webp','image/heic','image/gif'])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
DROP POLICY IF EXISTS field_photo_read ON storage.objects;
DROP POLICY IF EXISTS field_photo_read_guard ON storage.objects;
DROP POLICY IF EXISTS field_photo_insert ON storage.objects;
DROP POLICY IF EXISTS field_photo_insert_guard ON storage.objects;
DROP POLICY IF EXISTS field_photo_update_guard ON storage.objects;
DROP POLICY IF EXISTS field_photo_delete_guard ON storage.objects;
CREATE POLICY field_photo_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='erp-visit-photos' AND erp_field_private.can_access_photo(name));
CREATE POLICY field_photo_read_guard ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated USING(bucket_id<>'erp-visit-photos' OR erp_field_private.can_access_photo(name));
CREATE POLICY field_photo_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='erp-visit-photos' AND erp_field_private.release_enabled() AND erp_field_private.can_access_photo(name));
CREATE POLICY field_photo_insert_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(bucket_id<>'erp-visit-photos' OR (erp_field_private.release_enabled() AND erp_field_private.can_access_photo(name)));
CREATE POLICY field_photo_update_guard ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING(bucket_id<>'erp-visit-photos') WITH CHECK(bucket_id<>'erp-visit-photos');
CREATE POLICY field_photo_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING(bucket_id<>'erp-visit-photos');
DROP POLICY IF EXISTS field_photo_anon_guard ON storage.objects;
CREATE POLICY field_photo_anon_guard ON storage.objects AS RESTRICTIVE FOR ALL TO anon USING(bucket_id<>'erp-visit-photos') WITH CHECK(bucket_id<>'erp-visit-photos');
CREATE OR REPLACE FUNCTION erp_field_private.attach_visit_photo(p_visit_id uuid,p_path text,p_caption text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v uuid;
BEGIN
 PERFORM erp_field_private.require_release();
 IF NOT erp_field_private.can_access_photo(p_path) OR split_part(p_path,'/',2)<>p_visit_id::text OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='erp-visit-photos' AND name=p_path) THEN RAISE EXCEPTION 'Photo is not owned by this visit or upload missing' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_path,4));
 SELECT id INTO v FROM public.visit_photos WHERE visit_id=p_visit_id AND storage_path=p_path;
 IF FOUND THEN RETURN v; END IF;
 INSERT INTO public.visit_photos(visit_id,storage_path,caption) VALUES(p_visit_id,p_path,p_caption) RETURNING id INTO v;
 RETURN v;
END $$;
REVOKE ALL ON FUNCTION erp_field_private.field_invoice_catalog(uuid),erp_field_private.record_visit(uuid,uuid,jsonb,text,text,text,date,numeric,numeric,text,text,text),erp_field_private.attach_visit_photo(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION erp_field_private.field_invoice_catalog(uuid),erp_field_private.record_visit(uuid,uuid,jsonb,text,text,text,date,numeric,numeric,text,text,text),erp_field_private.attach_visit_photo(uuid,text,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.erp_field_invoice_catalog(p_customer_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT erp_field_private.field_invoice_catalog(p_customer_id) $$;
CREATE OR REPLACE FUNCTION public.record_field_visit(p_request_id uuid,p_customer_id uuid,p_new_customer jsonb,p_purpose text,p_outcome text,p_notes text,p_next_date date,p_lat numeric,p_lng numeric,p_address text,p_competitor text,p_competitor_notes text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT erp_field_private.record_visit(p_request_id,p_customer_id,p_new_customer,p_purpose,p_outcome,p_notes,p_next_date,p_lat,p_lng,p_address,p_competitor,p_competitor_notes) $$;
CREATE OR REPLACE FUNCTION public.attach_field_visit_photo(p_visit_id uuid,p_path text,p_caption text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT erp_field_private.attach_visit_photo(p_visit_id,p_path,p_caption) $$;
REVOKE ALL ON FUNCTION public.erp_field_invoice_catalog(uuid),public.record_field_visit(uuid,uuid,jsonb,text,text,text,date,numeric,numeric,text,text,text),public.attach_field_visit_photo(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_field_invoice_catalog(uuid),public.record_field_visit(uuid,uuid,jsonb,text,text,text,date,numeric,numeric,text,text,text),public.attach_field_visit_photo(uuid,text,text) TO authenticated;
CREATE OR REPLACE FUNCTION erp_field_private.start_session(p_lat numeric,p_lng numeric)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_emp uuid; v_session uuid; v_new uuid := gen_random_uuid();
BEGIN
 PERFORM erp_field_private.require_release();
  v_emp := erp_field_private.actor_id();
  IF v_emp IS NULL OR NOT erp_field_private.has_role(ARRAY['sales_rep'])
  THEN RAISE EXCEPTION 'Active sales representative required' USING ERRCODE='42501'; END IF;
  PERFORM erp_field_private.validate_gps(p_lat,p_lng);
  INSERT INTO public.rep_work_sessions(id,session_number,employee_id,start_lat,start_lng,status)
  VALUES (v_new,'WS-' || v_new::text,v_emp,p_lat,p_lng,'active')
  ON CONFLICT(employee_id) WHERE status='active' DO NOTHING
  RETURNING id INTO v_session;
  IF v_session IS NULL THEN
    SELECT id INTO v_session FROM public.rep_work_sessions WHERE employee_id=v_emp AND status='active';
  END IF;
  IF v_session IS NULL THEN RAISE EXCEPTION 'Session changed concurrently; retry' USING ERRCODE='40001'; END IF;
  RETURN v_session;
END
$$;

CREATE OR REPLACE FUNCTION erp_field_private.end_session(p_session_id uuid,p_lat numeric,p_lng numeric,p_notes text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_emp uuid;
BEGIN
 PERFORM erp_field_private.require_release();
  v_emp := erp_field_private.actor_id();
  IF v_emp IS NULL OR NOT erp_field_private.has_role(ARRAY['sales_rep'])
  THEN RAISE EXCEPTION 'Active sales representative required' USING ERRCODE='42501'; END IF;
  PERFORM erp_field_private.validate_gps(p_lat,p_lng);
  UPDATE public.rep_work_sessions SET end_time=now(),end_lat=p_lat,end_lng=p_lng,
    notes=coalesce(p_notes,notes),status='closed',updated_at=now()
    WHERE id=p_session_id AND employee_id=v_emp AND status='active';
  IF NOT FOUND THEN
    IF NOT EXISTS (SELECT 1 FROM public.rep_work_sessions WHERE id=p_session_id AND employee_id=v_emp AND status='closed')
    THEN RAISE EXCEPTION 'Active session not found for caller' USING ERRCODE='42501'; END IF;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION erp_field_private.create_transfer(
 p_request_id uuid,p_employee_id uuid,p_warehouse_id uuid,p_direction text,p_items jsonb,p_notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE h uuid; existing public.rep_stock_transfers%ROWTYPE; v_count int; v_unique int;
 v_payload jsonb; v_existing_payload jsonb;
BEGIN
 PERFORM erp_field_private.require_release();
 IF erp_field_private.transfer_manager() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Inventory manager required' USING ERRCODE='42501'; END IF;
 IF p_request_id IS NULL OR p_employee_id IS NULL OR p_warehouse_id IS NULL OR p_direction IS NULL OR p_direction NOT IN ('to_rep','from_rep')
    OR p_items IS NULL OR jsonb_typeof(p_items) IS DISTINCT FROM 'array'
 THEN RAISE EXCEPTION 'Invalid transfer header' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid transfer item count' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.employees e JOIN public.employee_roles er ON er.employee_id=e.id JOIN public.roles r ON r.id=er.role_id
   WHERE e.id=p_employee_id AND e.status='active' AND r.name='sales_rep')
 THEN RAISE EXCEPTION 'Target is not an active representative' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id=p_warehouse_id AND is_active)
 THEN RAISE EXCEPTION 'Warehouse unavailable' USING ERRCODE='22023'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_items) x(variant_id uuid,quantity numeric)
   LEFT JOIN public.product_variants v ON v.id=x.variant_id
   WHERE x.variant_id IS NULL OR x.quantity IS NULL OR x.quantity<=0 OR x.quantity>999999999
   OR x.quantity<>round(x.quantity,3) OR x.quantity::text IN ('NaN','Infinity','-Infinity')
   OR v.id IS NULL OR NOT v.is_active)
 THEN RAISE EXCEPTION 'Invalid item quantity or inactive product' USING ERRCODE='22023'; END IF;
 SELECT count(*),count(DISTINCT variant_id),jsonb_agg(jsonb_build_object('variant_id',variant_id,'quantity',quantity) ORDER BY variant_id)
 INTO v_count,v_unique,v_payload FROM jsonb_to_recordset(p_items) x(variant_id uuid,quantity numeric);
 IF v_count<>v_unique THEN RAISE EXCEPTION 'Duplicate variant' USING ERRCODE='22023'; END IF;
 INSERT INTO public.rep_stock_transfers(request_id,transfer_number,employee_id,warehouse_id,direction,notes,created_by)
 VALUES(p_request_id,'RT-'||p_request_id::text,p_employee_id,p_warehouse_id,p_direction,p_notes,erp_field_private.actor_id())
 ON CONFLICT(request_id) DO NOTHING RETURNING id INTO h;
 IF h IS NOT NULL THEN
   INSERT INTO public.rep_stock_transfer_items(transfer_id,variant_id,quantity)
     SELECT h,variant_id,quantity FROM jsonb_to_recordset(p_items) x(variant_id uuid,quantity numeric);
   RETURN h;
 END IF;
 SELECT * INTO existing FROM public.rep_stock_transfers WHERE request_id=p_request_id;
 SELECT jsonb_agg(jsonb_build_object('variant_id',variant_id,'quantity',quantity) ORDER BY variant_id)
 INTO v_existing_payload FROM public.rep_stock_transfer_items WHERE transfer_id=existing.id;
 IF existing.created_by IS DISTINCT FROM erp_field_private.actor_id() OR existing.employee_id IS DISTINCT FROM p_employee_id
   OR existing.warehouse_id IS DISTINCT FROM p_warehouse_id OR existing.direction IS DISTINCT FROM p_direction
   OR existing.notes IS DISTINCT FROM p_notes OR v_existing_payload IS DISTINCT FROM v_payload
 THEN RAISE EXCEPTION 'Idempotency token reused with different request' USING ERRCODE='22023'; END IF;
 RETURN existing.id;
END $$;

CREATE OR REPLACE FUNCTION erp_field_private.confirm_transfer(p_transfer_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE h public.rep_stock_transfers%ROWTYPE; i public.rep_stock_transfer_items%ROWTYPE;
 wh public.inventory%ROWTYPE; custody public.rep_stock_custody%ROWTYPE; cost numeric; delta numeric;
BEGIN
 PERFORM erp_field_private.require_release();
 IF erp_field_private.transfer_manager() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Inventory manager required' USING ERRCODE='42501'; END IF;
 SELECT * INTO h FROM public.rep_stock_transfers WHERE id=p_transfer_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found' USING ERRCODE='22023'; END IF;
 IF h.status='confirmed' THEN RETURN; END IF;
 IF h.status<>'pending' THEN RAISE EXCEPTION 'Transfer is not pending' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.rep_stock_transfer_items WHERE transfer_id=h.id)
 THEN RAISE EXCEPTION 'Transfer has no lines' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.employees e JOIN public.employee_roles er ON er.employee_id=e.id JOIN public.roles r ON r.id=er.role_id
 WHERE e.id=h.employee_id AND e.status='active' AND r.name='sales_rep')
 OR NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id=h.warehouse_id AND is_active)
 THEN RAISE EXCEPTION 'Representative or warehouse unavailable' USING ERRCODE='22023'; END IF;

 -- Deterministic row lock order. The existing adjust_inventory RPC is the
 -- canonical warehouse ledger writer and costing implementation.
 FOR i IN SELECT * FROM public.rep_stock_transfer_items WHERE transfer_id=h.id ORDER BY variant_id LOOP
   SELECT * INTO wh FROM public.inventory WHERE variant_id=i.variant_id AND warehouse_id=h.warehouse_id FOR UPDATE;
   SELECT * INTO custody FROM public.rep_stock_custody WHERE employee_id=h.employee_id AND variant_id=i.variant_id FOR UPDATE;
   IF h.direction='to_rep' THEN
      IF wh.id IS NULL OR wh.quantity_on_hand-wh.quantity_reserved<i.quantity THEN RAISE EXCEPTION 'Insufficient unreserved warehouse stock' USING ERRCODE='22023'; END IF;
      cost:=wh.average_cost_usd; delta:=i.quantity;
      IF cost IS NULL OR cost<0 OR (coalesce(custody.quantity_held,0)>0 AND custody.average_cost_usd IS NULL)
      THEN RAISE EXCEPTION 'Cost reconciliation required' USING ERRCODE='22023'; END IF;
      -- The deployed legacy RPC resolves canonical objects through public.
      PERFORM set_config('search_path','pg_catalog, public',true);
      PERFORM public.adjust_inventory(i.variant_id,h.warehouse_id,-i.quantity,'transfer'::public.inventory_txn_type,cost,'rep_stock_transfer',h.id,'Warehouse to rep custody');
      PERFORM set_config('search_path','',true);
      INSERT INTO public.rep_stock_custody(employee_id,variant_id,quantity_held,average_cost_usd,updated_at)
      VALUES(h.employee_id,i.variant_id,i.quantity,cost,now())
      ON CONFLICT(employee_id,variant_id) DO UPDATE SET
        average_cost_usd=CASE WHEN public.rep_stock_custody.quantity_held=0 THEN EXCLUDED.average_cost_usd ELSE
           (public.rep_stock_custody.quantity_held*public.rep_stock_custody.average_cost_usd+EXCLUDED.quantity_held*EXCLUDED.average_cost_usd)
           / (public.rep_stock_custody.quantity_held+EXCLUDED.quantity_held) END,
        quantity_held=public.rep_stock_custody.quantity_held+EXCLUDED.quantity_held,updated_at=now();
   ELSE
      IF custody.id IS NULL OR custody.quantity_held<i.quantity THEN RAISE EXCEPTION 'Insufficient rep custody' USING ERRCODE='22023'; END IF;
      cost:=custody.average_cost_usd; delta:=-i.quantity;
      IF cost IS NULL OR cost<0 THEN RAISE EXCEPTION 'Cost reconciliation required' USING ERRCODE='22023'; END IF;
      PERFORM set_config('search_path','pg_catalog, public',true);
      PERFORM public.adjust_inventory(i.variant_id,h.warehouse_id,i.quantity,'transfer'::public.inventory_txn_type,cost,'rep_stock_transfer',h.id,'Rep custody to warehouse');
      PERFORM set_config('search_path','',true);
      UPDATE public.rep_stock_custody SET quantity_held=quantity_held-i.quantity,updated_at=now() WHERE id=custody.id;
   END IF;
   PERFORM set_config('app.bypass_inventory_guard','false',true);
   UPDATE public.rep_stock_transfer_items SET unit_cost_usd=cost WHERE id=i.id;
   INSERT INTO public.rep_custody_movements(employee_id,variant_id,transfer_id,quantity,unit_cost_usd)
   VALUES(h.employee_id,i.variant_id,h.id,delta,cost);
 END LOOP;
 UPDATE public.rep_stock_transfers SET status='confirmed',confirmed_by=erp_field_private.actor_id(),confirmed_at=now(),updated_at=now() WHERE id=h.id;
END $$;

CREATE OR REPLACE FUNCTION erp_field_private.cancel_transfer(p_transfer_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
 PERFORM erp_field_private.require_release();
 IF erp_field_private.transfer_manager() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Inventory manager required' USING ERRCODE='42501'; END IF;
 UPDATE public.rep_stock_transfers SET status='cancelled',updated_at=now() WHERE id=p_transfer_id AND status='pending';
 IF NOT FOUND AND NOT EXISTS(SELECT 1 FROM public.rep_stock_transfers WHERE id=p_transfer_id AND status='cancelled')
 THEN RAISE EXCEPTION 'Only pending transfers may be cancelled' USING ERRCODE='22023'; END IF;
END $$;

CREATE OR REPLACE FUNCTION erp_field_private.issue_field_invoice(p_request_id uuid,p_customer_id uuid,p_session_id uuid,p_items jsonb,p_method public.payment_method,p_reference text,p_notes text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE emp uuid; old public.rep_invoice_postings%ROWTYPE; cust public.customers%ROWTYPE; cfg public.company_settings%ROWTYPE;
 tier uuid; i record; held public.rep_stock_custody%ROWTYPE; price numeric; rate numeric; amount numeric; cost numeric; com numeric;
 total numeric:=0; total_cost numeric:=0; total_com numeric:=0; invoice uuid; je uuid; number text; payload jsonb; lines jsonb:='[]'; d date:=(now() AT TIME ZONE 'Asia/Qatar')::date; ar_id uuid; revenue_id uuid; cogs_id uuid; inv_id uuid;
BEGIN
 PERFORM erp_field_private.require_release();
 emp:=erp_field_private.actor_id();
 IF emp IS NULL OR NOT erp_field_private.has_role(ARRAY['sales_rep']) THEN RAISE EXCEPTION 'Active representative required' USING ERRCODE='42501'; END IF;
 IF p_request_id IS NULL OR p_customer_id IS NULL OR p_session_id IS NULL OR p_method IS NULL OR p_method NOT IN ('cash','pos','bank_transfer') OR p_items IS NULL OR jsonb_typeof(p_items)<>'array' THEN RAISE EXCEPTION 'Invalid invoice request' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 100 OR (p_method IN ('pos','bank_transfer') AND nullif(btrim(p_reference),'') IS NULL) THEN RAISE EXCEPTION 'Items or transaction reference missing' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_items) x(variant_id uuid,quantity numeric,expected_price numeric) WHERE variant_id IS NULL OR quantity IS NULL OR quantity<=0 OR quantity>999999999 OR quantity<>round(quantity,3) OR quantity::text IN ('NaN','Infinity','-Infinity') OR expected_price IS NULL OR expected_price<=0 OR expected_price::text IN ('NaN','Infinity','-Infinity')) THEN RAISE EXCEPTION 'Invalid invoice item' USING ERRCODE='22023'; END IF;
 IF (SELECT count(DISTINCT (x->>'variant_id')::uuid) FROM jsonb_array_elements(p_items) x)<>jsonb_array_length(p_items) THEN RAISE EXCEPTION 'Duplicate product' USING ERRCODE='22023'; END IF;
 payload:=jsonb_build_object('customer',p_customer_id,'session',p_session_id,'items',(SELECT jsonb_agg(x ORDER BY x->>'variant_id') FROM jsonb_array_elements(p_items) x),'method',p_method,'reference',p_reference,'notes',p_notes);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 SELECT * INTO old FROM public.rep_invoice_postings WHERE request_id=p_request_id;
 IF FOUND THEN
  IF old.employee_id<>emp OR old.request_payload<>payload THEN RAISE EXCEPTION 'Request token reused' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('invoice_id',old.invoice_id,'invoice_number',(SELECT invoice_number FROM public.sales_invoices WHERE id=old.invoice_id),'total',old.total_amount,'commission',old.commission_amount,'paid',old.payment_id IS NOT NULL);
 END IF;
 PERFORM 1 FROM public.rep_work_sessions WHERE id=p_session_id AND employee_id=emp AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active own work session required' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT cust FROM public.customers WHERE id=p_customer_id AND is_active;
 tier:=cust.price_tier_id;
 IF tier IS NULL THEN SELECT id INTO STRICT tier FROM public.price_tiers WHERE is_active AND is_default; END IF;
 PERFORM 1 FROM public.price_tiers WHERE id=tier AND is_active;
 IF NOT FOUND THEN RAISE EXCEPTION 'Customer tier unavailable' USING ERRCODE='22023'; END IF;
 SELECT * INTO STRICT cfg FROM public.company_settings WHERE singleton_guard FOR UPDATE;
 IF cfg.base_currency::text<>'QAR' OR cfg.usd_to_qar_rate<=0 OR cfg.default_vat_rate<>0 THEN RAISE EXCEPTION 'Field posting requires configured QAR rate and zero VAT' USING ERRCODE='22023'; END IF;
 ar_id:=erp_field_private.account('1200','asset'); revenue_id:=erp_field_private.account('4000','revenue'); cogs_id:=erp_field_private.account('5000','expense'); inv_id:=erp_field_private.account('1300','asset');
 FOR i IN SELECT x.*,v.sku,v.is_active FROM jsonb_to_recordset(p_items) x(variant_id uuid,quantity numeric,expected_price numeric) LEFT JOIN public.product_variants v ON v.id=x.variant_id ORDER BY x.variant_id LOOP
  IF i.is_active IS DISTINCT FROM true THEN RAISE EXCEPTION 'Product inactive' USING ERRCODE='22023'; END IF;
  SELECT unit_price INTO price FROM public.variant_prices WHERE variant_id=i.variant_id AND price_tier_id=tier AND is_approved AND currency='QAR' AND effective_from<=d AND (effective_to IS NULL OR effective_to>=d) ORDER BY effective_from DESC LIMIT 1;
  IF price IS NULL OR price<=0 OR price<>i.expected_price THEN RAISE EXCEPTION 'Approved price missing or changed; refresh invoice' USING ERRCODE='22023'; END IF;
  SELECT rate_pct INTO rate FROM public.rep_product_commission_rates WHERE employee_id=emp AND variant_id=i.variant_id;
  IF rate IS NULL THEN RAISE EXCEPTION 'Owner must configure product commission rate (zero allowed)' USING ERRCODE='22023'; END IF;
  SELECT * INTO held FROM public.rep_stock_custody WHERE employee_id=emp AND variant_id=i.variant_id FOR UPDATE;
  IF NOT FOUND OR held.quantity_held<i.quantity OR held.average_cost_usd IS NULL OR held.average_cost_usd<0 THEN RAISE EXCEPTION 'Insufficient stock or unknown cost' USING ERRCODE='22023'; END IF;
  amount:=round(price*i.quantity,2); cost:=round(held.average_cost_usd*i.quantity*cfg.usd_to_qar_rate,2); com:=round(amount*rate/100,2);
  IF amount<=0 THEN RAISE EXCEPTION 'Line total must be positive' USING ERRCODE='22023'; END IF;
  total:=total+amount; total_cost:=total_cost+cost; total_com:=total_com+com;
  lines:=lines||jsonb_build_array(jsonb_build_object('variant_id',i.variant_id,'quantity',i.quantity,'sku',i.sku,'price',price,'amount',amount,'cost',cost,'cost_usd',held.average_cost_usd,'rate',rate,'com',com));
 END LOOP;
 -- Dedicated unique field prefix, never consume legacy counters or duplicate numbers.
 number:='FIELD-'||p_request_id::text;
 INSERT INTO public.sales_invoices(invoice_number,customer_id,customer_name,status,currency,exchange_rate,subtotal,discount_amount,vat_amount,total_amount,issue_date,due_date,notes,created_by,confirmed_by,confirmed_at)
 VALUES(number,cust.id,cust.name,'confirmed','QAR',1,total,0,0,total,d,d,p_notes,emp,emp,now()) RETURNING id INTO invoice;
 FOR i IN SELECT * FROM jsonb_to_recordset(lines) x(variant_id uuid,quantity numeric,sku text,price numeric,amount numeric,cost numeric,cost_usd numeric,rate numeric,com numeric) LOOP
  INSERT INTO public.sales_invoice_items(invoice_id,variant_id,description,quantity,unit_price,discount_pct,line_total) VALUES(invoice,i.variant_id,i.sku,i.quantity,i.price,0,i.amount);
  UPDATE public.rep_stock_custody SET quantity_held=quantity_held-i.quantity,updated_at=now() WHERE employee_id=emp AND variant_id=i.variant_id;
  INSERT INTO erp_field_private.invoice_cost_lines VALUES(invoice,i.variant_id,i.quantity,i.cost_usd,cfg.usd_to_qar_rate,i.cost,i.rate,i.com);
 END LOOP;
 INSERT INTO public.journal_entries(entry_number,entry_date,description,reference_type,reference_id,status,posted_by)
 VALUES('JE-'||number,d,'Field invoice '||number,'sales_invoice',invoice,'draft',emp) RETURNING id INTO je;
 INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount) VALUES(je,ar_id,total,0),(je,revenue_id,0,total);
 IF total_cost>0 THEN INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount) VALUES(je,cogs_id,total_cost,0),(je,inv_id,0,total_cost); END IF;
 PERFORM set_config('search_path','pg_catalog, public',true);
 UPDATE public.journal_entries SET status='posted',total_debit=total+total_cost,total_credit=total+total_cost,posted_at=now() WHERE id=je;
 PERFORM set_config('search_path','',true);
 INSERT INTO public.rep_invoice_postings(request_id,invoice_id,employee_id,session_id,request_payload,total_amount,commission_amount,journal_entry_id,method,payment_reference)
 VALUES(p_request_id,invoice,emp,p_session_id,payload,total,total_com,je,p_method,p_reference);
 -- Commission is earned estimate, pending owner review; no payout or expense accrued.
 INSERT INTO public.commission_records(employee_id,period_month,commission_amount,source) VALUES(emp,date_trunc('month',d)::date,total_com,'field_invoice:'||invoice::text);
 RETURN jsonb_build_object('invoice_id',invoice,'invoice_number',number,'total',total,'commission',total_com,'paid',false);
END $$;

CREATE OR REPLACE FUNCTION erp_field_private.verify_field_collection(p_invoice_id uuid,p_reference text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE h public.rep_invoice_postings%ROWTYPE; emp uuid; payment uuid; je uuid; bank uuid; ar_id uuid; d date:=(now() AT TIME ZONE 'Asia/Qatar')::date;
BEGIN
 PERFORM erp_field_private.require_release();
 emp:=erp_field_private.actor_id();
 IF emp IS NULL OR NOT erp_field_private.has_role(ARRAY['owner','admin']) THEN RAISE EXCEPTION 'Finance owner/admin required' USING ERRCODE='42501'; END IF;
 SELECT * INTO h FROM public.rep_invoice_postings WHERE invoice_id=p_invoice_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Field invoice not found' USING ERRCODE='22023'; END IF;
 IF h.payment_id IS NOT NULL THEN RETURN h.payment_id; END IF;
 IF nullif(btrim(p_reference),'') IS NULL OR (h.method IN ('pos','bank_transfer') AND p_reference IS DISTINCT FROM h.payment_reference) THEN RAISE EXCEPTION 'Verified matching payment reference required' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.sales_invoices WHERE id=p_invoice_id AND status='confirmed' AND amount_paid=0 AND total_amount=h.total_amount FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invoice requires reconciliation' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.sales_payments WHERE invoice_id=p_invoice_id) THEN RAISE EXCEPTION 'Unexpected previous payment' USING ERRCODE='22023'; END IF;
 bank:=erp_field_private.account(CASE WHEN h.method='cash' THEN '1000' ELSE '1100' END,'asset'); ar_id:=erp_field_private.account('1200','asset');
 PERFORM set_config('app.field_posting','verified_collection',true);
 INSERT INTO public.sales_payments(idempotency_key,invoice_id,amount,currency,method,payment_date,reference,posted_by) VALUES('field:'||p_invoice_id::text,p_invoice_id,h.total_amount,'QAR',h.method,d,p_reference,emp) RETURNING id INTO payment;
 PERFORM set_config('app.bypass_financial_guard','true',true);
 UPDATE public.sales_invoices SET amount_paid=h.total_amount WHERE id=p_invoice_id;
 PERFORM set_config('app.bypass_financial_guard','false',true);
 PERFORM set_config('app.field_posting','',true);
 INSERT INTO public.journal_entries(entry_number,entry_date,description,reference_type,reference_id,status,posted_by)
 VALUES('JE-FIELD-PAY-'||p_invoice_id::text,d,'Verified field collection','sales_payment',payment,'draft',emp) RETURNING id INTO je;
 INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount) VALUES(je,bank,h.total_amount,0),(je,ar_id,0,h.total_amount);
 PERFORM set_config('search_path','pg_catalog, public',true);
 UPDATE public.journal_entries SET status='posted',total_debit=h.total_amount,total_credit=h.total_amount,posted_at=now() WHERE id=je;
 PERFORM set_config('search_path','',true);
 UPDATE public.rep_invoice_postings SET payment_id=payment,verified_by=emp,verified_at=now() WHERE invoice_id=p_invoice_id;
 RETURN payment;
END $$;

CREATE OR REPLACE FUNCTION erp_field_private.set_product_commission(p_employee_id uuid,p_variant_id uuid,p_rate numeric,p_expected_rate numeric DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE a uuid; old_rate numeric;
BEGIN
 PERFORM erp_field_private.require_release();
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT erp_field_private.has_role(ARRAY['owner']) THEN RAISE EXCEPTION 'Only owner can approve product commission' USING ERRCODE='42501'; END IF;
 IF p_rate IS NULL OR p_rate::text IN ('NaN','Infinity','-Infinity') OR p_rate<0 OR p_rate>100 OR p_rate<>round(p_rate,2) THEN
  RAISE EXCEPTION 'Rate must be between 0 and 100 with at most 2 decimals' USING ERRCODE='22023';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.employees e JOIN public.employee_roles r ON r.employee_id=e.id JOIN public.roles role_row ON role_row.id=r.role_id WHERE e.id=p_employee_id AND e.status='active' AND role_row.name='sales_rep')
 OR NOT EXISTS(SELECT 1 FROM public.product_variants WHERE id=p_variant_id AND is_active) THEN
  RAISE EXCEPTION 'Active representative and active product required' USING ERRCODE='22023';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_employee_id::text||':'||p_variant_id::text,1));
 SELECT rate_pct INTO old_rate FROM public.rep_product_commission_rates WHERE employee_id=p_employee_id AND variant_id=p_variant_id;
 IF old_rate IS DISTINCT FROM p_expected_rate THEN RAISE EXCEPTION 'Rate changed; refresh before saving' USING ERRCODE='22023'; END IF;
 IF old_rate IS NOT DISTINCT FROM p_rate THEN RETURN; END IF;
 INSERT INTO public.rep_product_commission_rates(employee_id,variant_id,rate_pct,approved_by)
 VALUES(p_employee_id,p_variant_id,p_rate,a)
 ON CONFLICT(employee_id,variant_id) DO UPDATE SET rate_pct=excluded.rate_pct,approved_by=excluded.approved_by,approved_at=now();
 INSERT INTO erp_field_private.commission_rate_audit(employee_id,variant_id,old_rate,new_rate,changed_by)
 VALUES(p_employee_id,p_variant_id,old_rate,p_rate,a);
END $$;

CREATE OR REPLACE FUNCTION erp_field_private.return_field_invoice(p_invoice_id uuid,p_reason text,p_refund_reference text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE h public.rep_invoice_postings%ROWTYPE; old erp_field_private.invoice_returns%ROWTYPE; i record; held public.rep_stock_custody%ROWTYPE;
 a uuid; ret uuid; je uuid; refund_je uuid; d date:=(now() AT TIME ZONE 'Asia/Qatar')::date;
 total_cost numeric; dr numeric; cr numeric; ref text:=nullif(btrim(p_refund_reference),''); why text:=nullif(btrim(p_reason),'');
BEGIN
 PERFORM erp_field_private.require_release();
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT erp_field_private.has_role(ARRAY['owner','admin']) THEN RAISE EXCEPTION 'Management authorization required' USING ERRCODE='42501'; END IF;
 IF why IS NULL OR length(why)>1000 THEN RAISE EXCEPTION 'Return reason required' USING ERRCODE='22023'; END IF;
 SELECT * INTO h FROM public.rep_invoice_postings WHERE invoice_id=p_invoice_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Field invoice missing' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM erp_field_private.invoice_returns WHERE invoice_id=p_invoice_id;
 IF FOUND THEN
  IF old.reason IS DISTINCT FROM why OR old.refund_reference IS DISTINCT FROM ref THEN RAISE EXCEPTION 'Existing return differs' USING ERRCODE='22023'; END IF;
  RETURN old.id;
 END IF;
 IF (h.payment_id IS NOT NULL AND ref IS NULL) OR (h.payment_id IS NULL AND ref IS NOT NULL) THEN RAISE EXCEPTION 'Paid invoice needs verified refund receipt; unpaid invoice must not have one' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.employees e WHERE e.id=h.employee_id AND e.status='active') THEN RAISE EXCEPTION 'Original representative not active; warehouse return requires separate workflow' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.sales_invoices WHERE id=p_invoice_id AND status='confirmed' AND amount_paid=CASE WHEN h.payment_id IS NULL THEN 0 ELSE h.total_amount END FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invoice requires reconciliation' USING ERRCODE='22023'; END IF;
 PERFORM erp_field_private.ensure_day_open(h.employee_id,d);
 SELECT sum(cost_qar) INTO total_cost FROM erp_field_private.invoice_cost_lines WHERE invoice_id=p_invoice_id;
 IF total_cost IS NULL THEN RAISE EXCEPTION 'Missing original cost records' USING ERRCODE='22023'; END IF;
 -- Physically inspected, sellable goods only; original cost restored to the originating rep.
 FOR i IN SELECT * FROM erp_field_private.invoice_cost_lines WHERE invoice_id=p_invoice_id ORDER BY variant_id LOOP
  SELECT * INTO held FROM public.rep_stock_custody WHERE employee_id=h.employee_id AND variant_id=i.variant_id FOR UPDATE;
  IF FOUND AND held.quantity_held>0 AND held.average_cost_usd IS NULL THEN RAISE EXCEPTION 'Custody cost unknown' USING ERRCODE='22023'; END IF;
  INSERT INTO public.rep_stock_custody(employee_id,variant_id,quantity_held,average_cost_usd,updated_at) VALUES(h.employee_id,i.variant_id,i.quantity,i.unit_cost_usd,now())
  ON CONFLICT(employee_id,variant_id) DO UPDATE SET average_cost_usd=CASE WHEN public.rep_stock_custody.quantity_held=0 THEN excluded.average_cost_usd ELSE (public.rep_stock_custody.quantity_held*public.rep_stock_custody.average_cost_usd+excluded.quantity_held*excluded.average_cost_usd)/(public.rep_stock_custody.quantity_held+excluded.quantity_held) END,quantity_held=public.rep_stock_custody.quantity_held+excluded.quantity_held,updated_at=now();
 END LOOP;
 ret:=gen_random_uuid();
 -- Reverse exact original posted journal, preserving its history and original exchange rate.
 INSERT INTO public.journal_entries(entry_number,entry_date,description,reference_type,reference_id,status,posted_by)
 VALUES('JE-RETURN-'||ret::text,d,'Full field invoice return','field_invoice_return',ret,'draft',a) RETURNING id INTO je;
 INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount)
 SELECT je,account_id,credit_amount,debit_amount FROM public.journal_entry_lines WHERE entry_id=h.journal_entry_id;
 SELECT sum(debit_amount),sum(credit_amount) INTO dr,cr FROM public.journal_entry_lines WHERE entry_id=je;
 IF dr IS NULL OR dr<>cr OR dr<>h.total_amount+total_cost THEN RAISE EXCEPTION 'Original sale journal mismatch' USING ERRCODE='22023'; END IF;
 PERFORM set_config('search_path','pg_catalog, public',true);
 UPDATE public.journal_entries SET status='posted',total_debit=dr,total_credit=cr,posted_at=now() WHERE id=je;
 PERFORM set_config('search_path','',true);
 IF h.payment_id IS NOT NULL THEN
  INSERT INTO public.journal_entries(entry_number,entry_date,description,reference_type,reference_id,status,posted_by)
  VALUES('JE-REFUND-'||ret::text,d,'Verified full field refund','field_invoice_refund',ret,'draft',a) RETURNING id INTO refund_je;
  INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount)
  SELECT refund_je,l.account_id,l.credit_amount,l.debit_amount FROM public.journal_entry_lines l JOIN public.journal_entries j ON j.id=l.entry_id WHERE j.reference_type='sales_payment' AND j.reference_id=h.payment_id AND j.status='posted';
  SELECT sum(debit_amount),sum(credit_amount) INTO dr,cr FROM public.journal_entry_lines WHERE entry_id=refund_je;
  IF dr IS NULL OR dr<>h.total_amount OR dr<>cr THEN RAISE EXCEPTION 'Original collection journal mismatch' USING ERRCODE='22023'; END IF;
  PERFORM set_config('search_path','pg_catalog, public',true);
  UPDATE public.journal_entries SET status='posted',total_debit=dr,total_credit=cr,posted_at=now() WHERE id=refund_je;
  PERFORM set_config('search_path','',true);
 END IF;
 PERFORM set_config('app.field_posting','verified_return',true);
 UPDATE public.sales_invoices SET status='cancelled' WHERE id=p_invoice_id;
 PERFORM set_config('app.field_posting','',true);
 INSERT INTO erp_field_private.invoice_returns(id,invoice_id,employee_id,returned_by,reason,amount,commission_reversed,refund_amount,refund_method,refund_reference,reversal_journal_id,refund_journal_id)
 VALUES(ret,p_invoice_id,h.employee_id,a,why,h.total_amount,h.commission_amount,CASE WHEN h.payment_id IS NULL THEN 0 ELSE h.total_amount END,CASE WHEN h.payment_id IS NULL THEN NULL ELSE h.method END,ref,je,refund_je);
 INSERT INTO public.commission_records(employee_id,period_month,commission_amount,source) VALUES(h.employee_id,date_trunc('month',d)::date,-h.commission_amount,'field_return:'||ret::text);
 RETURN ret;
END $$;

CREATE OR REPLACE FUNCTION erp_field_private.submit_day_close(p_day date,p_declared_cash numeric,p_notes text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE a uuid; vals jsonb; c public.daily_closings%ROWTYPE; k uuid;
BEGIN
 PERFORM erp_field_private.require_release();
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT erp_field_private.has_role(ARRAY['sales_rep']) THEN RAISE EXCEPTION 'Representative required' USING ERRCODE='42501'; END IF;
 IF p_day IS NULL OR p_day>(now() AT TIME ZONE 'Asia/Qatar')::date OR p_declared_cash IS NULL OR p_declared_cash::text IN ('NaN','Infinity','-Infinity') OR p_declared_cash<>round(p_declared_cash,2) THEN RAISE EXCEPTION 'Invalid close date or counted cash' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(a::text||':'||p_day::text,2));
 IF EXISTS(SELECT 1 FROM public.rep_work_sessions WHERE employee_id=a AND status='active') THEN RAISE EXCEPTION 'End active work session first' USING ERRCODE='22023'; END IF;
 SELECT * INTO c FROM public.daily_closings WHERE employee_id=a AND closing_date=p_day AND field_reconciled FOR UPDATE;
 IF FOUND AND c.status='approved' THEN RAISE EXCEPTION 'Close already approved' USING ERRCODE='22023'; END IF;
 vals:=erp_field_private.day_close_values(a,p_day);
 IF (vals->>'pending')::integer>0 THEN RAISE EXCEPTION 'Verify or return all invoices for this day first' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.rep_work_sessions WHERE employee_id=a AND (start_time AT TIME ZONE 'Asia/Qatar')::date=p_day)
 AND (vals->>'gross')::numeric=0 AND (vals->>'returns')::numeric=0 AND (vals->>'collections')::numeric=0 THEN RAISE EXCEPTION 'No activity for selected date' USING ERRCODE='22023'; END IF;
 IF c.id IS NULL THEN
  INSERT INTO public.daily_closings(employee_id,closing_date,status,total_sales,total_collections,notes,field_reconciled,gross_sales,returns_amount,refunds_amount,cash_collected,cash_refunded,declared_cash,submitted_by)
  VALUES(a,p_day,'submitted',(vals->>'gross')::numeric-(vals->>'returns')::numeric,(vals->>'collections')::numeric-(vals->>'refunds')::numeric,p_notes,true,(vals->>'gross')::numeric,(vals->>'returns')::numeric,(vals->>'refunds')::numeric,(vals->>'cash')::numeric,(vals->>'cash_refunds')::numeric,p_declared_cash,a) RETURNING id INTO k;
 ELSE
  k:=c.id;
  IF c.declared_cash IS NOT DISTINCT FROM p_declared_cash AND c.notes IS NOT DISTINCT FROM p_notes THEN RETURN k; END IF;
  UPDATE public.daily_closings SET declared_cash=p_declared_cash,notes=p_notes WHERE id=k;
 END IF;
 INSERT INTO erp_field_private.close_audit(closing_id,actor,action,declared_cash,notes) VALUES(k,a,'submitted',p_declared_cash,p_notes);
 RETURN k;
END $$;

CREATE OR REPLACE FUNCTION erp_field_private.approve_day_close(p_close_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE a uuid; c public.daily_closings%ROWTYPE;
BEGIN
 PERFORM erp_field_private.require_release();
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT erp_field_private.has_role(ARRAY['owner','admin']) THEN RAISE EXCEPTION 'Management required' USING ERRCODE='42501'; END IF;
 SELECT * INTO c FROM public.daily_closings WHERE id=p_close_id AND field_reconciled FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Close not found' USING ERRCODE='22023'; END IF;
 IF c.status='approved' THEN RETURN; END IF;
 IF c.status<>'submitted' OR c.declared_cash IS NULL OR c.declared_cash<>c.cash_collected-c.cash_refunded THEN RAISE EXCEPTION 'Cash discrepancy must be reconciled before approval' USING ERRCODE='22023'; END IF;
 UPDATE public.daily_closings SET status='approved',approved_by=a,approved_at=now() WHERE id=c.id;
 INSERT INTO erp_field_private.close_audit(closing_id,actor,action,declared_cash) VALUES(c.id,a,'approved',c.declared_cash);
END $$;


NOTIFY pgrst,'reload schema';
COMMIT;
