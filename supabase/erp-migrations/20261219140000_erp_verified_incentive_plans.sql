-- Owner-approved incentive plans; no retroactive changes and no automatic payout.
CREATE TABLE erp_field_private.incentive_plans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 employee_id uuid NOT NULL REFERENCES public.employees(id),
 basis text NOT NULL CHECK (basis IN ('collected_revenue','collected_cost')),
 target_qar numeric(16,2) CHECK (target_qar > 0),
 rate_pct numeric(5,2) NOT NULL CHECK(rate_pct BETWEEN 0 AND 100),
 started_at timestamptz NOT NULL DEFAULT now(),
 closed_at timestamptz,
 created_by uuid NOT NULL REFERENCES public.employees(id),
 closed_by uuid REFERENCES public.employees(id),
 notes text,
 CHECK (closed_at IS NULL OR closed_at>=started_at)
);
CREATE UNIQUE INDEX incentive_one_open_per_rep ON erp_field_private.incentive_plans(employee_id) WHERE closed_at IS NULL;
CREATE TABLE erp_field_private.incentive_invoice_links (
 invoice_id uuid PRIMARY KEY REFERENCES public.rep_invoice_postings(invoice_id),
 plan_id uuid NOT NULL REFERENCES erp_field_private.incentive_plans(id)
);
CREATE INDEX incentive_links_plan ON erp_field_private.incentive_invoice_links(plan_id);
ALTER TABLE erp_field_private.incentive_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp_field_private.incentive_invoice_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON erp_field_private.incentive_plans,erp_field_private.incentive_invoice_links FROM PUBLIC,anon,authenticated;

CREATE FUNCTION erp_field_private.open_incentive_plan(p_employee_id uuid,p_basis text,p_target numeric,p_rate numeric,p_notes text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid; e uuid; n int:=0;
BEGIN
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT erp_field_private.has_role(ARRAY['owner']) THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 IF p_basis IS NULL OR p_basis NOT IN ('collected_revenue','collected_cost') OR p_rate IS NULL OR p_rate NOT BETWEEN 0 AND 100 OR p_rate<>round(p_rate,2) OR (p_target IS NOT NULL AND (p_target<=0 OR p_target>99999999999 OR p_target<>round(p_target,2))) OR length(coalesce(p_notes,''))>500 THEN RAISE EXCEPTION 'Invalid incentive plan' USING ERRCODE='22023'; END IF;
 FOR e IN SELECT emp.id FROM public.employees emp WHERE emp.status='active' AND (p_employee_id IS NULL OR emp.id=p_employee_id) AND EXISTS(SELECT 1 FROM public.employee_roles er JOIN public.roles r ON r.id=er.role_id WHERE er.employee_id=emp.id AND r.name='sales_rep') ORDER BY emp.id LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended('incentive:'||e::text,0));
  IF EXISTS(SELECT 1 FROM erp_field_private.incentive_plans WHERE employee_id=e AND closed_at IS NULL) THEN RAISE EXCEPTION 'Close the existing plan before starting another' USING ERRCODE='22023'; END IF;
  INSERT INTO erp_field_private.incentive_plans(employee_id,basis,target_qar,rate_pct,created_by,notes) VALUES(e,p_basis,p_target,p_rate,a,nullif(btrim(p_notes),''));
  n:=n+1;
 END LOOP;
 IF n=0 THEN RAISE EXCEPTION 'No active representative selected' USING ERRCODE='22023'; END IF;
 RETURN n;
