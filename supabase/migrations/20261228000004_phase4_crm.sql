-- Phase 4: CRM – Customer Activity Log
-- Creates customer_activities table for tracking customer interactions.
-- customer_contacts already exists from the base schema.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Customer Activity Log
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.customer_activities (
  id              UUID        DEFAULT uuid_generate_v4() PRIMARY KEY,
  customer_id     UUID        NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  activity_type   TEXT        NOT NULL CHECK (activity_type IN ('call','email','meeting','note','task','whatsapp')),
  subject         TEXT        NOT NULL,
  body            TEXT,
  activity_date   TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at    TIMESTAMPTZ,
  created_by      UUID        REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.customer_activities ENABLE ROW LEVEL SECURITY;

CREATE POLICY customer_activities_select
  ON public.customer_activities FOR SELECT
  USING (erp_has_permission('sales'::text, 'view'::permission_action));

CREATE POLICY customer_activities_staff
  ON public.customer_activities FOR ALL
  USING (erp_has_permission('sales'::text, 'edit'::permission_action));

CREATE TRIGGER set_updated_at_customer_activities
  BEFORE UPDATE ON public.customer_activities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_cust_activities_customer
  ON public.customer_activities(customer_id);
CREATE INDEX IF NOT EXISTS idx_cust_activities_date
  ON public.customer_activities(activity_date DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Ensure customer_contacts has org-scoped index (if not already present)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_customer_contacts_customer
  ON public.customer_contacts(customer_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Revoke public execute on helper RPCs (belt-and-suspenders)
-- ─────────────────────────────────────────────────────────────────────────────
-- (Already done in earlier migrations; this is a no-op if already revoked)
REVOKE EXECUTE ON FUNCTION public.next_document_number(TEXT) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.next_document_number(TEXT) TO authenticated;
