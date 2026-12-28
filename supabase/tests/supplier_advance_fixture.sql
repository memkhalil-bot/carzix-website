ALTER TABLE public.chart_of_accounts ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.chart_of_accounts ADD CONSTRAINT fixture_chart_code_unique UNIQUE(code);
ALTER TABLE public.chart_of_accounts ADD COLUMN name_ar text, ADD COLUMN normal_balance text, ADD COLUMN description text;
INSERT INTO public.chart_of_accounts(id,code,name,account_type,is_control,is_active,normal_balance)
VALUES('20000000-0000-0000-0000-000000000005','2000','Accounts payable','liability',true,true,'credit');
CREATE TABLE public.employees(id uuid PRIMARY KEY);
INSERT INTO public.employees VALUES('10000000-0000-0000-0000-000000000001');
CREATE TABLE public.purchase_orders(id uuid PRIMARY KEY,po_number text,supplier_id uuid REFERENCES suppliers, status text,currency currency_code,exchange_rate numeric,total_amount numeric);
CREATE TABLE public.goods_receipts(id uuid PRIMARY KEY,po_id uuid REFERENCES purchase_orders);
CREATE TYPE public.supplier_inv_status AS ENUM('draft','received','approved','partially_paid','paid','overdue','cancelled');
CREATE TABLE public.supplier_invoices(id uuid PRIMARY KEY,si_number text,po_id uuid REFERENCES purchase_orders,grn_id uuid REFERENCES goods_receipts,
 supplier_id uuid REFERENCES suppliers,status supplier_inv_status,currency currency_code,exchange_rate numeric,total_amount numeric,amount_paid numeric,
 amount_due numeric GENERATED ALWAYS AS(total_amount-amount_paid) STORED, journal_entry_id uuid REFERENCES journal_entries,invoice_date date);
INSERT INTO public.suppliers VALUES('50000000-0000-0000-0000-000000000001');
INSERT INTO public.purchase_orders VALUES
('51000000-0000-0000-0000-000000000001','PO-FIXTURE-1','50000000-0000-0000-0000-000000000001','approved','USD',3.7,1000),
('51000000-0000-0000-0000-000000000002','PO-FIXTURE-2','50000000-0000-0000-0000-000000000001','approved','USD',3.7,500);
UPDATE public.company_settings SET usd_to_qar_rate=3.7;
