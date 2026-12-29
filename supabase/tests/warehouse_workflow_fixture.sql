-- Disposable CI database only. Reproduce the relevant production table/RPC contracts.
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF; END $$;
CREATE SCHEMA auth;
CREATE SCHEMA storage;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT CASE WHEN current_setting('test.auth',true)='yes' THEN '10000000-0000-0000-0000-000000000001'::uuid END $$;
CREATE TYPE permission_action AS ENUM ('view','create','edit','delete','approve');
CREATE FUNCTION public.erp_has_permission(text,permission_action) RETURNS boolean LANGUAGE sql AS $$ SELECT auth.uid() IS NOT NULL AND current_setting('test.permission',true)='yes' $$;
CREATE TABLE warehouses(id uuid PRIMARY KEY,is_active boolean NOT NULL DEFAULT true);
CREATE TABLE purchase_orders(id uuid PRIMARY KEY);
CREATE TABLE cost_centers(id uuid PRIMARY KEY);
CREATE TABLE expenses(id uuid PRIMARY KEY,cost_center_id uuid REFERENCES cost_centers ON DELETE SET NULL, journal_entry_id uuid,receipt_object_path text);
CREATE TABLE storage.objects(bucket_id text,name text);
CREATE TABLE variant_prices(id uuid PRIMARY KEY,variant_id uuid,is_approved boolean);
CREATE TABLE product_price_history(id uuid PRIMARY KEY,variant_price_id uuid REFERENCES variant_prices ON DELETE CASCADE);
CREATE TABLE warehouse_transfers(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), transfer_number text UNIQUE,
 from_warehouse_id uuid NOT NULL REFERENCES warehouses, to_warehouse_id uuid NOT NULL REFERENCES warehouses,
 status text NOT NULL,notes text,created_by uuid NOT NULL,
 approved_by uuid,approved_at timestamptz,received_by uuid,received_at timestamptz,
 CHECK(from_warehouse_id<>to_warehouse_id)
);
CREATE TABLE warehouse_transfer_items(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),transfer_id uuid REFERENCES warehouse_transfers ON DELETE CASCADE,
 variant_id uuid NOT NULL, quantity_requested numeric CHECK(quantity_requested>0),quantity_received numeric,notes text,
 UNIQUE(transfer_id,variant_id)
);
ALTER TABLE warehouse_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE warehouse_transfer_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY wt_select ON warehouse_transfers FOR SELECT TO authenticated USING(true);
CREATE POLICY wt_update ON warehouse_transfers FOR UPDATE TO authenticated USING(created_by=auth.uid());
CREATE POLICY wti_select ON warehouse_transfer_items FOR SELECT TO authenticated USING(true);
CREATE POLICY wti_update ON warehouse_transfer_items FOR UPDATE TO authenticated USING(true);
GRANT USAGE ON SCHEMA public,auth TO authenticated;
GRANT SELECT,UPDATE,DELETE ON warehouse_transfers,warehouse_transfer_items TO authenticated;
CREATE TABLE inventory(variant_id uuid,warehouse_id uuid REFERENCES warehouses,quantity_on_hand numeric CHECK(quantity_on_hand>=0),quantity_reserved numeric DEFAULT 0,average_cost_usd numeric,PRIMARY KEY(variant_id,warehouse_id));
CREATE TABLE inventory_transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),variant_id uuid,warehouse_id uuid,quantity numeric,reference_id uuid);
CREATE TYPE inventory_txn_type AS ENUM ('transfer');
CREATE SEQUENCE fixture_doc_seq;
CREATE FUNCTION public.next_document_number(text) RETURNS text LANGUAGE sql AS $$ SELECT $1||'-'||nextval('fixture_doc_seq') $$;
-- Mirror the stock and weighted-average behavior of production for the transfer contract.
CREATE FUNCTION public.adjust_inventory(p_variant_id uuid,p_warehouse_id uuid,p_quantity numeric,p_txn_type inventory_txn_type,p_unit_cost_usd numeric DEFAULT NULL,p_reference_type text DEFAULT NULL,p_reference_id uuid DEFAULT NULL,p_note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE tid uuid;
BEGIN
 IF NOT erp_has_permission('inventory','edit') THEN RAISE EXCEPTION 'PERMISSION_DENIED'; END IF;
 INSERT INTO inventory_transactions(variant_id,warehouse_id,quantity,reference_id) VALUES(p_variant_id,p_warehouse_id,p_quantity,p_reference_id) RETURNING id INTO tid;
 UPDATE inventory SET average_cost_usd=CASE WHEN p_quantity>0 AND p_unit_cost_usd IS NOT NULL THEN (quantity_on_hand*average_cost_usd+p_quantity*p_unit_cost_usd)/NULLIF(quantity_on_hand+p_quantity,0) ELSE average_cost_usd END,quantity_on_hand=quantity_on_hand+p_quantity WHERE variant_id=p_variant_id AND warehouse_id=p_warehouse_id;
 IF NOT FOUND THEN INSERT INTO inventory VALUES(p_variant_id,p_warehouse_id,p_quantity,0,coalesce(p_unit_cost_usd,0)); END IF;
 RETURN tid;
END $$;
