-- Register the payroll approval permission already enforced by approve_payroll_run.
INSERT INTO public.permissions(resource,action) VALUES ('employees','approve') ON CONFLICT DO NOTHING;
INSERT INTO public.role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE r.name IN ('owner','admin') AND p.resource='employees' AND p.action='approve'
ON CONFLICT DO NOTHING;
-- Read-only commercial users must not have implicit access to staff salaries.
DELETE FROM public.role_permissions rp USING public.roles r,public.permissions p
WHERE rp.role_id=r.id AND rp.permission_id=p.id AND r.name='viewer' AND p.resource='employees';

-- Do not widen company_settings RLS: return only the document branding and rate.
-- Compatible with both historical company name column conventions.
CREATE OR REPLACE FUNCTION public.erp_document_settings() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE s jsonb; result jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.erp_my_employee() IS NULL OR NOT (
   public.erp_has_permission('finance','view') OR public.erp_has_permission('sales','view')
   OR public.erp_has_permission('procurement','view') OR public.erp_has_permission('products','view')
   OR public.erp_has_permission('inventory','view') OR public.erp_has_permission('settings','view')
   OR public.erp_has_permission('reports','view') OR public.erp_has_permission('website','view')
   OR erp_field_private.has_role(ARRAY['sales_rep'])
 ) THEN RAISE EXCEPTION 'Document settings access denied' USING ERRCODE='42501'; END IF;
 SELECT to_jsonb(c) INTO STRICT s FROM public.company_settings c;
 result:=jsonb_build_object(
 'legal_name_en',coalesce(s->>'company_name',s->>'legal_name_en'),
 'legal_name_ar',coalesce(s->>'company_name_ar',s->>'legal_name_ar'),
 'commercial_registration',coalesce(s->>'cr_number',s->>'commercial_registration'),
 'company_name',coalesce(s->>'company_name',s->>'legal_name_en'),
 'company_name_ar',coalesce(s->>'company_name_ar',s->>'legal_name_ar'),
 'cr_number',coalesce(s->>'cr_number',s->>'commercial_registration'),
 'phone',s->'phone','email',s->'email','website',s->'website','vat_number',s->'vat_number',
 'logo_url',s->'logo_url','letterhead_url',s->'letterhead_url',
 'usd_to_qar_rate',s->'usd_to_qar_rate','default_vat_rate',s->'default_vat_rate',
 'default_payment_terms',s->'default_payment_terms');
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.erp_document_settings() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_document_settings() TO authenticated;
-- Validate new overrides without removing existing historical entries or bypassing guards.
CREATE FUNCTION public.erp_validate_permission_override() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.permissions p WHERE p.resource=NEW.resource AND p.action::text=NEW.action::text) THEN
   RAISE EXCEPTION 'Unknown permission' USING ERRCODE='22023';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.erp_validate_permission_override() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER erp_override_catalog_guard BEFORE INSERT OR UPDATE ON public.employee_permission_overrides
FOR EACH ROW EXECUTE FUNCTION public.erp_validate_permission_override();

-- Executive operating counts exclude test invoices and use a server aggregate.
-- Financial totals are taken separately from posted journal report RPCs.
CREATE FUNCTION public.erp_executive_operating_metrics() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE today date := (now() AT TIME ZONE 'Asia/Qatar')::date;
BEGIN
 IF public.erp_my_employee() IS NULL OR NOT erp_field_private.has_role(ARRAY['owner','admin'])
 OR NOT public.erp_has_permission('finance','view') OR NOT public.erp_has_permission('reports','view') THEN
 RAISE EXCEPTION 'Executive reporting access denied' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
 'total_customers',(SELECT count(*) FROM public.customers WHERE is_active),
 'active_customers_30d',(SELECT count(DISTINCT customer_id) FROM public.sales_invoices WHERE status='confirmed' AND NOT coalesce(is_test,false) AND issue_date BETWEEN today-29 AND today),
 'pending_invoices',(SELECT count(*) FROM public.sales_invoices WHERE status='confirmed' AND NOT coalesce(is_test,false) AND amount_due>0),
 'overdue_invoices',(SELECT count(*) FROM public.sales_invoices WHERE status='confirmed' AND NOT coalesce(is_test,false) AND amount_due>0 AND due_date<today),
 'inventory_value_usd',(SELECT coalesce(sum(quantity_on_hand*average_cost_usd),0) FROM public.inventory),
 'top_products',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.revenue_qar DESC),'[]'::jsonb) FROM
   (SELECT coalesce(p.name,ii.description) AS name,sum(ii.quantity) AS total_sold,
      sum(ii.line_total * CASE WHEN si.currency='QAR' THEN 1 ELSE si.exchange_rate END) AS revenue_qar
    FROM public.sales_invoice_items ii JOIN public.sales_invoices si ON si.id=ii.invoice_id
    LEFT JOIN public.product_variants pv ON pv.id=ii.variant_id LEFT JOIN public.products p ON p.id=pv.product_id
    WHERE si.status='confirmed' AND NOT coalesce(si.is_test,false) AND si.issue_date BETWEEN today-89 AND today
    GROUP BY coalesce(p.name,ii.description) ORDER BY revenue_qar DESC LIMIT 5) x)
 );
END $$;
REVOKE ALL ON FUNCTION public.erp_executive_operating_metrics() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_executive_operating_metrics() TO authenticated;
