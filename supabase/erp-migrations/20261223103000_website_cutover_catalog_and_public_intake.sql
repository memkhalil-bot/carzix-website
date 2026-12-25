-- Public marketing catalog, independent of sellable stock and pricing, in the ERP database.
CREATE TABLE IF NOT EXISTS public.website_catalog (
 id uuid PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
 name text NOT NULL, name_ar text, category text NOT NULL,
 description text, description_ar text, features jsonb, features_ar jsonb,
 sizes jsonb, suitable_for text, dilution_ratio text, image_url text,
 display_order integer NOT NULL DEFAULT 999, is_featured boolean NOT NULL DEFAULT false,
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
 price numeric GENERATED ALWAYS AS (NULL::numeric) STORED,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.website_catalog ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.website_catalog FROM anon,authenticated;
GRANT SELECT ON public.website_catalog TO anon,authenticated;
GRANT INSERT,UPDATE,DELETE ON public.website_catalog TO authenticated;
CREATE POLICY website_catalog_read ON public.website_catalog FOR SELECT TO anon,authenticated USING (status='active' OR public.erp_has_permission('products','view'));
CREATE POLICY website_catalog_insert ON public.website_catalog FOR INSERT TO authenticated WITH CHECK(public.erp_has_permission('products','create'));
CREATE POLICY website_catalog_update ON public.website_catalog FOR UPDATE TO authenticated USING(public.erp_has_permission('products','edit')) WITH CHECK(public.erp_has_permission('products','edit'));
CREATE POLICY website_catalog_delete ON public.website_catalog FOR DELETE TO authenticated USING(public.erp_has_permission('products','delete'));

CREATE TABLE IF NOT EXISTS public.website_partner_logos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, logo_url text, website_url text,
 display_order integer NOT NULL DEFAULT 999, active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.website_partner_logos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.website_partner_logos FROM anon,authenticated;
GRANT SELECT ON public.website_partner_logos TO anon,authenticated;
GRANT INSERT,UPDATE,DELETE ON public.website_partner_logos TO authenticated;
CREATE POLICY website_partner_read ON public.website_partner_logos FOR SELECT TO anon,authenticated USING(active OR public.erp_has_permission('website','view'));
CREATE POLICY website_partner_write ON public.website_partner_logos FOR ALL TO authenticated USING(public.erp_has_permission('website','edit')) WITH CHECK(public.erp_has_permission('website','edit'));

ALTER TABLE public.product_requests ADD COLUMN IF NOT EXISTS requested_product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
 ADD COLUMN IF NOT EXISTS legacy_details jsonb;
ALTER TABLE public.analytics_events ADD COLUMN IF NOT EXISTS legacy_event_id uuid UNIQUE;

-- Anonymous visitors can submit new records only, never manage staff fields or read customer data.
ALTER POLICY product_requests_public_insert ON public.product_requests TO anon,authenticated WITH CHECK(
 status='new' AND assigned_to IS NULL AND converted_to_quotation_id IS NULL AND client_id IS NULL AND NOT is_test
 AND legacy_details IS NULL AND request_number LIKE 'WEB-%' AND length(request_number)<=80
 AND length(btrim(client_name)) BETWEEN 2 AND 200 AND length(coalesce(client_email,''))<=254
 AND length(coalesce(client_phone,''))<=40 AND regexp_replace(coalesce(client_phone,''),'[^0-9]','','g') ~ '^[0-9]{8,15}$'
 AND length(coalesce(client_whatsapp,''))<=40 AND (client_whatsapp IS NULL OR regexp_replace(client_whatsapp,'[^0-9]','','g') ~ '^[0-9]{8,15}$')
 AND length(coalesce(client_company,''))<=200 AND length(coalesce(client_city,''))<=150 AND length(coalesce(client_business_type,''))<=100
 AND length(btrim(coalesce(products_summary,''))) BETWEEN 1 AND 300
 AND requested_quantity BETWEEN 1 AND 9999 AND length(coalesce(message,''))<=5000
 AND (requested_product_id IS NULL OR EXISTS(SELECT 1 FROM public.website_catalog c WHERE c.id=requested_product_id AND c.status='active'))
);
ALTER POLICY contact_messages_public_insert ON public.contact_messages TO anon,authenticated WITH CHECK(
 NOT is_read AND read_by IS NULL AND read_at IS NULL AND length(btrim(name)) BETWEEN 2 AND 200
 AND length(coalesce(email,''))<=254 AND length(coalesce(phone,''))<=40 AND length(coalesce(subject,''))<=200
 AND length(btrim(message)) BETWEEN 1 AND 5000
);
ALTER POLICY analytics_public_insert ON public.analytics_events TO anon,authenticated WITH CHECK(
 event_type IN ('product_view','quote_click','quote_submit','whatsapp_click','contact_click')
 AND legacy_event_id IS NULL AND visitor_id IS NULL AND length(coalesce(page,''))<=500
 AND length(coalesce(metadata::text,''))<=4000
);
-- No anonymous reads or management grants. RLS still controls authenticated operations.
REVOKE SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.product_requests,public.contact_messages,public.analytics_events FROM anon;
GRANT INSERT ON public.product_requests,public.contact_messages,public.analytics_events TO anon;
CREATE POLICY contact_messages_staff_update ON public.contact_messages FOR UPDATE TO authenticated USING(public.erp_has_permission('website','edit')) WITH CHECK(public.erp_has_permission('website','edit'));
NOTIFY pgrst,'reload schema';
