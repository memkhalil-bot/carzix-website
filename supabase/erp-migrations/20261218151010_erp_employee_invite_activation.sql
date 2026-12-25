CREATE OR REPLACE FUNCTION erp_field_private.activate_invited_employee()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
  UPDATE public.employees e SET status = 'active'
  WHERE e.auth_user_id = uid AND e.status = 'invited'
    AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = uid AND u.email_confirmed_at IS NOT NULL AND lower(u.email) = lower(e.email))
    AND EXISTS (SELECT 1 FROM public.employee_roles er WHERE er.employee_id = e.id);
  IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM public.employees e WHERE e.auth_user_id=uid AND e.status='active') THEN
    RAISE EXCEPTION 'No eligible invitation for this account' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION erp_field_private.activate_invited_employee() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION erp_field_private.activate_invited_employee() TO authenticated;
CREATE OR REPLACE FUNCTION public.activate_invited_employee() RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT erp_field_private.activate_invited_employee(); $$;
REVOKE ALL ON FUNCTION public.activate_invited_employee() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_invited_employee() TO authenticated;