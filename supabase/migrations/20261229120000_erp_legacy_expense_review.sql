-- No historical rows are modified during migration.
CREATE TABLE public.erp_legacy_expense_review (
  expense_id uuid PRIMARY KEY REFERENCES public.expenses(id),
  reviewed_by uuid NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  original_record jsonb NOT NULL,
  review_note text NOT NULL,
  journal_id uuid NOT NULL REFERENCES public.journal_entries(id)
);
ALTER TABLE public.erp_legacy_expense_review ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.erp_legacy_expense_review FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.erp_review_legacy_expense(
 p_id uuid,p_category_id uuid,p_account_id uuid,p_method public.payment_method,
 p_description text,p_reference text,p_review_note text,p_confirm boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE e public.expenses%ROWTYPE; actor uuid:=public.erp_my_employee(); j uuid;
BEGIN
 IF auth.uid() IS NULL OR actor IS NULL OR public.erp_has_permission('finance','approve') IS NOT TRUE
 THEN RAISE EXCEPTION 'EXPENSE_APPROVE_FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT e FROM public.expenses WHERE id=p_id FOR UPDATE;
 SELECT journal_id INTO j FROM public.erp_legacy_expense_review WHERE expense_id=p_id;
 IF FOUND THEN RETURN j; END IF;
 IF e.paid_workflow OR e.status NOT IN ('approved','pending') OR e.journal_entry_id IS NOT NULL
 OR EXISTS(SELECT 1 FROM public.journal_entries WHERE reference_type='expense' AND reference_id=p_id)
 THEN RAISE EXCEPTION 'EXPENSE_ALREADY_LINKED'; END IF;
 IF p_confirm IS NOT TRUE OR nullif(btrim(p_review_note),'') IS NULL
 OR nullif(btrim(p_description),'') IS NULL OR e.receipt_object_path IS NULL
 OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='erp-expense-receipts' AND name=e.receipt_object_path)
 THEN RAISE EXCEPTION 'EXPENSE_REVIEW_EVIDENCE_REQUIRED'; END IF;
 IF e.amount IS NULL OR e.amount<=0 OR e.exchange_rate IS NULL OR e.exchange_rate<=0
 OR e.amount_qar IS NULL OR e.amount_qar<>round(e.amount*e.exchange_rate,3)
 OR e.amount::text IN ('NaN','Infinity','-Infinity') OR e.exchange_rate::text IN ('NaN','Infinity','-Infinity')
 OR e.currency NOT IN ('QAR','USD') OR (e.currency='QAR' AND e.exchange_rate<>1)
 OR e.expense_date IS NULL OR e.expense_date>CURRENT_DATE OR p_method IS NULL OR p_method NOT IN ('cash','bank_transfer')
 THEN RAISE EXCEPTION 'EXPENSE_INVALID'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.expense_categories WHERE id=p_category_id AND is_active AND code<>'purchases')
 THEN RAISE EXCEPTION 'EXPENSE_USE_PROCUREMENT'; END IF;
 IF EXISTS(SELECT 1 FROM public.expense_categories WHERE id=e.category_id AND code='purchases')
 THEN RAISE EXCEPTION 'EXPENSE_USE_PROCUREMENT'; END IF;
 UPDATE public.expenses SET category_id=p_category_id,account_id=p_account_id,method=p_method,
 description=btrim(p_description),reference=nullif(btrim(p_reference),''),paid_workflow=true,status='pending'
 WHERE id=p_id;
 j:=public.approve_paid_erp_expense(p_id);
 INSERT INTO public.erp_legacy_expense_review(expense_id,reviewed_by,original_record,review_note,journal_id)
 VALUES(p_id,actor,to_jsonb(e),btrim(p_review_note),j);
 RETURN j;
END $$;
REVOKE ALL ON FUNCTION public.erp_review_legacy_expense(uuid,uuid,uuid,public.payment_method,text,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_review_legacy_expense(uuid,uuid,uuid,public.payment_method,text,text,text,boolean) TO authenticated;
