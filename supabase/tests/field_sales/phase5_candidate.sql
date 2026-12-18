-- REVIEW CANDIDATE ONLY: full sellable invoice return and daily close.
BEGIN;
CREATE TABLE IF NOT EXISTS erp_field_private.invoice_returns(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),invoice_id uuid NOT NULL UNIQUE REFERENCES public.rep_invoice_postings(invoice_id),
 employee_id uuid NOT NULL REFERENCES public.employees(id),returned_by uuid NOT NULL REFERENCES public.employees(id),
 reason text NOT NULL,amount numeric(14,2) NOT NULL,commission_reversed numeric(14,2) NOT NULL,
 refund_amount numeric(14,2) NOT NULL,refund_method public.payment_method,refund_reference text,
 reversal_journal_id uuid UNIQUE REFERENCES public.journal_entries(id),refund_journal_id uuid UNIQUE REFERENCES public.journal_entries(id),
 returned_at timestamptz NOT NULL DEFAULT now(), CHECK(amount>0 AND refund_amount IN (0,amount))
);
ALTER TABLE erp_field_private.invoice_returns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON erp_field_private.invoice_returns FROM PUBLIC,anon,authenticated;
CREATE UNIQUE INDEX IF NOT EXISTS field_refund_reference_unique ON erp_field_private.invoice_returns(refund_method,lower(btrim(refund_reference))) WHERE refund_amount>0;
CREATE INDEX IF NOT EXISTS field_return_rep_date ON erp_field_private.invoice_returns(employee_id,returned_at);

ALTER TABLE public.daily_closings ADD COLUMN IF NOT EXISTS field_reconciled boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS gross_sales numeric(14,2), ADD COLUMN IF NOT EXISTS returns_amount numeric(14,2),
 ADD COLUMN IF NOT EXISTS refunds_amount numeric(14,2), ADD COLUMN IF NOT EXISTS cash_collected numeric(14,2),
 ADD COLUMN IF NOT EXISTS cash_refunded numeric(14,2), ADD COLUMN IF NOT EXISTS declared_cash numeric(14,2),
 ADD COLUMN IF NOT EXISTS submitted_by uuid REFERENCES public.employees(id), ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES public.employees(id),
 ADD COLUMN IF NOT EXISTS approved_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS field_day_close_unique ON public.daily_closings(employee_id,closing_date) WHERE field_reconciled;
CREATE TABLE IF NOT EXISTS erp_field_private.close_audit(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),closing_id uuid NOT NULL REFERENCES public.daily_closings(id),actor uuid NOT NULL REFERENCES public.employees(id),
 action text NOT NULL,declared_cash numeric,notes text,created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE erp_field_private.close_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON erp_field_private.close_audit FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION erp_field_private.ensure_day_open(p_emp uuid,p_day date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(p_emp::text||':'||p_day::text,2));
 IF EXISTS(SELECT 1 FROM public.daily_closings WHERE employee_id=p_emp AND closing_date=p_day AND field_reconciled AND status IN ('submitted','approved')) THEN
  RAISE EXCEPTION 'Day is closed; no new financial activity allowed' USING ERRCODE='22023';
 END IF;
END $$;
REVOKE ALL ON FUNCTION erp_field_private.ensure_day_open(uuid,date) FROM PUBLIC,anon,authenticated;
-- Executed within the posting transaction, so an already-closed day rolls everything back.
CREATE OR REPLACE FUNCTION erp_field_private.field_posting_day_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF TG_OP='INSERT' THEN PERFORM erp_field_private.ensure_day_open(NEW.employee_id,(NEW.created_at AT TIME ZONE 'Asia/Qatar')::date);
 ELSIF OLD.payment_id IS NULL AND NEW.payment_id IS NOT NULL THEN
  PERFORM erp_field_private.ensure_day_open(NEW.employee_id,(NEW.verified_at AT TIME ZONE 'Asia/Qatar')::date);
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION erp_field_private.field_posting_day_guard() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS field_posting_day_guard ON public.rep_invoice_postings;
CREATE TRIGGER field_posting_day_guard BEFORE INSERT OR UPDATE ON public.rep_invoice_postings FOR EACH ROW EXECUTE FUNCTION erp_field_private.field_posting_day_guard();

