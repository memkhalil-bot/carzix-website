-- CARZIX role workspaces: reuse existing RBAC, do not expose role tables to staff.
CREATE SEQUENCE public.erp_employee_code_seq START 1;
SELECT setval('public.erp_employee_code_seq',coalesce((SELECT max(substring(employee_number from 5)::bigint) FROM public.employees WHERE employee_number ~ '^EMP-[0-9]{1,12}$'),0)+1,false);
CREATE FUNCTION public.assign_erp_employee_code() RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE n text;
BEGIN
 IF NEW.employee_number IS NULL OR NEW.employee_number ~* '^EMP-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
  n:=nextval('public.erp_employee_code_seq')::text;
  NEW.employee_number:='EMP-'||lpad(n,greatest(3,length(n)),'0');
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER erp_employee_short_code BEFORE INSERT OR UPDATE OF employee_number ON public.employees FOR EACH ROW EXECUTE FUNCTION public.assign_erp_employee_code();
GRANT USAGE ON SEQUENCE public.erp_employee_code_seq TO authenticated,service_role;
UPDATE public.employees e SET employee_number=e.employee_number WHERE e.employee_number ~* '^EMP-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 AND NOT EXISTS(SELECT 1 FROM public.employee_roles er JOIN public.roles r ON r.id=er.role_id WHERE er.employee_id=e.id AND r.name='owner');

-- Finance and supply defaults do not include staff/settings or unrelated financial reports.
DELETE FROM public.role_permissions rp USING public.roles r, public.permissions p
WHERE rp.role_id=r.id AND rp.permission_id=p.id AND ((r.name='finance' AND p.resource IN ('settings','employees')) OR (r.name='warehouse' AND p.resource='reports'));

-- A single invoker RPC delegates every permission to the existing authoritative check.
CREATE FUNCTION public.erp_current_permissions() RETURNS text[] LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO '' AS $$
 SELECT coalesce(array_agg(res||'.'||act::text),ARRAY[]::text[])
 FROM unnest(ARRAY['customers','employees','finance','inventory','procurement','products','reports','sales','settings','website']) res
 CROSS JOIN unnest(enum_range(NULL::public.permission_action)) act
 WHERE public.erp_has_permission(res,act);
$$;
REVOKE ALL ON FUNCTION public.erp_current_permissions() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_current_permissions() TO authenticated;

-- Direct role changes must use the same actor checks as the role editor.
CREATE FUNCTION public.guard_erp_role_assignment() RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE target uuid; assigned text; actor uuid;
BEGIN
 target:=CASE WHEN TG_OP='DELETE' THEN OLD.employee_id ELSE NEW.employee_id END;
 IF TG_OP='UPDATE' AND (OLD.employee_id<>NEW.employee_id OR OLD.role_id<>NEW.role_id) THEN RAISE EXCEPTION 'Replace role assignments using the role editor'; END IF;
 SELECT name INTO assigned FROM public.roles WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD.role_id ELSE NEW.role_id END;
 IF assigned='owner' OR EXISTS(SELECT 1 FROM public.employee_roles er JOIN public.roles r ON r.id=er.role_id WHERE er.employee_id=target AND r.name='owner') THEN RAISE EXCEPTION 'Primary owner role is protected' USING ERRCODE='42501'; END IF;
 IF current_user NOT IN ('postgres','service_role','supabase_admin') THEN
  actor:=erp_field_private.actor_id();
  IF actor IS NULL OR actor=target OR NOT erp_field_private.has_role(ARRAY['owner','admin']) THEN RAISE EXCEPTION 'Account administration required' USING ERRCODE='42501'; END IF;
  IF (assigned='admin' OR EXISTS(SELECT 1 FROM public.employee_roles er JOIN public.roles r ON r.id=er.role_id WHERE er.employee_id=target AND r.name='admin')) AND NOT erp_field_private.has_role(ARRAY['owner']) THEN RAISE EXCEPTION 'Only the owner can configure administrators' USING ERRCODE='42501'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;
END $$;
CREATE TRIGGER erp_role_assignment_guard BEFORE INSERT OR UPDATE OR DELETE ON public.employee_roles FOR EACH ROW EXECUTE FUNCTION public.guard_erp_role_assignment();

