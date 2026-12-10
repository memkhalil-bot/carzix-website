-- ERP V4: bind staff profiles to verified Auth identities.
ALTER TABLE public.carzix_employees ADD COLUMN auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE OR REPLACE FUNCTION public.carzix_my_access()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN public.carzix_is_active_admin() THEN jsonb_build_object('admin',true,'permissions',jsonb_build_array())
 ELSE coalesce((SELECT jsonb_build_object('admin',false,'permissions',to_jsonb(e.permissions))
 FROM public.carzix_employees e WHERE e.auth_user_id=auth.uid() AND e.status='active'), 'null'::jsonb) END
$$;
REVOKE ALL ON FUNCTION public.carzix_my_access() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.carzix_my_access() TO authenticated;
ALTER TABLE public.carzix_employees DROP CONSTRAINT carzix_employees_status_check;
ALTER TABLE public.carzix_employees ADD CONSTRAINT carzix_employees_status_check CHECK(status IN ('pending','active','disabled'));
ALTER TABLE public.carzix_employees ADD CONSTRAINT carzix_active_identity_check CHECK(status <> 'active' OR auth_user_id IS NOT NULL);
CREATE FUNCTION public.carzix_has_permission(p_permission text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.carzix_is_active_admin() OR EXISTS(SELECT 1 FROM public.carzix_employees e WHERE e.auth_user_id=auth.uid() AND e.status='active' AND p_permission=ANY(e.permissions))
$$;
REVOKE ALL ON FUNCTION public.carzix_has_permission(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.carzix_has_permission(text) TO authenticated;
-- Initial employee endpoint exposes only quantity and product identity, never cost_price.
CREATE FUNCTION public.carzix_stock_overview()
RETURNS TABLE(id uuid,sku text,product_name text,product_name_ar text,unit text,quantity_in_stock numeric,minimum_stock numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.carzix_has_permission('inventory.view') THEN RAISE EXCEPTION 'Access denied'; END IF;
 RETURN QUERY SELECT i.id,i.sku,i.product_name,i.product_name_ar,i.unit,i.quantity_in_stock::numeric,i.minimum_stock::numeric FROM public.inventory i WHERE i.is_active;
END $$;
REVOKE ALL ON FUNCTION public.carzix_stock_overview() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.carzix_stock_overview() TO authenticated;
-- Account activation is not exposed to UI until all staff endpoints and invitation flow are tested.
