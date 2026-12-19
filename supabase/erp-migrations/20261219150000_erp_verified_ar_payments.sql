-- Standard AR collection: owner-approved existing Cash/Bank/Customer AR account mapping.
-- Nothing is posted before verification; supplier and field workflows stay separate.
ALTER TABLE public.payment_submissions ADD COLUMN IF NOT EXISTS request_id uuid, ADD COLUMN IF NOT EXISTS payment_rail text, ADD COLUMN IF NOT EXISTS bank_name text, ADD COLUMN IF NOT EXISTS cheque_date date;
ALTER TABLE public.sales_payments ADD COLUMN IF NOT EXISTS payment_rail text, ADD COLUMN IF NOT EXISTS bank_name text, ADD COLUMN IF NOT EXISTS cheque_date date;
CREATE UNIQUE INDEX IF NOT EXISTS ar_receipt_request_uq ON public.payment_submissions(request_id) WHERE request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ar_receipt_reference_uq ON public.payment_submissions(method,(CASE WHEN method='cheque' THEN lower(btrim(coalesce(bank_name,''))) ELSE '' END),lower(btrim(bank_reference))) WHERE request_id IS NOT NULL AND method<>'cash' AND status IN ('pending','verified','approved');

CREATE FUNCTION erp_field_private.submit_sales_payment(p_request_id uuid,p_invoice_id uuid,p_amount numeric,p_method public.payment_method,p_payment_date date,p_reference text,p_bank_name text,p_cheque_date date,p_rail text,p_notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE a uuid; inv public.sales_invoices%ROWTYPE; old public.payment_submissions%ROWTYPE; id_out uuid; seq bigint; pending numeric;
BEGIN
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT public.erp_has_permission('sales','create') THEN RAISE EXCEPTION 'Sales create permission required' USING ERRCODE='42501'; END IF;
 p_reference:=nullif(btrim(p_reference),'');p_bank_name:=nullif(btrim(p_bank_name),'');p_notes:=nullif(btrim(p_notes),'');
 IF p_request_id IS NULL OR p_invoice_id IS NULL OR p_amount IS NULL OR p_amount<=0 OR p_amount>99999999999 OR p_amount<>round(p_amount,2) OR p_method IS NULL OR p_method NOT IN ('cash','bank_transfer','cheque','pos') OR p_payment_date IS NULL OR p_payment_date>(now() AT TIME ZONE 'Asia/Qatar')::date OR p_rail IS NULL OR p_rail NOT IN ('standard','fawran') OR (p_rail='fawran' AND p_method<>'bank_transfer') OR length(coalesce(p_reference,''))>160 OR length(coalesce(p_bank_name,''))>160 OR length(coalesce(p_notes,''))>2000 THEN RAISE EXCEPTION 'Invalid receipt details' USING ERRCODE='22023'; END IF;
 IF (p_method<>'cash' AND p_reference IS NULL) OR (p_method='cheque' AND (p_bank_name IS NULL OR p_cheque_date IS NULL OR p_cheque_date>p_payment_date)) OR (p_method='bank_transfer' AND p_rail='standard' AND p_bank_name IS NULL) OR (p_method<>'cheque' AND p_cheque_date IS NOT NULL) THEN RAISE EXCEPTION 'Required payment details missing or cheque not yet collected' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('receipt:'||p_request_id::text,0));
 SELECT * INTO old FROM public.payment_submissions WHERE request_id=p_request_id;
 IF FOUND THEN
  IF old.submitted_by IS DISTINCT FROM a OR old.invoice_id IS DISTINCT FROM p_invoice_id OR old.amount IS DISTINCT FROM p_amount OR old.method IS DISTINCT FROM p_method OR old.payment_date IS DISTINCT FROM p_payment_date OR old.bank_reference IS DISTINCT FROM p_reference OR old.bank_name IS DISTINCT FROM p_bank_name OR old.cheque_date IS DISTINCT FROM p_cheque_date OR old.payment_rail IS DISTINCT FROM p_rail OR old.notes IS DISTINCT FROM p_notes THEN RAISE EXCEPTION 'Used request ID with different receipt details' USING ERRCODE='22023'; END IF;
  RETURN old.id;
 END IF;
 SELECT * INTO inv FROM public.sales_invoices WHERE id=p_invoice_id FOR UPDATE;
 IF NOT FOUND OR inv.status<>'confirmed' OR inv.invoice_number LIKE 'FIELD-%' OR inv.is_test OR inv.currency::text<>'QAR' OR p_payment_date<inv.issue_date THEN RAISE EXCEPTION 'Only confirmed standard QAR invoices can receive a payment' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.journal_entries WHERE reference_type='sales_invoice' AND reference_id=inv.id AND status='posted') THEN RAISE EXCEPTION 'Invoice has not been posted to accounting' USING ERRCODE='22023'; END IF;
 SELECT coalesce(sum(amount),0) INTO pending FROM public.payment_submissions WHERE invoice_id=inv.id AND status IN ('pending','verified');
 IF p_amount>inv.total_amount-inv.amount_paid-pending THEN RAISE EXCEPTION 'Amount exceeds outstanding balance after pending submissions' USING ERRCODE='22023'; END IF;
 seq:=nextval('public.payment_submission_seq');
 INSERT INTO public.payment_submissions(reference_number,invoice_id,amount,currency,exchange_rate,method,payment_date,bank_reference,bank_name,cheque_date,payment_rail,notes,submitted_by,request_id)
 VALUES('PAY-SUB-'||to_char((now() AT TIME ZONE 'Asia/Qatar'),'YYYY')||'-'||lpad(seq::text,greatest(length(seq::text),5),'0'),inv.id,p_amount,'QAR',1,p_method,p_payment_date,p_reference,p_bank_name,p_cheque_date,p_rail,p_notes,a,p_request_id) RETURNING id INTO id_out;
 RETURN id_out;
