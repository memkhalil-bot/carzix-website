-- Company profile for commercial documents; no default legal identity is assumed.
CREATE TABLE public.company_settings (
 id boolean PRIMARY KEY DEFAULT true CHECK (id),
 legal_name_en text NOT NULL DEFAULT '',
 legal_name_ar text NOT NULL DEFAULT '',
 commercial_registration text NOT NULL DEFAULT '',
 address text NOT NULL DEFAULT '',
 email text NOT NULL DEFAULT '',
 phone text NOT NULL DEFAULT '',
 bank_name text NOT NULL DEFAULT '',
 iban text NOT NULL DEFAULT '',
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_read ON public.company_settings FOR SELECT TO authenticated USING (public.is_admin_or_finance());
CREATE POLICY company_admin_insert ON public.company_settings FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role='admin' AND active));
CREATE POLICY company_admin_update ON public.company_settings FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role='admin' AND active)) WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role='admin' AND active));
GRANT SELECT, INSERT, UPDATE ON public.company_settings TO authenticated;
REVOKE ALL ON public.company_settings FROM anon;