CREATE OR REPLACE FUNCTION erp_field_private.return_field_invoice(p_invoice_id uuid,p_reason text,p_refund_reference text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE h public.rep_invoice_postings%ROWTYPE; old erp_field_private.invoice_returns%ROWTYPE; i record; held public.rep_stock_custody%ROWTYPE;
 a uuid; ret uuid; je uuid; refund_je uuid; d date:=(now() AT TIME ZONE 'Asia/Qatar')::date;
 total_cost numeric; dr numeric; cr numeric; ref text:=nullif(btrim(p_refund_reference),''); why text:=nullif(btrim(p_reason),'');
BEGIN
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT erp_field_private.has_role(ARRAY['owner','admin']) THEN RAISE EXCEPTION 'Management authorization required' USING ERRCODE='42501'; END IF;
 IF why IS NULL OR length(why)>1000 THEN RAISE EXCEPTION 'Return reason required' USING ERRCODE='22023'; END IF;
 SELECT * INTO h FROM public.rep_invoice_postings WHERE invoice_id=p_invoice_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Field invoice missing' USING ERRCODE='22023'; END IF;
 SELECT * INTO old FROM erp_field_private.invoice_returns WHERE invoice_id=p_invoice_id;
 IF FOUND THEN
  IF old.reason IS DISTINCT FROM why OR old.refund_reference IS DISTINCT FROM ref THEN RAISE EXCEPTION 'Existing return differs' USING ERRCODE='22023'; END IF;
  RETURN old.id;
 END IF;
 IF (h.payment_id IS NOT NULL AND ref IS NULL) OR (h.payment_id IS NULL AND ref IS NOT NULL) THEN RAISE EXCEPTION 'Paid invoice needs verified refund receipt; unpaid invoice must not have one' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.employees e WHERE e.id=h.employee_id AND e.status='active') THEN RAISE EXCEPTION 'Original representative not active; warehouse return requires separate workflow' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.sales_invoices WHERE id=p_invoice_id AND status='confirmed' AND amount_paid=CASE WHEN h.payment_id IS NULL THEN 0 ELSE h.total_amount END FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invoice requires reconciliation' USING ERRCODE='22023'; END IF;
 PERFORM erp_field_private.ensure_day_open(h.employee_id,d);
 SELECT sum(cost_qar) INTO total_cost FROM erp_field_private.invoice_cost_lines WHERE invoice_id=p_invoice_id;
 IF total_cost IS NULL THEN RAISE EXCEPTION 'Missing original cost records' USING ERRCODE='22023'; END IF;
 -- Physically inspected, sellable goods only; original cost restored to the originating rep.
 FOR i IN SELECT * FROM erp_field_private.invoice_cost_lines WHERE invoice_id=p_invoice_id ORDER BY variant_id LOOP
  SELECT * INTO held FROM public.rep_stock_custody WHERE employee_id=h.employee_id AND variant_id=i.variant_id FOR UPDATE;
  IF FOUND AND held.quantity_held>0 AND held.average_cost_usd IS NULL THEN RAISE EXCEPTION 'Custody cost unknown' USING ERRCODE='22023'; END IF;
  INSERT INTO public.rep_stock_custody(employee_id,variant_id,quantity_held,average_cost_usd,updated_at) VALUES(h.employee_id,i.variant_id,i.quantity,i.unit_cost_usd,now())
  ON CONFLICT(employee_id,variant_id) DO UPDATE SET average_cost_usd=CASE WHEN public.rep_stock_custody.quantity_held=0 THEN excluded.average_cost_usd ELSE (public.rep_stock_custody.quantity_held*public.rep_stock_custody.average_cost_usd+excluded.quantity_held*excluded.average_cost_usd)/(public.rep_stock_custody.quantity_held+excluded.quantity_held) END,quantity_held=public.rep_stock_custody.quantity_held+excluded.quantity_held,updated_at=now();
 END LOOP;
 ret:=gen_random_uuid();
 -- Reverse exact original posted journal, preserving its history and original exchange rate.
 INSERT INTO public.journal_entries(entry_number,entry_date,description,reference_type,reference_id,status,posted_by)
 VALUES('JE-RETURN-'||ret::text,d,'Full field invoice return','field_invoice_return',ret,'draft',a) RETURNING id INTO je;
 INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount)
 SELECT je,account_id,credit_amount,debit_amount FROM public.journal_entry_lines WHERE entry_id=h.journal_entry_id;
 SELECT sum(debit_amount),sum(credit_amount) INTO dr,cr FROM public.journal_entry_lines WHERE entry_id=je;
 IF dr IS NULL OR dr<>cr OR dr<>h.total_amount+total_cost THEN RAISE EXCEPTION 'Original sale journal mismatch' USING ERRCODE='22023'; END IF;
 PERFORM set_config('search_path','pg_catalog, public',true);
 UPDATE public.journal_entries SET status='posted',total_debit=dr,total_credit=cr,posted_at=now() WHERE id=je;
 PERFORM set_config('search_path','',true);
 IF h.payment_id IS NOT NULL THEN
  INSERT INTO public.journal_entries(entry_number,entry_date,description,reference_type,reference_id,status,posted_by)
  VALUES('JE-REFUND-'||ret::text,d,'Verified full field refund','field_invoice_refund',ret,'draft',a) RETURNING id INTO refund_je;
  INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount)
  SELECT refund_je,l.account_id,l.credit_amount,l.debit_amount FROM public.journal_entry_lines l JOIN public.journal_entries j ON j.id=l.entry_id WHERE j.reference_type='sales_payment' AND j.reference_id=h.payment_id AND j.status='posted';
  SELECT sum(debit_amount),sum(credit_amount) INTO dr,cr FROM public.journal_entry_lines WHERE entry_id=refund_je;
  IF dr IS NULL OR dr<>h.total_amount OR dr<>cr THEN RAISE EXCEPTION 'Original collection journal mismatch' USING ERRCODE='22023'; END IF;
  PERFORM set_config('search_path','pg_catalog, public',true);
  UPDATE public.journal_entries SET status='posted',total_debit=dr,total_credit=cr,posted_at=now() WHERE id=refund_je;
  PERFORM set_config('search_path','',true);
 END IF;
 PERFORM set_config('app.field_posting','verified_return',true);
 UPDATE public.sales_invoices SET status='cancelled' WHERE id=p_invoice_id;
 PERFORM set_config('app.field_posting','',true);
 INSERT INTO erp_field_private.invoice_returns(id,invoice_id,employee_id,returned_by,reason,amount,commission_reversed,refund_amount,refund_method,refund_reference,reversal_journal_id,refund_journal_id)
 VALUES(ret,p_invoice_id,h.employee_id,a,why,h.total_amount,h.commission_amount,CASE WHEN h.payment_id IS NULL THEN 0 ELSE h.total_amount END,CASE WHEN h.payment_id IS NULL THEN NULL ELSE h.method END,ref,je,refund_je);
 INSERT INTO public.commission_records(employee_id,period_month,commission_amount,source) VALUES(h.employee_id,date_trunc('month',d)::date,-h.commission_amount,'field_return:'||ret::text);
 RETURN ret;