END $$;
CREATE FUNCTION public.submit_erp_sales_payment(p_request_id uuid,p_invoice_id uuid,p_amount numeric,p_method public.payment_method,p_payment_date date,p_reference text,p_bank_name text,p_cheque_date date,p_rail text,p_notes text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$SELECT erp_field_private.submit_sales_payment(p_request_id,p_invoice_id,p_amount,p_method,p_payment_date,p_reference,p_bank_name,p_cheque_date,p_rail,p_notes)$$;
CREATE FUNCTION erp_field_private.reject_sales_payment(p_submission_id uuid,p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE a uuid;
BEGIN
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT public.erp_has_permission('finance','edit') THEN RAISE EXCEPTION 'Finance edit permission required' USING ERRCODE='42501'; END IF;
 IF nullif(btrim(p_reason),'') IS NULL OR length(p_reason)>1000 THEN RAISE EXCEPTION 'Rejection reason required' USING ERRCODE='22023'; END IF;
 UPDATE public.payment_submissions SET status='rejected',rejection_reason=btrim(p_reason) WHERE id=p_submission_id AND invoice_id IS NOT NULL AND status IN ('pending','verified') AND posted_payment_id IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Only unposted receipt requests can be rejected' USING ERRCODE='22023'; END IF;
END $$;
CREATE FUNCTION public.reject_erp_sales_payment(p_submission_id uuid,p_reason text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$SELECT erp_field_private.reject_sales_payment(p_submission_id,p_reason)$$;
REVOKE ALL ON FUNCTION erp_field_private.submit_sales_payment(uuid,uuid,numeric,public.payment_method,date,text,text,date,text,text),public.submit_erp_sales_payment(uuid,uuid,numeric,public.payment_method,date,text,text,date,text,text),erp_field_private.reject_sales_payment(uuid,text),public.reject_erp_sales_payment(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION erp_field_private.submit_sales_payment(uuid,uuid,numeric,public.payment_method,date,text,text,date,text,text),public.submit_erp_sales_payment(uuid,uuid,numeric,public.payment_method,date,text,text,date,text,text),erp_field_private.reject_sales_payment(uuid,text),public.reject_erp_sales_payment(uuid,text) TO authenticated;

-- AR rows are governed by authorized functions, not direct REST writes.
CREATE FUNCTION public.guard_ar_receipt_workflow() RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE privileged boolean:=current_user=(SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='public.approve_payment_submission(uuid)'::regprocedure); ar boolean;
BEGIN
 IF TG_TABLE_NAME='sales_payments' THEN
   IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Posted payments require a reversal' USING ERRCODE='42501'; END IF;
   IF NOT privileged THEN RAISE EXCEPTION 'Use verified payment workflow' USING ERRCODE='42501';END IF;
 ELSE
   IF TG_OP='INSERT' THEN ar:=NEW.invoice_id IS NOT NULL; ELSIF TG_OP='DELETE' THEN ar:=OLD.invoice_id IS NOT NULL; ELSE ar:=OLD.invoice_id IS NOT NULL OR NEW.invoice_id IS NOT NULL; END IF;
   IF ar AND (NOT privileged OR TG_OP='DELETE') THEN RAISE EXCEPTION 'Use receipt workflow' USING ERRCODE='42501'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;END IF;RETURN NEW;
END $$;
CREATE TRIGGER ar_receipt_workflow_guard BEFORE INSERT OR UPDATE OR DELETE ON public.payment_submissions FOR EACH ROW EXECUTE FUNCTION public.guard_ar_receipt_workflow();
CREATE TRIGGER ar_payment_workflow_guard BEFORE INSERT OR UPDATE OR DELETE ON public.sales_payments FOR EACH ROW EXECUTE FUNCTION public.guard_ar_receipt_workflow();

CREATE OR REPLACE FUNCTION public.record_payment(p_idempotency_key text,p_invoice_id uuid,p_amount numeric,p_method public.payment_method,p_payment_date date DEFAULT CURRENT_DATE,p_reference text DEFAULT NULL,p_evidence_url text DEFAULT NULL,p_notes text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE a uuid; s public.payment_submissions%ROWTYPE; inv public.sales_invoices%ROWTYPE; pay uuid; je uuid; debit_id uuid; credit_id uuid;
BEGIN
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT public.erp_has_permission('finance','approve') OR NOT public.erp_has_permission('finance','create') THEN RAISE EXCEPTION 'Finance approval and create required' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM public.payment_submissions WHERE 'sub-'||id::text=p_idempotency_key AND invoice_id=p_invoice_id FOR UPDATE;
 IF NOT FOUND OR s.request_id IS NULL OR s.status NOT IN ('verified','approved') OR s.verified_by IS NULL OR s.verified_at IS NULL OR s.amount IS DISTINCT FROM p_amount OR s.method IS DISTINCT FROM p_method OR s.payment_date IS DISTINCT FROM p_payment_date OR s.bank_reference IS DISTINCT FROM p_reference OR s.notes IS DISTINCT FROM p_notes OR s.evidence_url IS DISTINCT FROM p_evidence_url THEN RAISE EXCEPTION 'Verified standard receipt required' USING ERRCODE='22023'; END IF;
 IF s.status='approved' AND s.posted_payment_id IS NOT NULL THEN RETURN s.posted_payment_id; END IF;
 SELECT * INTO inv FROM public.sales_invoices WHERE id=p_invoice_id FOR UPDATE;
 IF NOT FOUND OR inv.status<>'confirmed' OR inv.invoice_number LIKE 'FIELD-%' OR inv.is_test OR inv.currency::text<>'QAR' OR s.currency::text<>'QAR' OR s.exchange_rate<>1 OR p_amount<=0 OR p_amount>inv.total_amount-inv.amount_paid OR p_amount<>round(p_amount,2) OR p_payment_date<inv.issue_date OR p_payment_date>(now() AT TIME ZONE 'Asia/Qatar')::date THEN RAISE EXCEPTION 'Invalid invoice or receipt balance' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.journal_entries WHERE reference_type='sales_invoice' AND reference_id=inv.id AND status='posted') THEN RAISE EXCEPTION 'Invoice is not posted' USING ERRCODE='22023'; END IF;
 IF p_method NOT IN ('cash','bank_transfer','cheque','pos') OR (p_method='cheque' AND (s.cheque_date IS NULL OR s.cheque_date>p_payment_date OR p_payment_date>(s.verified_at AT TIME ZONE 'Asia/Qatar')::date)) THEN RAISE EXCEPTION 'Cheque must have actually cleared before verification' USING ERRCODE='22023'; END IF;
 debit_id:=erp_field_private.account(CASE WHEN p_method='cash' THEN '1000' ELSE '1100' END,'asset');
 credit_id:=erp_field_private.account('1200','asset');
 IF debit_id IS NULL OR credit_id IS NULL OR debit_id=credit_id THEN RAISE EXCEPTION 'Required cash/bank/receivables account unavailable'; END IF;
 INSERT INTO public.sales_payments(idempotency_key,invoice_id,amount,currency,method,payment_date,reference,evidence_url,notes,posted_by,payment_rail,bank_name,cheque_date)
 VALUES(p_idempotency_key,p_invoice_id,p_amount,'QAR',p_method,p_payment_date,p_reference,p_evidence_url,p_notes,a,s.payment_rail,s.bank_name,s.cheque_date) RETURNING id INTO pay;
 INSERT INTO public.journal_entries(entry_number,entry_date,description,reference_type,reference_id,status,posted_by)
 VALUES('JE-PAY-'||pay::text,p_payment_date,'Verified standard sales collection','sales_payment',pay,'draft',a) RETURNING id INTO je;
 INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount) VALUES(je,debit_id,p_amount,0),(je,credit_id,0,p_amount);
 UPDATE public.journal_entries SET status='posted',total_debit=p_amount,total_credit=p_amount,posted_at=now() WHERE id=je;
 PERFORM set_config('app.bypass_financial_guard','true',true);
 UPDATE public.sales_invoices SET amount_paid=amount_paid+p_amount WHERE id=inv.id;
 PERFORM set_config('app.bypass_financial_guard','false',true);
 UPDATE public.payment_submissions SET status='approved',approved_by=a,approved_at=now(),posted_payment_id=pay WHERE id=s.id;
 RETURN pay;
END $$;
-- Only the existing approval function calls record_payment. No public direct posting path.
REVOKE ALL ON FUNCTION public.record_payment(text,uuid,numeric,public.payment_method,date,text,text,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.approve_payment_submission(p_submission_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE s public.payment_submissions%ROWTYPE; pay uuid; a uuid;
BEGIN
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT public.erp_has_permission('finance','approve') THEN RAISE EXCEPTION 'Finance approval required' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM public.payment_submissions WHERE id=p_submission_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Submission not found'; END IF;
 IF s.invoice_id IS NOT NULL THEN
  IF NOT public.erp_has_permission('finance','create') THEN RAISE EXCEPTION 'Finance create required' USING ERRCODE='42501';END IF;
  IF s.status='approved' AND s.posted_payment_id IS NOT NULL THEN RETURN s.posted_payment_id;END IF;
  IF s.status<>'verified' OR s.request_id IS NULL THEN RAISE EXCEPTION 'Verified standard receipt required' USING ERRCODE='22023';END IF;
  RETURN public.record_payment('sub-'||s.id::text,s.invoice_id,s.amount,s.method,s.payment_date,s.bank_reference,s.evidence_url,s.notes);
 ELSIF s.si_id IS NOT NULL THEN
  IF s.status='approved' AND s.posted_supplier_payment_id IS NOT NULL THEN RETURN s.posted_supplier_payment_id; END IF;
  IF s.status<>'verified' THEN RAISE EXCEPTION 'Submission is not verified'; END IF;
  pay:=public.record_supplier_payment('sub-'||s.id::text,s.si_id,s.amount,s.currency,s.exchange_rate,s.method,s.payment_date,s.bank_reference,s.evidence_url,s.notes);
  UPDATE public.payment_submissions SET status='approved',approved_by=a,approved_at=now(),posted_supplier_payment_id=pay WHERE id=s.id;
  RETURN pay;
 END IF;
 RAISE EXCEPTION 'Submission has no invoice';
END $$;
CREATE OR REPLACE FUNCTION public.verify_payment_submission(p_submission_id uuid,p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE s public.payment_submissions%ROWTYPE; a uuid;
BEGIN
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT public.erp_has_permission('finance','edit') THEN RAISE EXCEPTION 'Finance edit required' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM public.payment_submissions WHERE id=p_submission_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Submission not found';END IF;
 IF s.status='verified' THEN RETURN;END IF;
 IF s.status<>'pending' THEN RAISE EXCEPTION 'Submission is not pending';END IF;
 IF s.invoice_id IS NOT NULL AND (s.request_id IS NULL OR s.payment_date>(now() AT TIME ZONE 'Asia/Qatar')::date OR (s.method='cheque' AND (s.cheque_date IS NULL OR s.cheque_date>s.payment_date))) THEN RAISE EXCEPTION 'Receipt must be valid and cheque cleared before verification'; END IF;
 UPDATE public.payment_submissions SET status='verified',verified_by=a,verified_at=now(),verification_note=p_note WHERE id=s.id;
END $$;
REVOKE ALL ON FUNCTION public.approve_payment_submission(uuid),public.verify_payment_submission(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.approve_payment_submission(uuid),public.verify_payment_submission(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_payment(p_amount numeric, p_method payment_method, p_invoice_id uuid DEFAULT NULL::uuid, p_si_id uuid DEFAULT NULL::uuid, p_currency currency_code DEFAULT 'QAR'::currency_code, p_exchange_rate numeric DEFAULT 1.0, p_payment_date date DEFAULT CURRENT_DATE, p_bank_reference text DEFAULT NULL::text, p_evidence_url text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO pg_catalog,public,pg_temp
AS $function$
DECLARE
  v_sub_id  uuid;
  v_ref     text;
  v_seq     bigint;
BEGIN
  IF p_invoice_id IS NULL AND p_si_id IS NULL THEN
    RAISE EXCEPTION 'Either invoice_id or si_id must be provided';
  END IF;
  IF p_invoice_id IS NOT NULL AND p_si_id IS NOT NULL THEN
    RAISE EXCEPTION 'Only one of invoice_id or si_id may be provided';
  END IF;

  IF p_invoice_id IS NOT NULL THEN RAISE EXCEPTION 'Use submit_erp_sales_payment for customer receipts'; END IF;
  IF p_si_id IS NOT NULL AND NOT erp_has_permission('procurement', 'create') THEN
    RAISE EXCEPTION 'Permission denied: procurement.create required';
  END IF;

  SELECT nextval('payment_submission_seq') INTO v_seq;
  v_ref := 'PAY-SUB-' || to_char(CURRENT_DATE, 'YYYY') || '-' || lpad(v_seq::text, 5, '0');

  INSERT INTO payment_submissions (
    reference_number, invoice_id, si_id,
    amount, currency, exchange_rate, method,
    payment_date, bank_reference, evidence_url, notes,
    submitted_by
  ) VALUES (
    v_ref, p_invoice_id, p_si_id,
    p_amount, p_currency, p_exchange_rate, p_method,
    p_payment_date, p_bank_reference, p_evidence_url, p_notes,
    erp_my_employee()
  ) RETURNING id INTO v_sub_id;

  RETURN v_sub_id;
END;
$function$
;

-- Existing journal guard also protects posted sales payment journals and lines.
CREATE OR REPLACE FUNCTION public.guard_posted_sales_journal() RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE h public.journal_entries%ROWTYPE; k uuid;
BEGIN
 IF TG_TABLE_NAME='journal_entries' THEN
   IF OLD.reference_type IN ('sales_invoice','sales_payment') AND OLD.status='posted' THEN RAISE EXCEPTION 'Posted sales journal requires a reversal'; END IF;
 ELSE
   IF TG_OP='UPDATE' AND OLD.entry_id<>NEW.entry_id THEN RAISE EXCEPTION 'Journal line cannot be reparented'; END IF;
   k:=CASE WHEN TG_OP='INSERT' THEN NEW.entry_id ELSE OLD.entry_id END;
   SELECT * INTO h FROM public.journal_entries WHERE id=k FOR UPDATE;
   IF FOUND AND h.reference_type IN ('sales_invoice','sales_payment') AND h.status='posted' THEN RAISE EXCEPTION 'Posted sales journal lines are immutable'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
