-- Extend the disposable SQL fixture; no live credentials or data.
ALTER TABLE public.product_variants ADD COLUMN sku text;
ALTER TABLE public.sales_invoices ALTER COLUMN amount_paid SET DEFAULT 0;
CREATE TYPE public.payment_method AS ENUM ('cash','pos','bank_transfer');
CREATE TABLE public.employees(id uuid PRIMARY KEY,full_name text,status text);
CREATE TABLE public.roles(id uuid PRIMARY KEY,name text);
CREATE TABLE public.employee_roles(employee_id uuid REFERENCES public.employees,role_id uuid REFERENCES public.roles);
CREATE TABLE public.rep_work_sessions(id uuid PRIMARY KEY,employee_id uuid,status text);
CREATE TABLE public.rep_stock_custody(employee_id uuid,variant_id uuid,quantity_held numeric,average_cost_usd numeric,updated_at timestamptz,PRIMARY KEY(employee_id,variant_id));
CREATE TABLE public.rep_product_commission_rates(employee_id uuid,variant_id uuid,rate_pct numeric,PRIMARY KEY(employee_id,variant_id));
CREATE TABLE public.rep_invoice_postings(request_id uuid PRIMARY KEY,invoice_id uuid UNIQUE REFERENCES public.sales_invoices,employee_id uuid,session_id uuid,request_payload jsonb,total_amount numeric,commission_amount numeric,journal_entry_id uuid,method payment_method,payment_reference text,payment_id uuid,verified_at timestamptz,created_at timestamptz DEFAULT now());
CREATE TABLE public.commission_records(employee_id uuid,period_month date,commission_amount numeric,source text);
CREATE TABLE erp_field_private.invoice_cost_lines(invoice_id uuid,variant_id uuid,quantity numeric,unit_cost_usd numeric,exchange_rate numeric,cost_qar numeric,commission_rate numeric,commission_qar numeric);
CREATE TABLE erp_field_private.invoice_returns(invoice_id uuid PRIMARY KEY);
CREATE FUNCTION erp_field_private.require_release() RETURNS void LANGUAGE plpgsql AS $$BEGIN RETURN; END$$;
CREATE OR REPLACE FUNCTION erp_field_private.has_role(p_roles text[]) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT EXISTS(SELECT 1 FROM public.employee_roles er JOIN public.roles r ON r.id=er.role_id WHERE er.employee_id=auth.uid() AND r.name=ANY($1))$$;
GRANT USAGE ON SCHEMA erp_field_private TO authenticated;
