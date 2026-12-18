-- REVIEW CANDIDATE ONLY. Apply only after phase1, isolated test, and approval.
BEGIN;
-- Legacy live helpers use unqualified table references; pin a trusted search path.
ALTER FUNCTION public.erp_has_permission(text,public.permission_action) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.erp_my_employee() SET search_path = pg_catalog, public, pg_temp;
ALTER TABLE public.rep_stock_custody ADD COLUMN IF NOT EXISTS average_cost_usd numeric(12,4);
-- Do not guess historical custody cost.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.rep_stock_custody WHERE quantity_held<>0 AND average_cost_usd IS NULL)
  THEN RAISE EXCEPTION 'Existing custody needs cost reconciliation before enabling transfers'; END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.rep_stock_transfers(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL UNIQUE,
 transfer_number text NOT NULL UNIQUE,
 employee_id uuid NOT NULL REFERENCES public.employees(id),
 warehouse_id uuid NOT NULL REFERENCES public.warehouses(id),
 direction text NOT NULL CHECK(direction IN ('to_rep','from_rep')),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','cancelled')),
 notes text,
 created_by uuid NOT NULL REFERENCES public.employees(id),
 confirmed_by uuid REFERENCES public.employees(id),
 confirmed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.rep_stock_transfer_items(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 transfer_id uuid NOT NULL REFERENCES public.rep_stock_transfers(id),
 variant_id uuid NOT NULL REFERENCES public.product_variants(id),
 quantity numeric(12,3) NOT NULL CHECK(quantity>0),
 unit_cost_usd numeric(12,4) CHECK(unit_cost_usd>=0),
 UNIQUE(transfer_id,variant_id)
);
CREATE TABLE IF NOT EXISTS public.rep_custody_movements(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 employee_id uuid NOT NULL REFERENCES public.employees(id),
 variant_id uuid NOT NULL REFERENCES public.product_variants(id),
 transfer_id uuid NOT NULL REFERENCES public.rep_stock_transfers(id),
 quantity numeric(12,3) NOT NULL CHECK(quantity<>0),
 unit_cost_usd numeric(12,4) NOT NULL CHECK(unit_cost_usd>=0),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(transfer_id,variant_id)
);
CREATE INDEX IF NOT EXISTS field_transfer_employee ON public.rep_stock_transfers(employee_id,created_at DESC);
CREATE INDEX IF NOT EXISTS field_custody_movements_employee ON public.rep_custody_movements(employee_id,created_at DESC);

-- Read policies are scoped; even managers can't bypass the posting API.
DO $$
DECLARE t text; own_expr text; read_expr text;
BEGIN
 FOREACH t IN ARRAY ARRAY['rep_stock_transfers','rep_stock_transfer_items','rep_custody_movements'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',t);
  EXECUTE format('GRANT SELECT ON public.%I TO authenticated',t);
  own_expr := CASE WHEN t='rep_stock_transfer_items' THEN
    'exists (select 1 from public.rep_stock_transfers h where h.id=rep_stock_transfer_items.transfer_id and h.employee_id=(select erp_field_private.actor_id()))'
    ELSE 'employee_id=(select erp_field_private.actor_id())' END;
  read_expr := '(select erp_field_private.has_role(ARRAY[''owner'',''admin''])) OR ((select erp_field_private.has_role(ARRAY[''sales_rep''])) AND ('||own_expr||'))';
  EXECUTE format('DROP POLICY IF EXISTS transfer_read ON public.%I',t);
  EXECUTE format('DROP POLICY IF EXISTS transfer_read_guard ON public.%I',t);
  EXECUTE format('CREATE POLICY transfer_read ON public.%I FOR SELECT TO authenticated USING (%s)',t,read_expr);
  EXECUTE format('CREATE POLICY transfer_read_guard ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING (%s)',t,read_expr);
 END LOOP;
END $$;


-- Cost columns are internal. Reps and ordinary API clients receive quantities only.
REVOKE SELECT ON public.rep_stock_custody,public.rep_stock_transfer_items,public.rep_custody_movements FROM PUBLIC,anon,authenticated;
GRANT SELECT(id,employee_id,variant_id,quantity_held,created_at,updated_at) ON public.rep_stock_custody TO authenticated;
GRANT SELECT(id,transfer_id,variant_id,quantity) ON public.rep_stock_transfer_items TO authenticated;
GRANT SELECT(id,employee_id,variant_id,transfer_id,quantity,created_at) ON public.rep_custody_movements TO authenticated;

CREATE OR REPLACE FUNCTION erp_field_private.transfer_manager()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT erp_field_private.has_role(ARRAY['owner','admin'])
  AND public.erp_has_permission('inventory','edit') $$;
REVOKE ALL ON FUNCTION erp_field_private.transfer_manager() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION erp_field_private.transfer_manager() TO authenticated;

CREATE OR REPLACE FUNCTION erp_field_private.create_transfer(
 p_request_id uuid,p_employee_id uuid,p_warehouse_id uuid,p_direction text,p_items jsonb,p_notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE h uuid; existing public.rep_stock_transfers%ROWTYPE; v_count int; v_unique int;
 v_payload jsonb; v_existing_payload jsonb;
BEGIN
 IF erp_field_private.transfer_manager() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Inventory manager required' USING ERRCODE='42501'; END IF;
 IF p_request_id IS NULL OR p_employee_id IS NULL OR p_warehouse_id IS NULL OR p_direction IS NULL OR p_direction NOT IN ('to_rep','from_rep')
    OR p_items IS NULL OR jsonb_typeof(p_items) IS DISTINCT FROM 'array'
 THEN RAISE EXCEPTION 'Invalid transfer header' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid transfer item count' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.employees e JOIN public.employee_roles er ON er.employee_id=e.id JOIN public.roles r ON r.id=er.role_id
   WHERE e.id=p_employee_id AND e.status='active' AND r.name='sales_rep')
 THEN RAISE EXCEPTION 'Target is not an active representative' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id=p_warehouse_id AND is_active)
 THEN RAISE EXCEPTION 'Warehouse unavailable' USING ERRCODE='22023'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_items) x(variant_id uuid,quantity numeric)
   LEFT JOIN public.product_variants v ON v.id=x.variant_id
   WHERE x.variant_id IS NULL OR x.quantity IS NULL OR x.quantity<=0 OR x.quantity>999999999
   OR x.quantity<>round(x.quantity,3) OR x.quantity::text IN ('NaN','Infinity','-Infinity')
   OR v.id IS NULL OR NOT v.is_active)
 THEN RAISE EXCEPTION 'Invalid item quantity or inactive product' USING ERRCODE='22023'; END IF;
 SELECT count(*),count(DISTINCT variant_id),jsonb_agg(jsonb_build_object('variant_id',variant_id,'quantity',quantity) ORDER BY variant_id)
 INTO v_count,v_unique,v_payload FROM jsonb_to_recordset(p_items) x(variant_id uuid,quantity numeric);
 IF v_count<>v_unique THEN RAISE EXCEPTION 'Duplicate variant' USING ERRCODE='22023'; END IF;
 INSERT INTO public.rep_stock_transfers(request_id,transfer_number,employee_id,warehouse_id,direction,notes,created_by)
 VALUES(p_request_id,'RT-'||p_request_id::text,p_employee_id,p_warehouse_id,p_direction,p_notes,erp_field_private.actor_id())
 ON CONFLICT(request_id) DO NOTHING RETURNING id INTO h;
 IF h IS NOT NULL THEN
   INSERT INTO public.rep_stock_transfer_items(transfer_id,variant_id,quantity)
     SELECT h,variant_id,quantity FROM jsonb_to_recordset(p_items) x(variant_id uuid,quantity numeric);
   RETURN h;
 END IF;
 SELECT * INTO existing FROM public.rep_stock_transfers WHERE request_id=p_request_id;
 SELECT jsonb_agg(jsonb_build_object('variant_id',variant_id,'quantity',quantity) ORDER BY variant_id)
 INTO v_existing_payload FROM public.rep_stock_transfer_items WHERE transfer_id=existing.id;
 IF existing.created_by IS DISTINCT FROM erp_field_private.actor_id() OR existing.employee_id IS DISTINCT FROM p_employee_id
   OR existing.warehouse_id IS DISTINCT FROM p_warehouse_id OR existing.direction IS DISTINCT FROM p_direction
   OR existing.notes IS DISTINCT FROM p_notes OR v_existing_payload IS DISTINCT FROM v_payload
 THEN RAISE EXCEPTION 'Idempotency token reused with different request' USING ERRCODE='22023'; END IF;
 RETURN existing.id;