END $$;

-- Only the dedicated return function may cancel a field invoice.
CREATE OR REPLACE FUNCTION erp_field_private.field_document_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE v uuid; protected boolean; trusted boolean;
BEGIN
 IF TG_TABLE_NAME='sales_invoices' THEN v:=OLD.id;
 ELSIF TG_OP='INSERT' THEN v:=NEW.invoice_id;
 ELSE v:=OLD.invoice_id; END IF;
 protected:=erp_field_private.is_field_invoice(v);
 IF TG_OP='UPDATE' AND TG_TABLE_NAME<>'sales_invoices' THEN protected:=protected OR erp_field_private.is_field_invoice(NEW.invoice_id); END IF;
 IF protected THEN
  trusted:=current_user=(SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='erp_field_private.verify_field_collection(uuid,text)'::regprocedure)
   AND current_setting('app.field_posting',true)='verified_collection'
   AND ((TG_TABLE_NAME='sales_invoices' AND TG_OP='UPDATE') OR (TG_TABLE_NAME='sales_payments' AND TG_OP='INSERT'));
  IF TG_TABLE_NAME='sales_invoices' AND TG_OP='UPDATE' THEN
   trusted:=coalesce(trusted,false) OR (current_user=(SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='erp_field_private.return_field_invoice(uuid,text,text)'::regprocedure)
     AND current_setting('app.field_posting',true)='verified_return' AND OLD.status='confirmed' AND NEW.status='cancelled');
  END IF;
  IF trusted IS DISTINCT FROM true THEN RAISE EXCEPTION 'Field invoice is controlled by dedicated workflow' USING ERRCODE='42501'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