-- A single transaction replaces the selected non-owner roles. Existing RLS remains in force.
CREATE FUNCTION public.erp_set_employee_roles(p_employee_id uuid,p_roles text[]) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE actor uuid:=erp_field_private.actor_id(); requested text[];
BEGIN
 IF actor IS NULL OR actor=p_employee_id OR NOT erp_field_private.has_role(ARRAY['owner','admin']) THEN RAISE EXCEPTION 'Account administration required' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.employees e WHERE e.id=p_employee_id) THEN RAISE EXCEPTION 'Employee not found'; END IF;
 SELECT array_agg(DISTINCT x) INTO requested FROM unnest(p_roles) x;
 IF coalesce(cardinality(requested),0)=0 OR EXISTS(SELECT 1 FROM unnest(requested) x WHERE x IS NULL OR x NOT IN ('sales_rep','sales','warehouse','finance','viewer','admin')) THEN RAISE EXCEPTION 'Choose at least one valid role'; END IF;
 IF EXISTS(SELECT 1 FROM public.employee_roles er JOIN public.roles r ON r.id=er.role_id WHERE er.employee_id=p_employee_id AND r.name='owner') THEN RAISE EXCEPTION 'Owner protected' USING ERRCODE='42501'; END IF;
 IF ('admin'=ANY(requested) OR EXISTS(SELECT 1 FROM public.employee_roles er JOIN public.roles r ON r.id=er.role_id WHERE er.employee_id=p_employee_id AND r.name='admin')) AND NOT erp_field_private.has_role(ARRAY['owner']) THEN RAISE EXCEPTION 'Only owner can configure administrators' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.employees WHERE id=p_employee_id FOR UPDATE;
 IF (SELECT count(*) FROM public.roles WHERE name=ANY(requested))<>cardinality(requested) THEN RAISE EXCEPTION 'Role not configured';END IF;
 DELETE FROM public.employee_roles er USING public.roles r WHERE er.employee_id=p_employee_id AND er.role_id=r.id AND NOT(r.name=ANY(requested));
 INSERT INTO public.employee_roles(employee_id,role_id,granted_by) SELECT p_employee_id,id,actor FROM public.roles WHERE name=ANY(requested) AND NOT EXISTS(SELECT 1 FROM public.employee_roles er WHERE er.employee_id=p_employee_id AND er.role_id=roles.id);
