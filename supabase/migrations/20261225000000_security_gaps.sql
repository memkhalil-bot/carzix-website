-- =============================================================================
-- Migration: Security gap closure — 2026-12-25
-- Fixes three issues found in RLS audit:
--   1. expense_categories — RLS enabled, zero policies (authenticated users blocked)
--   2. website_clients   — RLS enabled, zero policies (authenticated users blocked)
--   3. storage.objects   — overly-permissive ALL policy on products bucket
-- =============================================================================

-- ============================================================
-- 1. expense_categories
-- ============================================================

-- Any active ERP employee needs to read categories to log an expense.
CREATE POLICY expense_categories_select
  ON public.expense_categories
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.employees
      WHERE auth_user_id = auth.uid() AND status = 'active'
    )
  );

-- Finance managers can manage the category list.
CREATE POLICY expense_categories_insert
  ON public.expense_categories
  FOR INSERT
  TO authenticated
  WITH CHECK (erp_has_permission('finance', 'create'));

CREATE POLICY expense_categories_update
  ON public.expense_categories
  FOR UPDATE
  TO authenticated
  USING  (erp_has_permission('finance', 'edit'))
  WITH CHECK (erp_has_permission('finance', 'edit'));

CREATE POLICY expense_categories_delete
  ON public.expense_categories
  FOR DELETE
  TO authenticated
  USING (erp_has_permission('finance', 'delete'));


-- ============================================================
-- 2. website_clients (CRM leads from the website)
-- ============================================================

-- Any active ERP employee can view leads.
CREATE POLICY website_clients_select
  ON public.website_clients
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.employees
      WHERE auth_user_id = auth.uid() AND status = 'active'
    )
  );

-- Sales staff can manually add or import leads.
CREATE POLICY website_clients_insert
  ON public.website_clients
  FOR INSERT
  TO authenticated
  WITH CHECK (erp_has_permission('sales', 'create'));

-- Sales staff can enrich or update leads.
CREATE POLICY website_clients_update
  ON public.website_clients
  FOR UPDATE
  TO authenticated
  USING  (erp_has_permission('sales', 'edit'))
  WITH CHECK (erp_has_permission('sales', 'edit'));

-- Only sales managers can delete leads.
CREATE POLICY website_clients_delete
  ON public.website_clients
  FOR DELETE
  TO authenticated
  USING (erp_has_permission('sales', 'delete'));


-- ============================================================
-- 3. Storage — products bucket write hardening
--    MANUAL STEP — apply separately in Supabase SQL editor:
--
--    DROP POLICY IF EXISTS field_photo_anon_guard ON storage.objects;
--
--    CREATE POLICY storage_non_visit_select ON storage.objects
--      FOR SELECT TO authenticated USING (bucket_id <> 'erp-visit-photos');
--
--    CREATE POLICY products_storage_insert ON storage.objects
--      FOR INSERT TO authenticated
--      WITH CHECK (bucket_id = 'products' AND erp_has_permission('products', 'edit'));
--
--    CREATE POLICY products_storage_update ON storage.objects
--      FOR UPDATE TO authenticated
--      USING  (bucket_id = 'products' AND erp_has_permission('products', 'edit'))
--      WITH CHECK (bucket_id = 'products' AND erp_has_permission('products', 'edit'));
--
--    CREATE POLICY products_storage_delete ON storage.objects
--      FOR DELETE TO authenticated
--      USING (bucket_id = 'products' AND erp_has_permission('products', 'delete'));
-- ============================================================