END $$;

CREATE OR REPLACE FUNCTION erp_field_private.confirm_transfer(p_transfer_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE h public.rep_stock_transfers%ROWTYPE; i public.rep_stock_transfer_items%ROWTYPE;
 wh public.inventory%ROWTYPE; custody public.rep_stock_custody%ROWTYPE; cost numeric; delta numeric;
BEGIN
 IF erp_field_private.transfer_manager() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Inventory manager required' USING ERRCODE='42501'; END IF;
 SELECT * INTO h FROM public.rep_stock_transfers WHERE id=p_transfer_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found' USING ERRCODE='22023'; END IF;
 IF h.status='confirmed' THEN RETURN; END IF;
 IF h.status<>'pending' THEN RAISE EXCEPTION 'Transfer is not pending' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.rep_stock_transfer_items WHERE transfer_id=h.id)
 THEN RAISE EXCEPTION 'Transfer has no lines' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.employees e JOIN public.employee_roles er ON er.employee_id=e.id JOIN public.roles r ON r.id=er.role_id
 WHERE e.id=h.employee_id AND e.status='active' AND r.name='sales_rep')
 OR NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id=h.warehouse_id AND is_active)
 THEN RAISE EXCEPTION 'Representative or warehouse unavailable' USING ERRCODE='22023'; END IF;

 -- Deterministic row lock order. The existing adjust_inventory RPC is the
 -- canonical warehouse ledger writer and costing implementation.
 FOR i IN SELECT * FROM public.rep_stock_transfer_items WHERE transfer_id=h.id ORDER BY variant_id LOOP
   SELECT * INTO wh FROM public.inventory WHERE variant_id=i.variant_id AND warehouse_id=h.warehouse_id FOR UPDATE;
   SELECT * INTO custody FROM public.rep_stock_custody WHERE employee_id=h.employee_id AND variant_id=i.variant_id FOR UPDATE;
   IF h.direction='to_rep' THEN
      IF wh.id IS NULL OR wh.quantity_on_hand-wh.quantity_reserved<i.quantity THEN RAISE EXCEPTION 'Insufficient unreserved warehouse stock' USING ERRCODE='22023'; END IF;
      cost:=wh.average_cost_usd; delta:=i.quantity;
      IF cost IS NULL OR cost<0 OR (coalesce(custody.quantity_held,0)>0 AND custody.average_cost_usd IS NULL)
      THEN RAISE EXCEPTION 'Cost reconciliation required' USING ERRCODE='22023'; END IF;
      -- The deployed legacy RPC resolves canonical objects through public.
      PERFORM set_config('search_path','pg_catalog, public',true);
      PERFORM public.adjust_inventory(i.variant_id,h.warehouse_id,-i.quantity,'transfer'::public.inventory_txn_type,cost,'rep_stock_transfer',h.id,'Warehouse to rep custody');
      PERFORM set_config('search_path','',true);
      INSERT INTO public.rep_stock_custody(employee_id,variant_id,quantity_held,average_cost_usd,updated_at)
      VALUES(h.employee_id,i.variant_id,i.quantity,cost,now())
      ON CONFLICT(employee_id,variant_id) DO UPDATE SET
        average_cost_usd=CASE WHEN public.rep_stock_custody.quantity_held=0 THEN EXCLUDED.average_cost_usd ELSE
           (public.rep_stock_custody.quantity_held*public.rep_stock_custody.average_cost_usd+EXCLUDED.quantity_held*EXCLUDED.average_cost_usd)
           / (public.rep_stock_custody.quantity_held+EXCLUDED.quantity_held) END,
        quantity_held=public.rep_stock_custody.quantity_held+EXCLUDED.quantity_held,updated_at=now();
   ELSE
      IF custody.id IS NULL OR custody.quantity_held<i.quantity THEN RAISE EXCEPTION 'Insufficient rep custody' USING ERRCODE='22023'; END IF;
      cost:=custody.average_cost_usd; delta:=-i.quantity;
      IF cost IS NULL OR cost<0 THEN RAISE EXCEPTION 'Cost reconciliation required' USING ERRCODE='22023'; END IF;
      PERFORM set_config('search_path','pg_catalog, public',true);
      PERFORM public.adjust_inventory(i.variant_id,h.warehouse_id,i.quantity,'transfer'::public.inventory_txn_type,cost,'rep_stock_transfer',h.id,'Rep custody to warehouse');
      PERFORM set_config('search_path','',true);
      UPDATE public.rep_stock_custody SET quantity_held=quantity_held-i.quantity,updated_at=now() WHERE id=custody.id;
   END IF;
   PERFORM set_config('app.bypass_inventory_guard','false',true);
   UPDATE public.rep_stock_transfer_items SET unit_cost_usd=cost WHERE id=i.id;
   INSERT INTO public.rep_custody_movements(employee_id,variant_id,transfer_id,quantity,unit_cost_usd)
   VALUES(h.employee_id,i.variant_id,h.id,delta,cost);
 END LOOP;
 UPDATE public.rep_stock_transfers SET status='confirmed',confirmed_by=erp_field_private.actor_id(),confirmed_at=now(),updated_at=now() WHERE id=h.id;
