-- Payment evidence and finance approval; collected balances remain owned by the existing RPC.
CREATE TABLE public.invoice_payment_claims (
 id uuid PRIMARY KEY,
 invoice_id uuid NOT NULL REFERENCES public.sales_invoices(id) ON DELETE RESTRICT,
 installment_id uuid REFERENCES public.sales_invoice_installments(id) ON DELETE RESTRICT,
 amount numeric(14,2) NOT NULL CHECK(amount>0),
 currency text NOT NULL,
 payment_date date NOT NULL,
 method text NOT NULL CHECK(method IN ('bank','cash','cheque','card','other')),
 reference text, notes text, received_by text, evidence_path text,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','verified','rejected')),
 submitted_by uuid NOT NULL, submitted_at timestamptz NOT NULL DEFAULT now(),
 reviewed_by uuid, reviewed_at timestamptz, review_note text,
 payment_id uuid UNIQUE REFERENCES public.sales_invoice_payments(id) ON DELETE RESTRICT
);
CREATE INDEX invoice_payment_claims_invoice_idx ON public.invoice_payment_claims(invoice_id);
ALTER TABLE public.invoice_payment_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.invoice_payment_claims FROM anon, authenticated;
GRANT SELECT ON public.invoice_payment_claims TO authenticated;
CREATE POLICY payment_claim_read ON public.invoice_payment_claims FOR SELECT TO authenticated USING(public.is_admin_or_finance());

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('payment-evidence','payment-evidence',false,10485760,ARRAY['image/jpeg','image/png','application/pdf'])
ON CONFLICT(id) DO NOTHING;
CREATE POLICY payment_evidence_upload ON storage.objects FOR INSERT TO authenticated
WITH CHECK(bucket_id='payment-evidence' AND public.is_admin_or_finance() AND (storage.foldername(name))[1]=auth.uid()::text);
CREATE POLICY payment_evidence_read ON storage.objects FOR SELECT TO authenticated
USING(bucket_id='payment-evidence' AND public.is_admin_or_finance());

CREATE FUNCTION public.submit_invoice_payment_claim(
 p_id uuid,p_invoice_id uuid,p_amount numeric,p_payment_date date,p_method text,
 p_reference text DEFAULT NULL,p_notes text DEFAULT NULL,p_installment_id uuid DEFAULT NULL,
 p_evidence_path text DEFAULT NULL,p_received_by text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v public.sales_invoices%ROWTYPE; old_claim public.invoice_payment_claims%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin_or_finance() THEN RAISE EXCEPTION 'Access denied'; END IF;
 SELECT * INTO v FROM public.sales_invoices WHERE id=p_invoice_id FOR UPDATE;
 IF NOT FOUND OR v.status NOT IN ('issued','partially_paid') THEN RAISE EXCEPTION 'Invoice must be issued and outstanding'; END IF;
 SELECT * INTO old_claim FROM public.invoice_payment_claims WHERE id=p_id;
 IF FOUND THEN
   IF old_claim.invoice_id<>p_invoice_id OR old_claim.submitted_by<>auth.uid() OR old_claim.amount<>p_amount THEN RAISE EXCEPTION 'Payment intent conflict'; END IF;
   RETURN p_id;
 END IF;
 IF p_amount IS NULL OR p_amount<=0 OR p_amount<>round(p_amount,2) OR p_amount>v.total_amount-v.amount_paid THEN RAISE EXCEPTION 'Invalid payment amount'; END IF;
 IF p_payment_date IS NULL OR p_payment_date>(now() AT TIME ZONE 'Asia/Qatar')::date THEN RAISE EXCEPTION 'Invalid payment date'; END IF;
 IF p_installment_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.sales_invoice_installments WHERE id=p_installment_id AND invoice_id=v.id AND status NOT IN ('paid','cancelled')) THEN RAISE EXCEPTION 'Invalid installment'; END IF;
 IF p_method='cash' THEN
   IF nullif(trim(p_received_by),'') IS NULL THEN RAISE EXCEPTION 'Cash recipient is required'; END IF;
 ELSE
   IF nullif(trim(p_reference),'') IS NULL OR p_evidence_path IS NULL THEN RAISE EXCEPTION 'Reference and evidence required'; END IF;
 END IF;
 IF p_evidence_path IS NOT NULL AND (split_part(p_evidence_path,'/',1)<>auth.uid()::text OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='payment-evidence' AND name=p_evidence_path)) THEN RAISE EXCEPTION 'Evidence not found'; END IF;
 INSERT INTO public.invoice_payment_claims(id,invoice_id,installment_id,amount,currency,payment_date,method,reference,notes,received_by,evidence_path,submitted_by)
 VALUES(p_id,v.id,p_installment_id,p_amount,v.currency,p_payment_date,p_method,nullif(trim(p_reference),''),p_notes,p_received_by,p_evidence_path,auth.uid());
 RETURN p_id;
END $$;

-- Close direct client access to the old posting RPC; approval invokes it as owner.
REVOKE EXECUTE ON FUNCTION public.record_invoice_payment(uuid,numeric,date,uuid,text,text,text,text,text) FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.review_invoice_payment_claim(p_id uuid,p_approve boolean,p_note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public.invoice_payment_claims%ROWTYPE; r json; result_id uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin_or_finance() THEN RAISE EXCEPTION 'Access denied'; END IF;
 SELECT * INTO c FROM public.invoice_payment_claims WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Payment claim not found'; END IF;
 IF c.status='verified' AND p_approve THEN RETURN c.payment_id; END IF;
 IF c.status<>'pending' THEN RAISE EXCEPTION 'Already reviewed'; END IF;
 IF p_approve IS TRUE THEN
   r:=public.record_invoice_payment(c.invoice_id,c.amount,c.payment_date,c.installment_id,c.currency,c.method,c.reference,c.notes,c.id::text);
   result_id:=(r->>'payment_id')::uuid;
   IF result_id IS NULL THEN RAISE EXCEPTION 'Payment posting failed'; END IF;
 ELSE
   IF nullif(trim(p_note),'') IS NULL THEN RAISE EXCEPTION 'Rejection reason required'; END IF;
 END IF;
 UPDATE public.invoice_payment_claims SET status=CASE WHEN p_approve THEN 'verified' ELSE 'rejected' END,reviewed_by=auth.uid(),reviewed_at=now(),review_note=p_note,payment_id=result_id WHERE id=p_id;
 INSERT INTO public.activity_log(action,entity_type,entity_id,description,metadata)
 VALUES('payment_claim_review','invoice_payment_claim',p_id::text,CASE WHEN p_approve THEN 'Payment verified' ELSE 'Payment rejected' END,jsonb_build_object('invoice_id',c.invoice_id,'payment_id',result_id,'note',p_note));
 RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION public.submit_invoice_payment_claim(uuid,uuid,numeric,date,text,text,text,uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.submit_invoice_payment_claim(uuid,uuid,numeric,date,text,text,text,uuid,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.review_invoice_payment_claim(uuid,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.review_invoice_payment_claim(uuid,boolean,text) TO authenticated;
