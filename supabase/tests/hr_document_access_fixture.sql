ALTER TABLE public.permissions ADD UNIQUE(resource,action);
CREATE TABLE public.company_settings(id uuid DEFAULT gen_random_uuid(),company_name text,company_name_ar text,cr_number text,usd_to_qar_rate numeric,logo_url text,letterhead_url text,next_invoice_number integer,signature_url text);
INSERT INTO public.company_settings(company_name,company_name_ar,cr_number,usd_to_qar_rate,logo_url,letterhead_url,next_invoice_number,signature_url)
VALUES ('Fixture company','شركة اختبار','CR-TEST',3.7,'https://example.test/logo.png','https://example.test/header.png',123,'https://example.test/private-signature.png');
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.company_settings TO authenticated;
CREATE POLICY company_settings_select ON public.company_settings FOR SELECT TO authenticated USING (erp_has_permission('settings','view'));
CREATE TABLE public.customers(id uuid PRIMARY KEY,is_active boolean);
CREATE TABLE public.sales_invoices(id uuid PRIMARY KEY,customer_id uuid,status text,is_test boolean,issue_date date,amount_due numeric,due_date date,currency text,exchange_rate numeric);
CREATE TABLE public.sales_invoice_items(invoice_id uuid,variant_id uuid,description text,quantity numeric,line_total numeric);
CREATE TABLE public.products(id uuid PRIMARY KEY,name text);
CREATE TABLE public.product_variants(id uuid PRIMARY KEY,product_id uuid);
CREATE TABLE public.inventory(quantity_on_hand numeric,average_cost_usd numeric);
INSERT INTO public.customers VALUES ('00000000-0000-0000-0000-000000000001',true),('00000000-0000-0000-0000-000000000002',true);
INSERT INTO public.sales_invoices VALUES
('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','confirmed',false,current_date-2,30,current_date-1,'USD',3.7),
('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002','confirmed',true,current_date-2,500,current_date-1,'QAR',1);
INSERT INTO public.sales_invoice_items VALUES
('00000000-0000-0000-0000-000000000001',null,'Cleaner',2,10),
('00000000-0000-0000-0000-000000000002',null,'Test only',100,500);
INSERT INTO public.inventory VALUES (2,10);
INSERT INTO public.role_permissions SELECT r.id,p.id FROM public.roles r CROSS JOIN public.permissions p WHERE r.name='viewer' AND p.resource='employees' AND p.action='view';