END $$;

CREATE OR REPLACE FUNCTION erp_field_private.cancel_transfer(p_transfer_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
 IF erp_field_private.transfer_manager() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Inventory manager required' USING ERRCODE='42501'; END IF;
 UPDATE public.rep_stock_transfers SET status='cancelled',updated_at=now() WHERE id=p_transfer_id AND status='pending';
 IF NOT FOUND AND NOT EXISTS(SELECT 1 FROM public.rep_stock_transfers WHERE id=p_transfer_id AND status='cancelled')
 THEN RAISE EXCEPTION 'Only pending transfers may be cancelled' USING ERRCODE='22023'; END IF;
END $$;

REVOKE ALL ON FUNCTION erp_field_private.create_transfer(uuid,uuid,uuid,text,jsonb,text),erp_field_private.confirm_transfer(uuid),erp_field_private.cancel_transfer(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION erp_field_private.create_transfer(uuid,uuid,uuid,text,jsonb,text),erp_field_private.confirm_transfer(uuid),erp_field_private.cancel_transfer(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.create_rep_stock_transfer(p_request_id uuid,p_employee_id uuid,p_warehouse_id uuid,p_direction text,p_items jsonb,p_notes text DEFAULT NULL)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$ SELECT erp_field_private.create_transfer(p_request_id,p_employee_id,p_warehouse_id,p_direction,p_items,p_notes) $$;
CREATE OR REPLACE FUNCTION public.confirm_rep_stock_transfer(p_transfer_id uuid)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$ SELECT erp_field_private.confirm_transfer(p_transfer_id) $$;
CREATE OR REPLACE FUNCTION public.cancel_rep_stock_transfer(p_transfer_id uuid)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$ SELECT erp_field_private.cancel_transfer(p_transfer_id) $$;
REVOKE ALL ON FUNCTION public.create_rep_stock_transfer(uuid,uuid,uuid,text,jsonb,text),public.confirm_rep_stock_transfer(uuid),public.cancel_rep_stock_transfer(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_rep_stock_transfer(uuid,uuid,uuid,text,jsonb,text),public.confirm_rep_stock_transfer(uuid),public.cancel_rep_stock_transfer(uuid) TO authenticated;

-- No production capability is enabled until valuation/reporting and full
-- end-to-end accounting have also been verified. This is a test candidate.
NOTIFY pgrst, 'reload schema';
COMMIT;
