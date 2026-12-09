-- Migration: SELECT-only RLS on sales_invoice_installments
-- Purpose:   Replace the existing permissive ALL policy with SELECT-only access
--            restricted by is_admin_or_finance().  All mutations must go through
--            manage_invoice_installments() (SECURITY DEFINER, bypasses RLS).
-- Status:    NOT APPLIED — awaiting approval.

-- Enable RLS (idempotent if already on)
ALTER TABLE public.sales_invoice_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_invoice_installments FORCE ROW LEVEL SECURITY;

-- Drop the existing permissive ALL policy (deployed before this PR)
DROP POLICY IF EXISTS "admin_finance_installments" ON public.sales_invoice_installments;

-- Drop any residual policies from earlier drafts of this migration
DROP POLICY IF EXISTS "installments_all"    ON public.sales_invoice_installments;
DROP POLICY IF EXISTS "installments_insert" ON public.sales_invoice_installments;
DROP POLICY IF EXISTS "installments_update" ON public.sales_invoice_installments;
DROP POLICY IF EXISTS "installments_delete" ON public.sales_invoice_installments;
DROP POLICY IF EXISTS "installments_select" ON public.sales_invoice_installments;

-- SELECT-only: authenticated admin/finance users may read installments
CREATE POLICY "installments_select"
  ON public.sales_invoice_installments
  FOR SELECT
  TO authenticated
  USING (public.is_admin_or_finance());

-- No INSERT / UPDATE / DELETE policies for the authenticated role.
-- Direct writes from the client are blocked.
-- manage_invoice_installments() is SECURITY DEFINER and runs as the
-- database owner, so it bypasses RLS and may mutate the table freely.
