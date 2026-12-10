-- ERP V4: restrict existing CARZIX administrative tables before provisioning staff.
-- Preserve public catalogue reads and anonymous request submission.
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['inventory','price_list','sales_invoices','sales_invoice_items','expenses','factory_payables','factory_payable_payments','quotations','quotation_items','activity_log','analytics_events','product_requests','contact_messages'] LOOP
  EXECUTE format('CREATE POLICY carzix_v4_staff_guard ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING (public.carzix_is_active_admin())',t);
  EXECUTE format('CREATE POLICY carzix_v4_update_guard ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (public.carzix_is_active_admin()) WITH CHECK (public.carzix_is_active_admin())',t);
  EXECUTE format('CREATE POLICY carzix_v4_delete_guard ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (public.carzix_is_active_admin())',t);
  IF t NOT IN ('analytics_events','product_requests','contact_messages') THEN
   EXECUTE format('CREATE POLICY carzix_v4_insert_guard ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.carzix_is_active_admin())',t);
  END IF;
 END LOOP;
END $$;
CREATE POLICY carzix_v4_products_insert ON public.products AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(public.carzix_is_active_admin());
CREATE POLICY carzix_v4_products_update ON public.products AS RESTRICTIVE FOR UPDATE TO authenticated USING(public.carzix_is_active_admin()) WITH CHECK(public.carzix_is_active_admin());
CREATE POLICY carzix_v4_products_delete ON public.products AS RESTRICTIVE FOR DELETE TO authenticated USING(public.carzix_is_active_admin());
-- Staff accounts remain disabled until permission-scoped endpoints replace broad legacy table reads.
