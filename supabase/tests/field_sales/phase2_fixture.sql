-- Additional synthetic inventory fixture for transfer candidate. Never run on live data.
CREATE TYPE inventory_txn_type AS ENUM ('purchase','sale','adjustment','return','transfer','opening_balance');
CREATE TYPE permission_action AS ENUM ('view','edit');
CREATE TABLE warehouses(id uuid PRIMARY KEY, name text,is_active boolean DEFAULT true);
CREATE TABLE product_variants(id uuid PRIMARY KEY, sku text,is_active boolean DEFAULT true);
CREATE TABLE inventory(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),variant_id uuid REFERENCES product_variants(id),warehouse_id uuid REFERENCES warehouses(id),quantity_on_hand numeric(12,3) NOT NULL CHECK(quantity_on_hand>=0),quantity_reserved numeric(12,3) DEFAULT 0,average_cost_usd numeric(12,4) DEFAULT 0,updated_at timestamptz DEFAULT now(),UNIQUE(variant_id,warehouse_id));
CREATE TABLE inventory_transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),txn_number text UNIQUE,txn_type inventory_txn_type,variant_id uuid REFERENCES product_variants(id),warehouse_id uuid REFERENCES warehouses(id),quantity numeric(12,3),unit_cost_usd numeric(12,4),reference_type text,reference_id uuid,note text,performed_by uuid);
CREATE SEQUENCE inventory_txn_seq;
CREATE FUNCTION public.erp_has_permission(p_resource text,p_action permission_action) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$
BEGIN RETURN p_resource='inventory' AND p_action='edit' AND EXISTS(SELECT 1 FROM employees WHERE id=erp_field_private.actor_id()) AND erp_field_private.has_role(ARRAY['owner','admin']); END $$;
CREATE FUNCTION public.erp_my_employee() RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$ BEGIN RETURN (SELECT id FROM employees WHERE id=erp_field_private.actor_id()); END $$;
-- The observed deployed adjust_inventory algorithm (fixture-only).
CREATE FUNCTION public.adjust_inventory(p_variant_id uuid,p_warehouse_id uuid,p_quantity numeric,p_txn_type inventory_txn_type,p_unit_cost_usd numeric DEFAULT NULL,p_reference_type text DEFAULT NULL,p_reference_id uuid DEFAULT NULL,p_note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE v_txn_id uuid; v_num text;
BEGIN
 IF NOT erp_has_permission('inventory','edit') THEN RAISE EXCEPTION 'Permission denied: inventory.edit required'; END IF;
 v_num:='TXN-'||lpad(nextval('inventory_txn_seq')::text,6,'0');
 INSERT INTO inventory_transactions(txn_number,txn_type,variant_id,warehouse_id,quantity,unit_cost_usd,reference_type,reference_id,note,performed_by)
 VALUES(v_num,p_txn_type,p_variant_id,p_warehouse_id,p_quantity,p_unit_cost_usd,p_reference_type,p_reference_id,p_note,erp_my_employee()) RETURNING id INTO v_txn_id;
 SET LOCAL app.bypass_inventory_guard='true';
 UPDATE inventory SET average_cost_usd=CASE WHEN p_quantity>0 AND p_unit_cost_usd IS NOT NULL THEN (quantity_on_hand*average_cost_usd+p_quantity*p_unit_cost_usd)/nullif(quantity_on_hand+p_quantity,0) ELSE average_cost_usd END,
 quantity_on_hand=quantity_on_hand+p_quantity,updated_at=now() WHERE variant_id=p_variant_id AND warehouse_id=p_warehouse_id;
 IF NOT FOUND THEN INSERT INTO inventory(variant_id,warehouse_id,quantity_on_hand,average_cost_usd) VALUES(p_variant_id,p_warehouse_id,p_quantity,coalesce(p_unit_cost_usd,0)); END IF;
 RETURN v_txn_id;
END $$;
CREATE FUNCTION public.inventory_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF NEW.quantity_on_hand<>OLD.quantity_on_hand AND current_setting('app.bypass_inventory_guard',true) IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Inventory guard'; END IF; RETURN NEW; END $$;
CREATE TRIGGER inventory_guard BEFORE UPDATE ON inventory FOR EACH ROW EXECUTE FUNCTION inventory_guard();
INSERT INTO warehouses VALUES('40000000-0000-0000-0000-000000000001','Synthetic warehouse',true);
INSERT INTO product_variants VALUES('20000000-0000-0000-0000-000000000001','TEST-1',true),('20000000-0000-0000-0000-000000000002','TEST-2',true);
INSERT INTO inventory(variant_id,warehouse_id,quantity_on_hand,quantity_reserved,average_cost_usd)
VALUES ('20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',20,3,2),
('20000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001',1,0,4);
-- Fixture values are known by construction, unlike historical production values.
ALTER TABLE rep_stock_custody ADD COLUMN average_cost_usd numeric(12,4);
UPDATE rep_stock_custody SET average_cost_usd=2;