END $$;
CREATE FUNCTION erp_field_private.close_incentive_plan(p_plan_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid; e uuid;
BEGIN
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT erp_field_private.has_role(ARRAY['owner']) THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 SELECT employee_id INTO e FROM erp_field_private.incentive_plans WHERE id=p_plan_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Plan not found'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('incentive:'||e::text,0));
 UPDATE erp_field_private.incentive_plans SET closed_at=now(),closed_by=a WHERE id=p_plan_id AND closed_at IS NULL;
END $$;
CREATE FUNCTION erp_field_private.incentive_progress(p_own_only boolean,p_employee_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid; manage boolean;
BEGIN
 a:=erp_field_private.actor_id();
 manage:=NOT coalesce(p_own_only,true) AND erp_field_private.has_role(ARRAY['owner','admin']);
 IF a IS NULL OR NOT (manage OR erp_field_private.has_role(ARRAY['sales_rep'])) THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 IF NOT manage AND p_employee_id IS NOT NULL AND p_employee_id<>a THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
 'plans',coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.started_at DESC,q.id) FROM (
 SELECT p.id,p.employee_id,e.full_name AS employee_name,p.basis,p.target_qar,p.rate_pct,p.started_at,p.closed_at,p.notes,
 coalesce(v.collected_revenue,0) AS collected_revenue,coalesce(v.collected_base,0) AS collected_base,
 coalesce(v.pending_revenue,0) AS pending_revenue,coalesce(v.eligible_commission,0) AS eligible_commission,
 coalesce(v.pending_commission,0) AS pending_commission
 FROM erp_field_private.incentive_plans p JOIN public.employees e ON e.id=p.employee_id
 LEFT JOIN LATERAL (
  SELECT sum(f.total_amount) FILTER(WHERE f.payment_id IS NOT NULL AND f.verified_at IS NOT NULL) AS collected_revenue,
   sum(CASE WHEN p.basis='collected_cost' THEN c.cost ELSE f.total_amount END) FILTER(WHERE f.payment_id IS NOT NULL AND f.verified_at IS NOT NULL) AS collected_base,
   sum(f.total_amount) FILTER(WHERE f.payment_id IS NULL) AS pending_revenue,
   sum(f.commission_amount) FILTER(WHERE f.payment_id IS NOT NULL AND f.verified_at IS NOT NULL) AS eligible_commission,
   sum(f.commission_amount) FILTER(WHERE f.payment_id IS NULL) AS pending_commission
  FROM erp_field_private.incentive_invoice_links l JOIN public.rep_invoice_postings f ON f.invoice_id=l.invoice_id
  JOIN public.sales_invoices si ON si.id=f.invoice_id AND si.status='confirmed' AND NOT si.is_test
  LEFT JOIN LATERAL (SELECT sum(cost_qar) cost FROM erp_field_private.invoice_cost_lines WHERE invoice_id=f.invoice_id) c ON true
  WHERE l.plan_id=p.id AND NOT EXISTS(SELECT 1 FROM erp_field_private.invoice_returns r WHERE r.invoice_id=f.invoice_id)
 ) v ON true
 WHERE (manage OR p.employee_id=a) AND (p_employee_id IS NULL OR p.employee_id=p_employee_id)
 ORDER BY p.started_at DESC,p.id LIMIT 200) q),'[]'::jsonb),
 'legacy_verified_commission_month', (SELECT coalesce(sum(f.commission_amount),0) FROM public.rep_invoice_postings f JOIN public.sales_invoices si ON si.id=f.invoice_id AND si.status='confirmed' AND NOT si.is_test WHERE (manage OR f.employee_id=a) AND (p_employee_id IS NULL OR f.employee_id=p_employee_id) AND f.payment_id IS NOT NULL AND f.verified_at>=date_trunc('month',now() AT TIME ZONE 'Asia/Qatar') AT TIME ZONE 'Asia/Qatar' AND f.verified_at<(date_trunc('month',now() AT TIME ZONE 'Asia/Qatar')+interval '1 month') AT TIME ZONE 'Asia/Qatar' AND NOT EXISTS(SELECT 1 FROM erp_field_private.invoice_returns r WHERE r.invoice_id=f.invoice_id)),
 'can_manage',erp_field_private.has_role(ARRAY['owner']));
END $$;

