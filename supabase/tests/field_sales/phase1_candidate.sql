-- REVIEW CANDIDATE ONLY. Never auto-apply to a live database.
-- Target: the observed carzix-erp schema, not the older canonical 030 schema.
-- Phase 1: identity isolation, self-read, and work-session lifecycle.
-- Transfer, invoice, commission posting and closing remain locked pending phase 2.
BEGIN;

CREATE SCHEMA IF NOT EXISTS erp_field_private;
REVOKE ALL ON SCHEMA erp_field_private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA erp_field_private TO authenticated;

-- Resolve the caller from the authenticated JWT, never from client-provided employee IDs.
CREATE OR REPLACE FUNCTION erp_field_private.actor_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT e.id FROM public.employees e
  WHERE e.auth_user_id = (SELECT auth.uid()) AND e.status = 'active'
  LIMIT 1
$$;
CREATE OR REPLACE FUNCTION erp_field_private.has_role(p_roles text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.employee_roles er
    JOIN public.roles r ON r.id = er.role_id
    WHERE er.employee_id = (SELECT erp_field_private.actor_id())
      AND r.name = ANY(p_roles)
  )
$$;
REVOKE ALL ON FUNCTION erp_field_private.actor_id(), erp_field_private.has_role(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION erp_field_private.actor_id(), erp_field_private.has_role(text[]) TO authenticated;

-- Add the role without granting it or modifying existing user assignments.
INSERT INTO public.roles(name,name_ar,description,is_system)
VALUES ('sales_rep','مندوب مبيعات','Field representative: own field records only',true)
ON CONFLICT (name) DO NOTHING;

-- Existing employee/role policies are preserved. Identity bootstrap needs self-read.
DROP POLICY IF EXISTS field_identity_self ON public.employees;
CREATE POLICY field_identity_self ON public.employees FOR SELECT TO authenticated
USING (id = (SELECT erp_field_private.actor_id()));
DROP POLICY IF EXISTS field_role_self ON public.employee_roles;
CREATE POLICY field_role_self ON public.employee_roles FOR SELECT TO authenticated
USING (employee_id = (SELECT erp_field_private.actor_id()));
DROP POLICY IF EXISTS field_assigned_role_self ON public.roles;
CREATE POLICY field_assigned_role_self ON public.roles FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.employee_roles er
  WHERE er.employee_id = (SELECT erp_field_private.actor_id()) AND er.role_id = roles.id));

-- Compatibility additions without fabricating existing data.
ALTER TABLE public.rep_work_sessions
  ADD COLUMN IF NOT EXISTS end_lat numeric(9,6),
  ADD COLUMN IF NOT EXISTS end_lng numeric(9,6),
  ADD COLUMN IF NOT EXISTS notes text;
-- If legacy duplicate open sessions exist, abort; never silently close or delete records.
CREATE UNIQUE INDEX IF NOT EXISTS field_one_open_session
  ON public.rep_work_sessions(employee_id)
  WHERE status = 'active';