END $$;
REVOKE ALL ON FUNCTION public.erp_set_employee_roles(uuid,text[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_set_employee_roles(uuid,text[]) TO authenticated;
-- Suspended/terminated accounts must not resolve to an employee in legacy functions.
CREATE OR REPLACE FUNCTION public.erp_my_employee() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO pg_catalog,public,pg_temp AS $$SELECT id FROM employees WHERE auth_user_id=auth.uid() AND status='active' LIMIT 1$$;
-- Never allow removal or suspension of the primary owner by employee management.
CREATE FUNCTION public.guard_erp_owner_employee() RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog,public,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.employee_roles er JOIN public.roles r ON r.id=er.role_id WHERE er.employee_id=OLD.id AND r.name='owner')
 THEN IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Primary owner protected' USING ERRCODE='42501';
 ELSIF NEW.status IS DISTINCT FROM OLD.status OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id THEN RAISE EXCEPTION 'Primary owner protected' USING ERRCODE='42501';END IF; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;
END $$;
CREATE TRIGGER erp_primary_owner_guard BEFORE UPDATE OR DELETE ON public.employees FOR EACH ROW EXECUTE FUNCTION public.guard_erp_owner_employee();
-- Remove unrestricted truncate from authenticated clients and prevent non-owner role definition edits.
REVOKE TRUNCATE ON public.employees,public.employee_roles,public.roles,public.role_permissions,public.permissions,public.employee_permission_overrides FROM authenticated,anon;
CREATE POLICY roles_definition_owner_only ON public.roles AS RESTRICTIVE FOR ALL TO authenticated USING (erp_field_private.has_role(ARRAY['owner']) OR erp_field_private.has_role(ARRAY['admin','sales_rep','sales','warehouse','finance','viewer'])) WITH CHECK (erp_field_private.has_role(ARRAY['owner']));
-- Role catalog reads remain unchanged; explicit write restrictions protect role definitions.
CREATE POLICY role_permission_insert_owner ON public.role_permissions AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (erp_field_private.has_role(ARRAY['owner']));
CREATE POLICY role_permission_update_owner ON public.role_permissions AS RESTRICTIVE FOR UPDATE TO authenticated USING (erp_field_private.has_role(ARRAY['owner'])) WITH CHECK (erp_field_private.has_role(ARRAY['owner']));
CREATE POLICY role_permission_delete_owner ON public.role_permissions AS RESTRICTIVE FOR DELETE TO authenticated USING (erp_field_private.has_role(ARRAY['owner']));
CREATE POLICY roles_delete_owner ON public.roles AS RESTRICTIVE FOR DELETE TO authenticated USING (erp_field_private.has_role(ARRAY['owner']));
CREATE POLICY permissions_insert_owner ON public.permissions AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (erp_field_private.has_role(ARRAY['owner']));
CREATE POLICY permissions_update_owner ON public.permissions AS RESTRICTIVE FOR UPDATE TO authenticated USING (erp_field_private.has_role(ARRAY['owner'])) WITH CHECK (erp_field_private.has_role(ARRAY['owner']));
CREATE POLICY permissions_delete_owner ON public.permissions AS RESTRICTIVE FOR DELETE TO authenticated USING (erp_field_private.has_role(ARRAY['owner']));

-- Permission overrides may not change the owner or grant administrative access to staff.
CREATE FUNCTION public.guard_erp_permission_override() RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE target uuid;
BEGIN
 target:=CASE WHEN TG_OP='DELETE' THEN OLD.employee_id ELSE NEW.employee_id END;
 IF TG_OP='UPDATE' AND OLD.employee_id<>NEW.employee_id THEN RAISE EXCEPTION 'Cannot reassign override' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.employee_roles er JOIN public.roles r ON r.id=er.role_id WHERE er.employee_id=target AND r.name='owner') THEN RAISE EXCEPTION 'Owner permissions protected' USING ERRCODE='42501';END IF;
 IF current_user NOT IN ('postgres','service_role','supabase_admin') THEN
  IF NOT erp_field_private.has_role(ARRAY['owner','admin']) OR target=erp_field_private.actor_id() THEN RAISE EXCEPTION 'Account administration required' USING ERRCODE='42501';END IF;
  IF EXISTS(SELECT 1 FROM public.employee_roles er JOIN public.roles r ON r.id=er.role_id WHERE er.employee_id=target AND r.name='admin') AND NOT erp_field_private.has_role(ARRAY['owner']) THEN RAISE EXCEPTION 'Only owner can configure administrators' USING ERRCODE='42501';END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER erp_override_guard BEFORE INSERT OR UPDATE OR DELETE ON public.employee_permission_overrides FOR EACH ROW EXECUTE FUNCTION public.guard_erp_permission_override();

-- Global dashboard exposes finance totals: require full-access management, not merely stock view.
CREATE OR REPLACE FUNCTION public.erp_dashboard_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER SET search_path TO pg_catalog,public,pg_temp
AS $function$
BEGIN
  IF NOT erp_field_private.has_role(ARRAY['owner','admin']) THEN
    RAISE EXCEPTION 'Permission denied: ERP access required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN (
    SELECT jsonb_build_object(
      'inventory_value_usd', (
        SELECT COALESCE(SUM(i.quantity_on_hand * i.average_cost_usd), 0)
        FROM inventory i
      ),
      'low_stock_count', (
        SELECT COUNT(*) FROM inventory
        WHERE quantity_on_hand <= minimum_stock AND minimum_stock > 0
      ),
      'total_skus', (SELECT COUNT(*) FROM product_variants WHERE is_active = true),
      'pending_requests', (
        SELECT COUNT(*) FROM product_requests
        WHERE status = 'new' AND is_test = false
      ),
      'draft_invoices', (
        SELECT COUNT(*) FROM sales_invoices
        WHERE status = 'draft' AND is_test = false
      ),
      'unpaid_invoices', (
        SELECT COALESCE(SUM(amount_due), 0) FROM sales_invoices
        WHERE status = 'confirmed' AND amount_due > 0 AND is_test = false
      ),
      'expenses_ytd', (
        SELECT COALESCE(SUM(amount_qar), 0) FROM expenses
        WHERE extract(year FROM expense_date) = extract(year FROM CURRENT_DATE)
          AND status = 'approved'
      )
    )
  );
END;
$function$
;
REVOKE ALL ON FUNCTION public.erp_dashboard_overview() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_dashboard_overview() TO authenticated;
