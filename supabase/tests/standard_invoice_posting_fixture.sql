-- Extend the disposable sales draft fixture after its original rollback.
ALTER TABLE public.price_tiers ADD COLUMN name text;
ALTER TABLE public.sales_invoices ADD COLUMN currency text DEFAULT 'QAR',ADD COLUMN exchange_rate numeric DEFAULT 1,ADD COLUMN is_test boolean DEFAULT false,ADD COLUMN discount_amount numeric DEFAULT 0,ADD COLUMN order_id uuid,ADD COLUMN dn_id uuid,ADD COLUMN confirmed_by uuid,ADD COLUMN confirmed_at timestamptz;
ALTER TABLE public.sales_order_items ADD COLUMN id uuid DEFAULT gen_random_uuid(),ADD COLUMN warehouse_id uuid,ADD COLUMN quantity_reserved numeric DEFAULT 0,ADD COLUMN quantity_delivered numeric DEFAULT 0;
CREATE TYPE public.inventory_txn_type AS ENUM ('sale','purchase');
CREATE TABLE public.company_settings(singleton_guard boolean,base_currency text,usd_to_qar_rate numeric,default_vat_rate numeric);
CREATE TABLE public.warehouses(id uuid PRIMARY KEY,is_active boolean);
CREATE TABLE public.inventory(variant_id uuid,warehouse_id uuid,quantity_on_hand numeric CHECK(quantity_on_hand>=0),quantity_reserved numeric,average_cost_usd numeric,PRIMARY KEY(variant_id,warehouse_id));
CREATE TABLE public.inventory_transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),variant_id uuid,warehouse_id uuid,quantity numeric,txn_type inventory_txn_type,unit_cost_usd numeric,reference_type text,reference_id uuid,note text);
CREATE TABLE public.delivery_notes(id uuid PRIMARY KEY,dn_number text,customer_id uuid,order_id uuid,warehouse_id uuid,status text,dispatched_by uuid,dispatched_at timestamptz,dispatch_date date);
CREATE TABLE public.delivery_note_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),dn_id uuid,order_item_id uuid,variant_id uuid,quantity_ordered numeric,quantity_dispatched numeric);
CREATE TABLE public.journal_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),entry_number text UNIQUE,entry_date date,description text,reference_type text,reference_id uuid,status text,posted_by uuid,total_debit numeric,total_credit numeric,posted_at timestamptz);
CREATE TABLE public.journal_entry_lines(entry_id uuid REFERENCES public.journal_entries,account_id uuid,debit_amount numeric,credit_amount numeric);
CREATE TABLE public.chart_of_accounts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),code text,account_type text,is_active boolean);
CREATE FUNCTION erp_field_private.actor_id() RETURNS uuid LANGUAGE sql AS $$SELECT auth.uid()$$;
CREATE FUNCTION erp_field_private.account(text,text) RETURNS uuid LANGUAGE sql AS $$SELECT id FROM public.chart_of_accounts WHERE code=$1 AND account_type=$2 AND is_active$$;
CREATE FUNCTION public.adjust_inventory(p_variant_id uuid,p_warehouse_id uuid,p_quantity numeric,p_txn_type inventory_txn_type,p_unit_cost_usd numeric,p_reference_type text,p_reference_id uuid,p_note text) RETURNS uuid LANGUAGE plpgsql AS $$DECLARE txn uuid;BEGIN INSERT INTO inventory_transactions(variant_id,warehouse_id,quantity,txn_type,unit_cost_usd,reference_type,reference_id,note) VALUES(p_variant_id,p_warehouse_id,p_quantity,p_txn_type,p_unit_cost_usd,p_reference_type,p_reference_id,p_note) RETURNING id INTO txn;UPDATE inventory SET quantity_on_hand=quantity_on_hand+p_quantity WHERE variant_id=p_variant_id AND warehouse_id=p_warehouse_id;RETURN txn;END$$;
CREATE FUNCTION public.release_stock_reservation(uuid,uuid,numeric) RETURNS void LANGUAGE sql AS $$UPDATE public.inventory SET quantity_reserved=quantity_reserved-$3 WHERE warehouse_id=$2 AND variant_id=(SELECT variant_id FROM public.sales_order_items WHERE id=$1);UPDATE public.sales_order_items SET quantity_reserved=quantity_reserved-$3 WHERE id=$1;$$;
CREATE FUNCTION public.create_erp_quotation_draft(uuid,date,text,jsonb) RETURNS uuid LANGUAGE sql AS $$SELECT gen_random_uuid()$$;
