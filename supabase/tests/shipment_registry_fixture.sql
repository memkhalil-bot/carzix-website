CREATE TABLE public.purchase_orders(id uuid PRIMARY KEY,po_number text,status text,currency text,exchange_rate numeric,total_amount numeric);
CREATE TABLE public.goods_receipts(id uuid PRIMARY KEY,po_id uuid,status text);
CREATE TABLE public.journal_entries(id uuid PRIMARY KEY,status text);
CREATE TABLE public.supplier_invoices(id uuid PRIMARY KEY,po_id uuid,grn_id uuid,status text,currency text,exchange_rate numeric,total_amount numeric,amount_due numeric,journal_entry_id uuid);
CREATE TABLE public.supplier_advances(id uuid PRIMARY KEY,po_id uuid,remaining_qar numeric,journal_entry_id uuid);
INSERT INTO public.purchase_orders VALUES
('10000000-0000-0000-0000-000000000001','PO-1','approved','USD',3.7,100),
('10000000-0000-0000-0000-000000000002','PO-2','approved','QAR',1,100),
('10000000-0000-0000-0000-000000000003','PO-3','draft','QAR',1,100);
INSERT INTO public.goods_receipts VALUES ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','confirmed');
INSERT INTO public.journal_entries VALUES ('30000000-0000-0000-0000-000000000001','posted'),('30000000-0000-0000-0000-000000000002','draft');
INSERT INTO public.supplier_invoices VALUES
('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','partially_paid','USD',3.7,100,50,'30000000-0000-0000-0000-000000000001'),
('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002',null,'draft','QAR',1,500,500,'30000000-0000-0000-0000-000000000002');
INSERT INTO public.supplier_advances VALUES ('50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002',20,'30000000-0000-0000-0000-000000000001');
