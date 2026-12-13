-- Employee directory and explicit permission assignments.
-- Provisioning Auth accounts is deliberately separate from this directory.
CREATE TABLE public.carzix_employees (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 employee_number text NOT NULL UNIQUE CHECK(length(trim(employee_number))>0),
 full_name text NOT NULL CHECK(length(trim(full_name))>0),
 email text NOT NULL CHECK(length(trim(email))>0),
 phone text NOT NULL DEFAULT '',
 job_title text NOT NULL DEFAULT '',
 department text NOT NULL DEFAULT '',
 role text NOT NULL CHECK(role IN ('sales','finance','warehouse','custom')),
 permissions text[] NOT NULL DEFAULT '{}',
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','disabled')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid NOT NULL DEFAULT auth.uid()
);
CREATE UNIQUE INDEX carzix_employees_email_unique ON public.carzix_employees(lower(email));
ALTER TABLE public.carzix_employees ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.carzix_employees FROM anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.carzix_employees TO authenticated;
CREATE FUNCTION public.carzix_is_active_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role='admin' AND active);
$$;
REVOKE ALL ON FUNCTION public.carzix_is_active_admin() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.carzix_is_active_admin() TO authenticated;
CREATE POLICY carzix_employee_read ON public.carzix_employees FOR SELECT TO authenticated USING(public.carzix_is_active_admin());
CREATE POLICY carzix_employee_insert ON public.carzix_employees FOR INSERT TO authenticated WITH CHECK(public.carzix_is_active_admin() AND created_by=auth.uid());
CREATE POLICY carzix_employee_update ON public.carzix_employees FOR UPDATE TO authenticated USING(public.carzix_is_active_admin()) WITH CHECK(public.carzix_is_active_admin());