-- The deployed simplified migration previously granted every authenticated user
-- full access. Replace known permissive policies and enforce restrictive guards
-- even if some additional permissive policies exist.
DO $$
DECLARE
  t text;
  self_expr text;
  read_expr text;
  write_expr text;
  mgr constant text := '(select erp_field_private.has_role(ARRAY[''owner'',''admin'']))';
  rep constant text := '(select erp_field_private.has_role(ARRAY[''sales_rep'']))';
  actor constant text := '(select erp_field_private.actor_id())';
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'territories','rep_territories','customer_visits','visit_photos',
    'competitor_records','daily_closings','rep_work_sessions',
    'commission_records','rep_stock_custody','rep_sales_targets'
  ] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE EXCEPTION 'Unexpected schema: required table % missing',t;
    END IF;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon',t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated',t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I',t || '_auth',t);
    IF t = 'territories' THEN
      self_expr := 'true';
    ELSIF t = 'visit_photos' THEN
      self_expr := 'EXISTS (SELECT 1 FROM public.customer_visits v WHERE v.id = visit_photos.visit_id AND v.employee_id = ' || actor || ')';
    ELSE
      self_expr := 'employee_id = ' || actor;
    END IF;
    read_expr := mgr || ' OR (' || rep || ' AND (' || self_expr || '))';
    -- Master data may still be maintained by owners/admins. Financial tables
    -- and work sessions are deliberately read-only through the ordinary Data API.
    write_expr := CASE WHEN t IN ('territories','rep_territories','customer_visits','visit_photos','competitor_records','rep_sales_targets')
      THEN mgr ELSE 'false' END;
    EXECUTE format('DROP POLICY IF EXISTS field_read ON public.%I',t);
    EXECUTE format('DROP POLICY IF EXISTS field_read_guard ON public.%I',t);
    EXECUTE format('CREATE POLICY field_read ON public.%I FOR SELECT TO authenticated USING (%s)',t,read_expr);
    EXECUTE format('CREATE POLICY field_read_guard ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING (%s)',t,read_expr);
    EXECUTE format('DROP POLICY IF EXISTS field_insert ON public.%I',t);
    EXECUTE format('DROP POLICY IF EXISTS field_insert_guard ON public.%I',t);
    EXECUTE format('CREATE POLICY field_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (%s)',t,write_expr);
    EXECUTE format('CREATE POLICY field_insert_guard ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (%s)',t,write_expr);
    EXECUTE format('DROP POLICY IF EXISTS field_update ON public.%I',t);
    EXECUTE format('DROP POLICY IF EXISTS field_update_guard ON public.%I',t);
    EXECUTE format('CREATE POLICY field_update ON public.%I FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',t,write_expr,write_expr);
    EXECUTE format('CREATE POLICY field_update_guard ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',t,write_expr,write_expr);
    EXECUTE format('DROP POLICY IF EXISTS field_delete ON public.%I',t);
    EXECUTE format('DROP POLICY IF EXISTS field_delete_guard ON public.%I',t);
    -- No hard-delete of field records via client API. Use audited archive workflow later.
    EXECUTE format('CREATE POLICY field_delete ON public.%I FOR DELETE TO authenticated USING (false)',t);
    EXECUTE format('CREATE POLICY field_delete_guard ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (false)',t);
  END LOOP;
END
$$;

-- Preserve column-level cost confidentiality if phase 1 is rerun after phase 2.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='rep_stock_custody' AND column_name='average_cost_usd') THEN
  REVOKE SELECT ON public.rep_stock_custody FROM PUBLIC,anon,authenticated;
  GRANT SELECT(id,employee_id,variant_id,quantity_held,created_at,updated_at) ON public.rep_stock_custody TO authenticated;
 END IF;
END $$;

CREATE OR REPLACE FUNCTION erp_field_private.validate_gps(p_lat numeric,p_lng numeric)
RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path = ''
AS $$
BEGIN
  IF (p_lat IS NULL) <> (p_lng IS NULL)
     OR p_lat NOT BETWEEN -90 AND 90
     OR p_lng NOT BETWEEN -180 AND 180
  THEN RAISE EXCEPTION 'Invalid GPS coordinates' USING ERRCODE='22023'; END IF;
END
$$;
REVOKE ALL ON FUNCTION erp_field_private.validate_gps(numeric,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION erp_field_private.validate_gps(numeric,numeric) TO authenticated;

CREATE OR REPLACE FUNCTION erp_field_private.start_session(p_lat numeric,p_lng numeric)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_emp uuid; v_session uuid; v_new uuid := gen_random_uuid();
BEGIN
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
REVOKE ALL ON FUNCTION erp_field_private.start_session(numeric,numeric), erp_field_private.end_session(uuid,numeric,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION erp_field_private.start_session(numeric,numeric), erp_field_private.end_session(uuid,numeric,numeric,text) TO authenticated;

-- Public API wrappers execute with caller rights; only private helpers are privileged.
CREATE OR REPLACE FUNCTION public.start_work_session(p_lat numeric DEFAULT NULL,p_lng numeric DEFAULT NULL)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$ SELECT erp_field_private.start_session(p_lat,p_lng) $$;
CREATE OR REPLACE FUNCTION public.end_work_session(p_session_id uuid,p_lat numeric DEFAULT NULL,p_lng numeric DEFAULT NULL,p_notes text DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$ SELECT erp_field_private.end_session(p_session_id,p_lat,p_lng,p_notes) $$;
CREATE OR REPLACE FUNCTION public.erp_field_sales_capabilities()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$ SELECT jsonb_build_object('sessions',erp_field_private.has_role(ARRAY['sales_rep']),'transfers',false,'invoices',false,'closing',false) $$;
REVOKE ALL ON FUNCTION public.start_work_session(numeric,numeric),public.end_work_session(uuid,numeric,numeric,text),public.erp_field_sales_capabilities() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_work_session(numeric,numeric),public.end_work_session(uuid,numeric,numeric,text),public.erp_field_sales_capabilities() TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