-- Prevent generic return workflows from restocking a field invoice twice.
CREATE OR REPLACE FUNCTION erp_field_private.legacy_return_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN IF erp_field_private.is_field_invoice(NEW.invoice_id) THEN RAISE EXCEPTION 'Use dedicated field return workflow' USING ERRCODE='42501'; END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION erp_field_private.legacy_return_guard() FROM PUBLIC,anon,authenticated;
DO $$ BEGIN IF to_regclass('public.sales_returns') IS NOT NULL THEN
 DROP TRIGGER IF EXISTS field_legacy_return_guard ON public.sales_returns;
 CREATE TRIGGER field_legacy_return_guard BEFORE INSERT OR UPDATE ON public.sales_returns FOR EACH ROW EXECUTE FUNCTION erp_field_private.legacy_return_guard();
END IF; END $$;
CREATE OR REPLACE FUNCTION erp_field_private.is_field_journal(p_entry_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT EXISTS(SELECT 1 FROM public.rep_invoice_postings p JOIN public.journal_entries j ON j.id=p_entry_id WHERE p.journal_entry_id=j.id OR (j.reference_type='sales_payment' AND p.payment_id=j.reference_id))
 OR EXISTS(SELECT 1 FROM erp_field_private.invoice_returns r WHERE p_entry_id IN (r.reversal_journal_id,r.refund_journal_id)) $$;

CREATE OR REPLACE FUNCTION erp_field_private.day_close_values(p_emp uuid,p_day date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE lo timestamptz:=p_day::timestamp AT TIME ZONE 'Asia/Qatar'; hi timestamptz:=(p_day+1)::timestamp AT TIME ZONE 'Asia/Qatar';
BEGIN
 RETURN jsonb_build_object(
 'gross',(SELECT coalesce(sum(total_amount),0) FROM public.rep_invoice_postings WHERE employee_id=p_emp AND created_at>=lo AND created_at<hi),
 'returns',(SELECT coalesce(sum(amount),0) FROM erp_field_private.invoice_returns WHERE employee_id=p_emp AND returned_at>=lo AND returned_at<hi),
 'collections',(SELECT coalesce(sum(total_amount),0) FROM public.rep_invoice_postings WHERE employee_id=p_emp AND verified_at>=lo AND verified_at<hi),
 'refunds',(SELECT coalesce(sum(refund_amount),0) FROM erp_field_private.invoice_returns WHERE employee_id=p_emp AND returned_at>=lo AND returned_at<hi),
 'cash',(SELECT coalesce(sum(total_amount),0) FROM public.rep_invoice_postings WHERE employee_id=p_emp AND method='cash' AND verified_at>=lo AND verified_at<hi),
 'cash_refunds',(SELECT coalesce(sum(refund_amount),0) FROM erp_field_private.invoice_returns WHERE employee_id=p_emp AND refund_method='cash' AND returned_at>=lo AND returned_at<hi),
 'pending',(SELECT count(*) FROM public.rep_invoice_postings p WHERE p.employee_id=p_emp AND p.created_at>=lo AND p.created_at<hi AND p.payment_id IS NULL AND NOT EXISTS(SELECT 1 FROM erp_field_private.invoice_returns r WHERE r.invoice_id=p.invoice_id)));
END $$;
REVOKE ALL ON FUNCTION erp_field_private.day_close_values(uuid,date) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION erp_field_private.submit_day_close(p_day date,p_declared_cash numeric,p_notes text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE a uuid; vals jsonb; c public.daily_closings%ROWTYPE; k uuid;
BEGIN
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT erp_field_private.has_role(ARRAY['sales_rep']) THEN RAISE EXCEPTION 'Representative required' USING ERRCODE='42501'; END IF;
 IF p_day IS NULL OR p_day>(now() AT TIME ZONE 'Asia/Qatar')::date OR p_declared_cash IS NULL OR p_declared_cash::text IN ('NaN','Infinity','-Infinity') OR p_declared_cash<>round(p_declared_cash,2) THEN RAISE EXCEPTION 'Invalid close date or counted cash' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(a::text||':'||p_day::text,2));
 IF EXISTS(SELECT 1 FROM public.rep_work_sessions WHERE employee_id=a AND status='active') THEN RAISE EXCEPTION 'End active work session first' USING ERRCODE='22023'; END IF;
 SELECT * INTO c FROM public.daily_closings WHERE employee_id=a AND closing_date=p_day AND field_reconciled FOR UPDATE;
 IF FOUND AND c.status='approved' THEN RAISE EXCEPTION 'Close already approved' USING ERRCODE='22023'; END IF;
 vals:=erp_field_private.day_close_values(a,p_day);
 IF (vals->>'pending')::integer>0 THEN RAISE EXCEPTION 'Verify or return all invoices for this day first' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.rep_work_sessions WHERE employee_id=a AND (start_time AT TIME ZONE 'Asia/Qatar')::date=p_day)
 AND (vals->>'gross')::numeric=0 AND (vals->>'returns')::numeric=0 AND (vals->>'collections')::numeric=0 THEN RAISE EXCEPTION 'No activity for selected date' USING ERRCODE='22023'; END IF;
 IF c.id IS NULL THEN
  INSERT INTO public.daily_closings(employee_id,closing_date,status,total_sales,total_collections,notes,field_reconciled,gross_sales,returns_amount,refunds_amount,cash_collected,cash_refunded,declared_cash,submitted_by)
  VALUES(a,p_day,'submitted',(vals->>'gross')::numeric-(vals->>'returns')::numeric,(vals->>'collections')::numeric-(vals->>'refunds')::numeric,p_notes,true,(vals->>'gross')::numeric,(vals->>'returns')::numeric,(vals->>'refunds')::numeric,(vals->>'cash')::numeric,(vals->>'cash_refunds')::numeric,p_declared_cash,a) RETURNING id INTO k;
 ELSE
  k:=c.id;
  IF c.declared_cash IS NOT DISTINCT FROM p_declared_cash AND c.notes IS NOT DISTINCT FROM p_notes THEN RETURN k; END IF;
  UPDATE public.daily_closings SET declared_cash=p_declared_cash,notes=p_notes WHERE id=k;
 END IF;
 INSERT INTO erp_field_private.close_audit(closing_id,actor,action,declared_cash,notes) VALUES(k,a,'submitted',p_declared_cash,p_notes);
 RETURN k;
END $$;
CREATE OR REPLACE FUNCTION erp_field_private.approve_day_close(p_close_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE a uuid; c public.daily_closings%ROWTYPE;
BEGIN
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT erp_field_private.has_role(ARRAY['owner','admin']) THEN RAISE EXCEPTION 'Management required' USING ERRCODE='42501'; END IF;
 SELECT * INTO c FROM public.daily_closings WHERE id=p_close_id AND field_reconciled FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Close not found' USING ERRCODE='22023'; END IF;
 IF c.status='approved' THEN RETURN; END IF;
 IF c.status<>'submitted' OR c.declared_cash IS NULL OR c.declared_cash<>c.cash_collected-c.cash_refunded THEN RAISE EXCEPTION 'Cash discrepancy must be reconciled before approval' USING ERRCODE='22023'; END IF;
 UPDATE public.daily_closings SET status='approved',approved_by=a,approved_at=now() WHERE id=c.id;
 INSERT INTO erp_field_private.close_audit(closing_id,actor,action,declared_cash) VALUES(c.id,a,'approved',c.declared_cash);
END $$;

CREATE OR REPLACE FUNCTION erp_field_private.field_close_preview(p_day date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$ BEGIN
 IF erp_field_private.actor_id() IS NULL OR NOT erp_field_private.has_role(ARRAY['sales_rep']) THEN RAISE EXCEPTION 'Representative required' USING ERRCODE='42501'; END IF;
 RETURN erp_field_private.day_close_values(erp_field_private.actor_id(),p_day);
END $$;
REVOKE ALL ON FUNCTION erp_field_private.return_field_invoice(uuid,text,text),erp_field_private.submit_day_close(date,numeric,text),erp_field_private.approve_day_close(uuid),erp_field_private.field_close_preview(date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION erp_field_private.return_field_invoice(uuid,text,text),erp_field_private.submit_day_close(date,numeric,text),erp_field_private.approve_day_close(uuid),erp_field_private.field_close_preview(date) TO authenticated;
CREATE OR REPLACE FUNCTION public.return_field_invoice(p_invoice_id uuid,p_reason text,p_refund_reference text DEFAULT NULL)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT erp_field_private.return_field_invoice(p_invoice_id,p_reason,p_refund_reference) $$;
CREATE OR REPLACE FUNCTION public.submit_field_day_close(p_day date,p_declared_cash numeric,p_notes text DEFAULT NULL)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT erp_field_private.submit_day_close(p_day,p_declared_cash,p_notes) $$;
CREATE OR REPLACE FUNCTION public.approve_field_day_close(p_close_id uuid)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT erp_field_private.approve_day_close(p_close_id) $$;
CREATE OR REPLACE FUNCTION public.erp_field_close_preview(p_day date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT erp_field_private.field_close_preview(p_day) $$;
REVOKE ALL ON FUNCTION public.return_field_invoice(uuid,text,text),public.submit_field_day_close(date,numeric,text),public.approve_field_day_close(uuid),public.erp_field_close_preview(date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.return_field_invoice(uuid,text,text),public.submit_field_day_close(date,numeric,text),public.approve_field_day_close(uuid),public.erp_field_close_preview(date) TO authenticated;
CREATE OR REPLACE FUNCTION erp_field_private.field_management(p_employee_id uuid DEFAULT NULL,p_offset integer DEFAULT 0,p_pending_only boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF erp_field_private.actor_id() IS NULL OR NOT erp_field_private.has_role(ARRAY['owner','admin']) THEN RAISE EXCEPTION 'Management access required' USING ERRCODE='42501'; END IF;
 IF p_offset IS NULL OR p_offset<0 OR p_offset>1000000 THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object(
 'can_set_rates',erp_field_private.has_role(ARRAY['owner']),
 'reps',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'name',e.full_name) ORDER BY e.full_name) FROM public.employees e
 WHERE e.status='active' AND EXISTS(SELECT 1 FROM public.employee_roles er JOIN public.roles r ON r.id=er.role_id WHERE er.employee_id=e.id AND r.name='sales_rep')),'[]'::jsonb),
 'rates',coalesce((SELECT jsonb_agg(jsonb_build_object('variant_id',c.variant_id,'sku',v.sku,'rate_pct',c.rate_pct) ORDER BY v.sku)
 FROM public.rep_product_commission_rates c JOIN public.product_variants v ON v.id=c.variant_id WHERE c.employee_id=p_employee_id),'[]'::jsonb),
 'count',(SELECT count(*) FROM public.rep_invoice_postings p WHERE (p_employee_id IS NULL OR p.employee_id=p_employee_id) AND (NOT p_pending_only OR (p.payment_id IS NULL AND NOT EXISTS(SELECT 1 FROM erp_field_private.invoice_returns r WHERE r.invoice_id=p.invoice_id)))),
 'collections',coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.created_at DESC,q.invoice_id) FROM
 (SELECT p.invoice_id,i.invoice_number,i.customer_name,e.full_name AS rep_name,p.total_amount,p.method,p.payment_reference,p.payment_id IS NOT NULL AS paid,p.created_at,p.verified_at,(r.id IS NOT NULL) AS returned,r.refund_reference
 FROM public.rep_invoice_postings p JOIN public.sales_invoices i ON i.id=p.invoice_id JOIN public.employees e ON e.id=p.employee_id LEFT JOIN erp_field_private.invoice_returns r ON r.invoice_id=p.invoice_id
 WHERE (p_employee_id IS NULL OR p.employee_id=p_employee_id) AND (NOT p_pending_only OR (p.payment_id IS NULL AND NOT EXISTS(SELECT 1 FROM erp_field_private.invoice_returns r WHERE r.invoice_id=p.invoice_id)))
 ORDER BY p.created_at DESC,p.invoice_id LIMIT 50 OFFSET p_offset) q),'[]'::jsonb));
