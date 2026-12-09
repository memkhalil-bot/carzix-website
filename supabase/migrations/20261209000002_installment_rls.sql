-- Migration: SELECT-only RLS on sales_invoice_installments
-- Purpose: Prevent direct client INSERT/UPDATE/DELETE; all mutations must go through
--          manage_invoice_installments RPC (SECURITY DEFINER, bypasses RLS).
-- DO NOT APPLY without approval.

-- Enable RLS (idempotent)
ALTER TABLE public.sales_invoice_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_invoice_installments FORCE ROW LEVEL SECURITY;

-- Drop any existing permissive policies first
DROP POLICY IF EXISTS "installments_all"       ON public.sales_invoice_installments;
DROP POLICY IF EXISTS "installments_insert"    ON public.sales_invoice_installments;
DROP POLICY IF EXISTS "installments_update"    ON public.sales_invoice_installments;
DROP POLICY IF EXISTS "installments_delete"    ON public.sales_invoice_installments;
DROP POLICY IF EXISTS "installments_select"    ON public.sales_invoice_installments;

-- Authenticated users (admin dashboard) may read installments
CREATE POLICY "installments_select"
  ON public.sales_invoice_installments
  FOR SELECT
  TO authenticated
  USING (true);

-- No INSERT / UPDATE / DELETE policies for authenticated role.
-- Direct writes from the client are blocked.
-- manage_invoice_installments is SECURITY DEFINER and runs as the DB owner,
-- so it bypasses RLS and can mutate the table freely.
