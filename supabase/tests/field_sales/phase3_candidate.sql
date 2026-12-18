-- REVIEW CANDIDATE ONLY: atomic field invoice and verified collection.
BEGIN;
-- Live invoice, collection and customer audit triggers resolve the audit table by name.
ALTER FUNCTION public.audit_trigger() SET search_path = pg_catalog, public, pg_temp;
CREATE TABLE IF NOT EXISTS public.rep_product_commission_rates(
 employee_id uuid NOT NULL REFERENCES public.employees(id),
 variant_id uuid NOT NULL REFERENCES public.product_variants(id),
 rate_pct numeric(5,2) NOT NULL CHECK(rate_pct BETWEEN 0 AND 100),
 approved_by uuid NOT NULL REFERENCES public.employees(id),
 approved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(employee_id,variant_id)
);
CREATE TABLE IF NOT EXISTS public.rep_invoice_postings(
 request_id uuid PRIMARY KEY,
 invoice_id uuid NOT NULL UNIQUE REFERENCES public.sales_invoices(id),
 employee_id uuid NOT NULL REFERENCES public.employees(id),
 session_id uuid NOT NULL REFERENCES public.rep_work_sessions(id),
 request_payload jsonb NOT NULL,
 total_amount numeric(14,2) NOT NULL CHECK(total_amount>0),
 commission_amount numeric(14,2) NOT NULL CHECK(commission_amount>=0),
 journal_entry_id uuid NOT NULL UNIQUE REFERENCES public.journal_entries(id),
 method public.payment_method NOT NULL CHECK(method IN ('cash','pos','bank_transfer')),
 payment_reference text,
 payment_id uuid UNIQUE REFERENCES public.sales_payments(id),
 verified_by uuid REFERENCES public.employees(id),
 verified_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS erp_field_private.invoice_cost_lines(
 invoice_id uuid NOT NULL REFERENCES public.sales_invoices(id),
 variant_id uuid NOT NULL REFERENCES public.product_variants(id),
 quantity numeric(12,3) NOT NULL CHECK(quantity>0),
 unit_cost_usd numeric(12,4) NOT NULL CHECK(unit_cost_usd>=0),
 exchange_rate numeric NOT NULL CHECK(exchange_rate>0),
 cost_qar numeric(14,2) NOT NULL CHECK(cost_qar>=0),
 commission_rate numeric(5,2) NOT NULL,
 commission_qar numeric(14,2) NOT NULL,
 PRIMARY KEY(invoice_id,variant_id)
);
ALTER TABLE erp_field_private.invoice_cost_lines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON erp_field_private.invoice_cost_lines FROM PUBLIC,anon,authenticated;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['rep_product_commission_rates','rep_invoice_postings'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',t);
  EXECUTE format('DROP POLICY IF EXISTS own_read ON public.%I',t);
  EXECUTE format('CREATE POLICY own_read ON public.%I FOR SELECT TO authenticated USING ((select erp_field_private.has_role(ARRAY[''owner'',''admin''])) OR (employee_id=(select erp_field_private.actor_id()) AND (select erp_field_private.has_role(ARRAY[''sales_rep'']))))',t);
 END LOOP;
END $$;
GRANT SELECT(employee_id,variant_id,rate_pct) ON public.rep_product_commission_rates TO authenticated;
GRANT SELECT(request_id,invoice_id,employee_id,session_id,total_amount,commission_amount,method,payment_reference,payment_id,verified_at,created_at) ON public.rep_invoice_postings TO authenticated;
CREATE INDEX IF NOT EXISTS rep_invoice_postings_employee ON public.rep_invoice_postings(employee_id,created_at DESC);

CREATE OR REPLACE FUNCTION erp_field_private.account(p_code text,p_type text)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE a uuid;
BEGIN
 SELECT id INTO STRICT a FROM public.chart_of_accounts WHERE code=p_code AND account_type::text=p_type AND is_active;
 RETURN a;
END $$;
REVOKE ALL ON FUNCTION erp_field_private.account(text,text) FROM PUBLIC,anon,authenticated;

-- Guard legacy APIs from mutating posted field documents or creating a second payment.
CREATE OR REPLACE FUNCTION erp_field_private.is_field_invoice(p_invoice_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT EXISTS(SELECT 1 FROM public.rep_invoice_postings WHERE invoice_id=p_invoice_id) $$;
REVOKE ALL ON FUNCTION erp_field_private.is_field_invoice(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION erp_field_private.is_field_invoice(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION erp_field_private.field_document_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE v uuid; protected boolean; trusted boolean;
BEGIN
 IF TG_TABLE_NAME='sales_invoices' THEN v:=OLD.id;
 ELSIF TG_OP='INSERT' THEN v:=NEW.invoice_id;
 ELSE v:=OLD.invoice_id;
 END IF;
 protected:=erp_field_private.is_field_invoice(v);
 IF TG_OP='UPDATE' AND TG_TABLE_NAME<>'sales_invoices' THEN protected:=protected OR erp_field_private.is_field_invoice(NEW.invoice_id); END IF;
 IF protected THEN
  -- A client can set custom GUCs, so the marker alone is not authorization.
  trusted:=current_user = (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='erp_field_private.verify_field_collection(uuid,text)'::regprocedure)
    AND current_setting('app.field_posting',true)='verified_collection';
  IF trusted IS DISTINCT FROM true OR NOT ((TG_TABLE_NAME='sales_invoices' AND TG_OP='UPDATE') OR (TG_TABLE_NAME='sales_payments' AND TG_OP='INSERT')) THEN
   RAISE EXCEPTION 'Field invoice is controlled by the field posting API' USING ERRCODE='42501';
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION erp_field_private.field_document_guard() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS field_document_guard ON public.sales_invoices;
CREATE TRIGGER field_document_guard BEFORE UPDATE OR DELETE ON public.sales_invoices FOR EACH ROW EXECUTE FUNCTION erp_field_private.field_document_guard();
DROP TRIGGER IF EXISTS field_document_guard ON public.sales_invoice_items;
CREATE TRIGGER field_document_guard BEFORE INSERT OR UPDATE OR DELETE ON public.sales_invoice_items FOR EACH ROW EXECUTE FUNCTION erp_field_private.field_document_guard();
DROP TRIGGER IF EXISTS field_document_guard ON public.sales_payments;
CREATE TRIGGER field_document_guard BEFORE INSERT OR UPDATE OR DELETE ON public.sales_payments FOR EACH ROW EXECUTE FUNCTION erp_field_private.field_document_guard();

CREATE OR REPLACE FUNCTION erp_field_private.issue_field_invoice(p_request_id uuid,p_customer_id uuid,p_session_id uuid,p_items jsonb,p_method public.payment_method,p_reference text,p_notes text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE emp uuid; old public.rep_invoice_postings%ROWTYPE; cust public.customers%ROWTYPE; cfg public.company_settings%ROWTYPE;
 tier uuid; i record; held public.rep_stock_custody%ROWTYPE; price numeric; rate numeric; amount numeric; cost numeric; com numeric;
 total numeric:=0; total_cost numeric:=0; total_com numeric:=0; invoice uuid; je uuid; number text; payload jsonb; lines jsonb:='[]'; d date:=(now() AT TIME ZONE 'Asia/Qatar')::date; ar_id uuid; revenue_id uuid; cogs_id uuid; inv_id uuid;
BEGIN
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
  SELECT rate_pct INTO rate FROM public.rep_product_commission_rates WHERE employee_id=emp AND variant_id=i.variant_id;
  IF rate IS NULL THEN RAISE EXCEPTION 'Owner must configure product commission rate (zero allowed)' USING ERRCODE='22023'; END IF;
  SELECT * INTO held FROM public.rep_stock_custody WHERE employee_id=emp AND variant_id=i.variant_id FOR UPDATE;
  IF NOT FOUND OR held.quantity_held<i.quantity OR held.average_cost_usd IS NULL OR held.average_cost_usd<0 THEN RAISE EXCEPTION 'Insufficient stock or unknown cost' USING ERRCODE='22023'; END IF;
  amount:=round(price*i.quantity,2); cost:=round(held.average_cost_usd*i.quantity*cfg.usd_to_qar_rate,2); com:=round(amount*rate/100,2);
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
 -- Commission is earned estimate, pending owner review; no payout or expense accrued.
 INSERT INTO public.commission_records(employee_id,period_month,commission_amount,source) VALUES(emp,date_trunc('month',d)::date,total_com,'field_invoice:'||invoice::text);
 RETURN jsonb_build_object('invoice_id',invoice,'invoice_number',number,'total',total,'commission',total_com,'paid',false);
END $$;

CREATE OR REPLACE FUNCTION erp_field_private.verify_field_collection(p_invoice_id uuid,p_reference text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE h public.rep_invoice_postings%ROWTYPE; emp uuid; payment uuid; je uuid; bank uuid; ar_id uuid; d date:=(now() AT TIME ZONE 'Asia/Qatar')::date;
BEGIN
 emp:=erp_field_private.actor_id();
 IF emp IS NULL OR NOT erp_field_private.has_role(ARRAY['owner','admin']) THEN RAISE EXCEPTION 'Finance owner/admin required' USING ERRCODE='42501'; END IF;
 SELECT * INTO h FROM public.rep_invoice_postings WHERE invoice_id=p_invoice_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Field invoice not found' USING ERRCODE='22023'; END IF;
 IF h.payment_id IS NOT NULL THEN RETURN h.payment_id; END IF;
 IF nullif(btrim(p_reference),'') IS NULL OR (h.method IN ('pos','bank_transfer') AND p_reference IS DISTINCT FROM h.payment_reference) THEN RAISE EXCEPTION 'Verified matching payment reference required' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.sales_invoices WHERE id=p_invoice_id AND status='confirmed' AND amount_paid=0 AND total_amount=h.total_amount FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invoice requires reconciliation' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.sales_payments WHERE invoice_id=p_invoice_id) THEN RAISE EXCEPTION 'Unexpected previous payment' USING ERRCODE='22023'; END IF;
 bank:=erp_field_private.account(CASE WHEN h.method='cash' THEN '1000' ELSE '1100' END,'asset'); ar_id:=erp_field_private.account('1200','asset');
 PERFORM set_config('app.field_posting','verified_collection',true);
 INSERT INTO public.sales_payments(idempotency_key,invoice_id,amount,currency,method,payment_date,reference,posted_by) VALUES('field:'||p_invoice_id::text,p_invoice_id,h.total_amount,'QAR',h.method,d,p_reference,emp) RETURNING id INTO payment;
 PERFORM set_config('app.bypass_financial_guard','true',true);
 UPDATE public.sales_invoices SET amount_paid=h.total_amount WHERE id=p_invoice_id;
 PERFORM set_config('app.bypass_financial_guard','false',true);
 PERFORM set_config('app.field_posting','',true);
 INSERT INTO public.journal_entries(entry_number,entry_date,description,reference_type,reference_id,status,posted_by)
 VALUES('JE-FIELD-PAY-'||p_invoice_id::text,d,'Verified field collection','sales_payment',payment,'draft',emp) RETURNING id INTO je;
 INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount) VALUES(je,bank,h.total_amount,0),(je,ar_id,0,h.total_amount);
 PERFORM set_config('search_path','pg_catalog, public',true);
 UPDATE public.journal_entries SET status='posted',total_debit=h.total_amount,total_credit=h.total_amount,posted_at=now() WHERE id=je;
 PERFORM set_config('search_path','',true);
 UPDATE public.rep_invoice_postings SET payment_id=payment,verified_by=emp,verified_at=now() WHERE invoice_id=p_invoice_id;
 RETURN payment;
END $$;
REVOKE ALL ON FUNCTION erp_field_private.issue_field_invoice(uuid,uuid,uuid,jsonb,public.payment_method,text,text),erp_field_private.verify_field_collection(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION erp_field_private.issue_field_invoice(uuid,uuid,uuid,jsonb,public.payment_method,text,text),erp_field_private.verify_field_collection(uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.issue_field_invoice(p_request_id uuid,p_customer_id uuid,p_session_id uuid,p_items jsonb,p_method public.payment_method,p_reference text DEFAULT NULL,p_notes text DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT erp_field_private.issue_field_invoice(p_request_id,p_customer_id,p_session_id,p_items,p_method,p_reference,p_notes) $$;
CREATE OR REPLACE FUNCTION public.verify_field_collection(p_invoice_id uuid,p_reference text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT erp_field_private.verify_field_collection(p_invoice_id,p_reference) $$;
REVOKE ALL ON FUNCTION public.issue_field_invoice(uuid,uuid,uuid,jsonb,public.payment_method,text,text),public.verify_field_collection(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.issue_field_invoice(uuid,uuid,uuid,jsonb,public.payment_method,text,text),public.verify_field_collection(uuid,text) TO authenticated;
-- Capabilities remain false: legacy finance bypass protections, reversal, owner UI and full Supabase tests still required.
NOTIFY pgrst,'reload schema';
COMMIT;