END $$;
CREATE OR REPLACE FUNCTION erp_field_private.field_sales_summary(p_own_only boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE a uuid; manager boolean; lo timestamptz; hi timestamptz; month_lo timestamptz; month_hi timestamptz; today date; rate numeric; total_value numeric; custody_value numeric;
BEGIN
 a:=erp_field_private.actor_id(); manager:=NOT coalesce(p_own_only,false) AND erp_field_private.has_role(ARRAY['owner','admin']);
 IF a IS NULL OR NOT (manager OR erp_field_private.has_role(ARRAY['sales_rep'])) THEN RAISE EXCEPTION 'Field sales access required' USING ERRCODE='42501'; END IF;
 today:=(now() AT TIME ZONE 'Asia/Qatar')::date;
 lo:=today::timestamp AT TIME ZONE 'Asia/Qatar'; hi:=(today+1)::timestamp AT TIME ZONE 'Asia/Qatar';
 month_lo:=date_trunc('month',today::timestamp) AT TIME ZONE 'Asia/Qatar';
 month_hi:=(date_trunc('month',today::timestamp)+interval '1 month') AT TIME ZONE 'Asia/Qatar';
 IF manager THEN
 SELECT usd_to_qar_rate INTO STRICT rate FROM public.company_settings WHERE singleton_guard;
 -- Unknown nonzero cost is not silently valued as zero.
 IF rate>0 AND NOT EXISTS(SELECT 1 FROM public.rep_stock_custody WHERE quantity_held<>0 AND average_cost_usd IS NULL)
 AND NOT EXISTS(SELECT 1 FROM public.inventory WHERE quantity_on_hand<>0 AND average_cost_usd IS NULL) THEN
 SELECT coalesce(sum(quantity_held*average_cost_usd),0)*rate INTO custody_value FROM public.rep_stock_custody;
 SELECT coalesce(sum(quantity_on_hand*average_cost_usd),0)*rate+custody_value INTO total_value FROM public.inventory;
 END IF;
 END IF;
 RETURN jsonb_build_object(
 'today_invoices',(SELECT count(*) FROM public.rep_invoice_postings p WHERE (manager OR p.employee_id=a) AND p.created_at>=lo AND p.created_at<hi),
 'today_sales',(SELECT coalesce(sum(total_amount),0) FROM public.rep_invoice_postings p WHERE (manager OR p.employee_id=a) AND p.created_at>=lo AND p.created_at<hi)-(SELECT coalesce(sum(amount),0) FROM erp_field_private.invoice_returns r WHERE (manager OR r.employee_id=a) AND returned_at>=lo AND returned_at<hi),
 'today_collections',(SELECT coalesce(sum(total_amount),0) FROM public.rep_invoice_postings p WHERE (manager OR p.employee_id=a) AND p.verified_at>=lo AND p.verified_at<hi)-(SELECT coalesce(sum(refund_amount),0) FROM erp_field_private.invoice_returns r WHERE (manager OR r.employee_id=a) AND returned_at>=lo AND returned_at<hi),
 'pending_collections',(SELECT coalesce(sum(total_amount),0) FROM public.rep_invoice_postings p WHERE (manager OR p.employee_id=a) AND p.payment_id IS NULL AND NOT EXISTS(SELECT 1 FROM erp_field_private.invoice_returns r WHERE r.invoice_id=p.invoice_id)),
 'pending_count',(SELECT count(*) FROM public.rep_invoice_postings p WHERE (manager OR p.employee_id=a) AND p.payment_id IS NULL AND NOT EXISTS(SELECT 1 FROM erp_field_private.invoice_returns r WHERE r.invoice_id=p.invoice_id)),
 'month_sales',(SELECT coalesce(sum(total_amount),0) FROM public.rep_invoice_postings p WHERE (manager OR p.employee_id=a) AND p.created_at>=month_lo AND p.created_at<month_hi)-(SELECT coalesce(sum(amount),0) FROM erp_field_private.invoice_returns r WHERE (manager OR r.employee_id=a) AND returned_at>=month_lo AND returned_at<month_hi),
 'month_commission',(SELECT coalesce(sum(commission_amount),0) FROM public.rep_invoice_postings p WHERE (manager OR p.employee_id=a) AND p.created_at>=month_lo AND p.created_at<month_hi)-(SELECT coalesce(sum(commission_reversed),0) FROM erp_field_private.invoice_returns r WHERE (manager OR r.employee_id=a) AND returned_at>=month_lo AND returned_at<month_hi),
 'inventory_value_qar',total_value,'custody_value_qar',custody_value);
END $$;


-- Capabilities intentionally not enabled on live until end-to-end release approval.
NOTIFY pgrst,'reload schema';
COMMIT;