-- Public invoker wrappers use the same existing private-schema authorization boundary.
CREATE FUNCTION public.open_erp_incentive_plan(p_employee_id uuid,p_basis text,p_target numeric,p_rate numeric,p_notes text)
RETURNS integer LANGUAGE sql SET search_path TO '' AS $$SELECT erp_field_private.open_incentive_plan(p_employee_id,p_basis,p_target,p_rate,p_notes)$$;
CREATE FUNCTION public.close_erp_incentive_plan(p_plan_id uuid) RETURNS void LANGUAGE sql SET search_path TO '' AS $$SELECT erp_field_private.close_incentive_plan(p_plan_id)$$;
CREATE FUNCTION public.erp_incentive_progress(p_own_only boolean,p_employee_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql STABLE SET search_path TO '' AS $$SELECT erp_field_private.incentive_progress(p_own_only,p_employee_id)$$;
REVOKE ALL ON FUNCTION erp_field_private.open_incentive_plan(uuid,text,numeric,numeric,text),erp_field_private.close_incentive_plan(uuid),erp_field_private.incentive_progress(boolean,uuid),public.open_erp_incentive_plan(uuid,text,numeric,numeric,text),public.close_erp_incentive_plan(uuid),public.erp_incentive_progress(boolean,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION erp_field_private.open_incentive_plan(uuid,text,numeric,numeric,text),erp_field_private.close_incentive_plan(uuid),erp_field_private.incentive_progress(boolean,uuid),public.open_erp_incentive_plan(uuid,text,numeric,numeric,text),public.close_erp_incentive_plan(uuid),public.erp_incentive_progress(boolean,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION erp_field_private.issue_field_invoice(p_request_id uuid, p_customer_id uuid, p_session_id uuid, p_items jsonb, p_method payment_method, p_reference text, p_notes text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE emp uuid; old public.rep_invoice_postings%ROWTYPE; cust public.customers%ROWTYPE; cfg public.company_settings%ROWTYPE;
 tier uuid; plan erp_field_private.incentive_plans%ROWTYPE; i record; held public.rep_stock_custody%ROWTYPE; price numeric; rate numeric; amount numeric; cost numeric; com numeric;
 total numeric:=0; total_cost numeric:=0; total_com numeric:=0; invoice uuid; je uuid; number text; payload jsonb; lines jsonb:='[]'; d date:=(now() AT TIME ZONE 'Asia/Qatar')::date; ar_id uuid; revenue_id uuid; cogs_id uuid; inv_id uuid;
BEGIN
 PERFORM erp_field_private.require_release();
 emp:=erp_field_private.actor_id();
 IF emp IS NULL OR NOT erp_field_private.has_role(ARRAY['sales_rep']) THEN RAISE EXCEPTION 'Active representative required' USING ERRCODE='42501'; END IF;
 IF p_request_id IS NULL OR p_customer_id IS NULL OR p_session_id IS NULL OR p_method IS NULL OR p_method NOT IN ('cash','pos','bank_transfer') OR p_items IS NULL OR jsonb_typeof(p_items)<>'array' THEN RAISE EXCEPTION 'Invalid invoice request' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 100 OR (p_method IN ('pos','bank_transfer') AND nullif(btrim(p_reference),'') IS NULL) THEN RAISE EXCEPTION 'Items or transaction reference missing' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_items) x(variant_id uuid,quantity numeric,expected_price numeric) WHERE variant_id IS NULL OR quantity IS NULL OR quantity<=0 OR quantity>999999999 OR quantity<>round(quantity,3) OR quantity::text IN ('NaN','Infinity','-Infinity') OR expected_price IS NULL OR expected_price<=0 OR expected_price::text IN ('NaN','Infinity','-Infinity')) THEN RAISE EXCEPTION 'Invalid invoice item' USING ERRCODE='22023'; END IF;
 IF (SELECT count(DISTINCT (x->>'variant_id')::uuid) FROM jsonb_array_elements(p_items) x)<>jsonb_array_length(p_items) THEN RAISE EXCEPTION 'Duplicate product' USING ERRCODE='22023'; END IF;
 payload:=jsonb_build_object('customer',p_customer_id,'session',p_session_id,'items',(SELECT jsonb_agg(x ORDER BY x->>'variant_id') FROM jsonb_array_elements(p_items) x),'method',p_method,'reference',p_reference,'notes',p_notes);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 SELECT * INTO old FROM public.rep_invoice_postings WHERE request_id=p_request_id;
 IF FOUND THEN
  IF old.employee_id<>emp OR old.request_payload<>payload THEN RAISE EXCEPTION 'Request token reused' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('invoice_id',old.invoice_id,'invoice_number',(SELECT invoice_number FROM public.sales_invoices WHERE id=old.invoice_id),'total',old.total_amount,'commission',old.commission_amount,'paid',old.payment_id IS NOT NULL);
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('incentive:'||emp::text,0));
 SELECT * INTO plan FROM erp_field_private.incentive_plans WHERE employee_id=emp AND closed_at IS NULL;
 PERFORM 1 FROM public.rep_work_sessions WHERE id=p_session_id AND employee_id=emp AND status='active' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active own work session required' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT cust FROM public.customers WHERE id=p_customer_id AND is_active;
 tier:=cust.price_tier_id;
 IF tier IS NULL THEN SELECT id INTO STRICT tier FROM public.price_tiers WHERE is_active AND is_default; END IF;
 PERFORM 1 FROM public.price_tiers WHERE id=tier AND is_active;
 IF NOT FOUND THEN RAISE EXCEPTION 'Customer tier unavailable' USING ERRCODE='22023'; END IF;
 SELECT * INTO STRICT cfg FROM public.company_settings WHERE singleton_guard FOR UPDATE;
 IF cfg.base_currency::text<>'QAR' OR cfg.usd_to_qar_rate<=0 OR cfg.default_vat_rate<>0 THEN RAISE EXCEPTION 'Field posting requires configured QAR rate and zero VAT' USING ERRCODE='22023'; END IF;
 ar_id:=erp_field_private.account('1200','asset'); revenue_id:=erp_field_private.account('4000','revenue'); cogs_id:=erp_field_private.account('5000','expense'); inv_id:=erp_field_private.account('1300','asset');
 FOR i IN SELECT x.*,v.sku,v.is_active FROM jsonb_to_recordset(p_items) x(variant_id uuid,quantity numeric,expected_price numeric) LEFT JOIN public.product_variants v ON v.id=x.variant_id ORDER BY x.variant_id LOOP
  IF i.is_active IS DISTINCT FROM true THEN RAISE EXCEPTION 'Product inactive' USING ERRCODE='22023'; END IF;
  SELECT unit_price INTO price FROM public.variant_prices WHERE variant_id=i.variant_id AND price_tier_id=tier AND is_approved AND currency='QAR' AND effective_from<=d AND (effective_to IS NULL OR effective_to>=d) ORDER BY effective_from DESC LIMIT 1;
  IF price IS NULL OR price<=0 OR price<>i.expected_price THEN RAISE EXCEPTION 'Approved price missing or changed; refresh invoice' USING ERRCODE='22023'; END IF;
  IF plan.id IS NOT NULL THEN rate:=plan.rate_pct; ELSE
   SELECT rate_pct INTO rate FROM public.rep_product_commission_rates WHERE employee_id=emp AND variant_id=i.variant_id;
   IF rate IS NULL THEN RAISE EXCEPTION 'Owner must configure product commission rate (zero allowed)' USING ERRCODE='22023'; END IF;
  END IF;
  SELECT * INTO held FROM public.rep_stock_custody WHERE employee_id=emp AND variant_id=i.variant_id FOR UPDATE;
  IF NOT FOUND OR held.quantity_held<i.quantity OR held.average_cost_usd IS NULL OR held.average_cost_usd<0 THEN RAISE EXCEPTION 'Insufficient stock or unknown cost' USING ERRCODE='22023'; END IF;
  amount:=round(price*i.quantity,2); cost:=round(held.average_cost_usd*i.quantity*cfg.usd_to_qar_rate,2); com:=round((CASE WHEN plan.basis='collected_cost' THEN cost ELSE amount END)*rate/100,2);
  IF amount<=0 THEN RAISE EXCEPTION 'Line total must be positive' USING ERRCODE='22023'; END IF;
  total:=total+amount; total_cost:=total_cost+cost; total_com:=total_com+com;
  lines:=lines||jsonb_build_array(jsonb_build_object('variant_id',i.variant_id,'quantity',i.quantity,'sku',i.sku,'price',price,'amount',amount,'cost',cost,'cost_usd',held.average_cost_usd,'rate',rate,'com',com));
 END LOOP;
 -- Dedicated unique field prefix, never consume legacy counters or duplicate numbers.
 number:='FIELD-'||p_request_id::text;
 INSERT INTO public.sales_invoices(invoice_number,customer_id,customer_name,status,currency,exchange_rate,subtotal,discount_amount,vat_amount,total_amount,issue_date,due_date,notes,created_by,confirmed_by,confirmed_at)
 VALUES(number,cust.id,cust.name,'confirmed','QAR',1,total,0,0,total,d,d,p_notes,emp,emp,now()) RETURNING id INTO invoice;
 FOR i IN SELECT * FROM jsonb_to_recordset(lines) x(variant_id uuid,quantity numeric,sku text,price numeric,amount numeric,cost numeric,cost_usd numeric,rate numeric,com numeric) LOOP
  INSERT INTO public.sales_invoice_items(invoice_id,variant_id,description,quantity,unit_price,discount_pct,line_total) VALUES(invoice,i.variant_id,i.sku,i.quantity,i.price,0,i.amount);
  UPDATE public.rep_stock_custody SET quantity_held=quantity_held-i.quantity,updated_at=now() WHERE employee_id=emp AND variant_id=i.variant_id;
  INSERT INTO erp_field_private.invoice_cost_lines VALUES(invoice,i.variant_id,i.quantity,i.cost_usd,cfg.usd_to_qar_rate,i.cost,i.rate,i.com);
 END LOOP;
 INSERT INTO public.journal_entries(entry_number,entry_date,description,reference_type,reference_id,status,posted_by)
 VALUES('JE-'||number,d,'Field invoice '||number,'sales_invoice',invoice,'draft',emp) RETURNING id INTO je;
 INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount) VALUES(je,ar_id,total,0),(je,revenue_id,0,total);
 IF total_cost>0 THEN INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount) VALUES(je,cogs_id,total_cost,0),(je,inv_id,0,total_cost); END IF;
 PERFORM set_config('search_path','pg_catalog, public',true);
 UPDATE public.journal_entries SET status='posted',total_debit=total+total_cost,total_credit=total+total_cost,posted_at=now() WHERE id=je;
 PERFORM set_config('search_path','',true);
 INSERT INTO public.rep_invoice_postings(request_id,invoice_id,employee_id,session_id,request_payload,total_amount,commission_amount,journal_entry_id,method,payment_reference)
 VALUES(p_request_id,invoice,emp,p_session_id,payload,total,total_com,je,p_method,p_reference);
 IF plan.id IS NOT NULL THEN INSERT INTO erp_field_private.incentive_invoice_links(invoice_id,plan_id) VALUES(invoice,plan.id); END IF;
 -- Commission is a potential estimate; verified collection is required for eligibility; no payout or expense accrued.
 INSERT INTO public.commission_records(employee_id,period_month,commission_amount,source) VALUES(emp,date_trunc('month',d)::date,total_com,'field_invoice:'||invoice::text);
 RETURN jsonb_build_object('invoice_id',invoice,'invoice_number',number,'total',total,'commission',total_com,'paid',false);
END $function$
;
