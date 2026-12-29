-- Scope: unposted expense edits/deletion only; retain original records in a private audit trail.
-- Existing posted records and their journals are not rewritten.
CREATE TABLE public.erp_expense_change_audit(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 expense_id uuid NOT NULL,
 action text NOT NULL CHECK(action IN ('edit','delete')),
 actor_id uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT now(),
 original_record jsonb NOT NULL
);
ALTER TABLE public.erp_expense_change_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.erp_expense_change_audit FROM PUBLIC,anon,authenticated;

-- A finance editor may upload a new private receipt to their own folder.
ALTER POLICY erp_expense_receipt_upload ON storage.objects WITH CHECK(
 bucket_id='erp-expense-receipts' AND (storage.foldername(name))[1]=auth.uid()::text
 AND (public.erp_has_permission('finance','create') OR public.erp_has_permission('finance','edit')));
ALTER POLICY erp_expense_receipt_insert_guard ON storage.objects WITH CHECK(
 bucket_id<>'erp-expense-receipts' OR ((storage.foldername(name))[1]=auth.uid()::text AND
 (public.erp_has_permission('finance','create') OR public.erp_has_permission('finance','edit'))));

CREATE FUNCTION public.erp_edit_unposted_expense(
 p_id uuid,p_category_id uuid,p_account_id uuid,p_cost_center_id uuid,p_supplier_id uuid,
 p_amount numeric,p_method public.payment_method,p_expense_date date,p_description text,p_reference text,p_receipt_path text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE e public.expenses%ROWTYPE; actor uuid:=public.erp_my_employee();
BEGIN
 IF auth.uid() IS NULL OR actor IS NULL OR public.erp_has_permission('finance','edit') IS NOT TRUE THEN RAISE EXCEPTION 'EXPENSE_EDIT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT e FROM public.expenses WHERE id=p_id FOR UPDATE;
 IF e.journal_entry_id IS NOT NULL OR (e.paid_workflow AND e.status<>'pending') OR e.status NOT IN ('pending','approved')
 OR EXISTS(SELECT 1 FROM public.journal_entries WHERE reference_type='expense' AND reference_id=e.id)
 THEN RAISE EXCEPTION 'EXPENSE_NOT_EDITABLE'; END IF;
 IF p_amount IS NULL OR p_amount<=0 OR p_amount::text IN ('NaN','Infinity','-Infinity') OR p_amount<>round(p_amount,3)
 OR e.exchange_rate IS NULL OR e.exchange_rate<=0 OR e.exchange_rate::text IN ('NaN','Infinity','-Infinity')
 OR e.currency NOT IN ('QAR','USD') OR (e.currency='QAR' AND e.exchange_rate<>1)
 OR p_method IS NULL OR p_method NOT IN ('cash','bank_transfer') OR p_expense_date IS NULL OR p_expense_date>CURRENT_DATE
 OR nullif(btrim(p_description),'') IS NULL THEN RAISE EXCEPTION 'EXPENSE_INVALID'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.expense_categories WHERE id=p_category_id AND is_active AND code<>'purchases')
 OR EXISTS(SELECT 1 FROM public.expense_categories WHERE id=e.category_id AND code='purchases') THEN RAISE EXCEPTION 'EXPENSE_USE_PROCUREMENT'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE id=p_account_id AND is_active AND NOT is_control AND account_type='expense' AND code<>'5000') THEN RAISE EXCEPTION 'EXPENSE_ACCOUNT_REQUIRED'; END IF;
 IF p_cost_center_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.cost_centers WHERE id=p_cost_center_id AND is_active) THEN RAISE EXCEPTION 'EXPENSE_COST_CENTER_INVALID'; END IF;
 IF p_supplier_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.suppliers WHERE id=p_supplier_id) THEN RAISE EXCEPTION 'EXPENSE_INVALID'; END IF;
 IF p_receipt_path IS NOT NULL AND (split_part(p_receipt_path,'/',1)<>auth.uid()::text OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='erp-expense-receipts' AND name=p_receipt_path)) THEN RAISE EXCEPTION 'EXPENSE_RECEIPT_FILE_INVALID'; END IF;
 INSERT INTO public.erp_expense_change_audit(expense_id,action,actor_id,original_record) VALUES(e.id,'edit',actor,to_jsonb(e));
 UPDATE public.expenses SET category_id=p_category_id,account_id=p_account_id,cost_center_id=p_cost_center_id,supplier_id=p_supplier_id,
 amount=p_amount,amount_qar=round(p_amount*e.exchange_rate,3),method=p_method,expense_date=p_expense_date,
 description=btrim(p_description),reference=nullif(btrim(p_reference),''),receipt_object_path=coalesce(p_receipt_path,e.receipt_object_path)
 WHERE id=e.id;
END $$;
CREATE FUNCTION public.erp_delete_unposted_expense(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE e public.expenses%ROWTYPE; actor uuid:=public.erp_my_employee();
BEGIN
 IF auth.uid() IS NULL OR actor IS NULL OR public.erp_has_permission('finance','delete') IS NOT TRUE THEN RAISE EXCEPTION 'EXPENSE_DELETE_FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT e FROM public.expenses WHERE id=p_id FOR UPDATE;
 IF e.journal_entry_id IS NOT NULL OR (e.paid_workflow AND e.status<>'pending') OR e.status NOT IN ('pending','approved')
 OR EXISTS(SELECT 1 FROM public.journal_entries WHERE reference_type='expense' AND reference_id=e.id)
 THEN RAISE EXCEPTION 'EXPENSE_NOT_EDITABLE'; END IF;
 INSERT INTO public.erp_expense_change_audit(expense_id,action,actor_id,original_record) VALUES(e.id,'delete',actor,to_jsonb(e));
 DELETE FROM public.expenses WHERE id=e.id;
END $$;
REVOKE ALL ON FUNCTION public.erp_edit_unposted_expense(uuid,uuid,uuid,uuid,uuid,numeric,public.payment_method,date,text,text,text),public.erp_delete_unposted_expense(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_edit_unposted_expense(uuid,uuid,uuid,uuid,uuid,numeric,public.payment_method,date,text,text,text),public.erp_delete_unposted_expense(uuid) TO authenticated;

-- Keep debit/credit values and accounts unchanged; tag only expense debit with its cost center.
CREATE OR REPLACE FUNCTION public.approve_paid_erp_expense(p_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE actor uuid := public.erp_my_employee(); e public.expenses%ROWTYPE; cash_account uuid; je uuid;
BEGIN
  IF auth.uid() IS NULL OR actor IS NULL OR public.erp_has_permission('finance','approve') IS NOT TRUE THEN
    RAISE EXCEPTION 'EXPENSE_APPROVE_FORBIDDEN' USING ERRCODE='42501';
  END IF;
  SELECT * INTO STRICT e FROM public.expenses WHERE id=p_id FOR UPDATE;
  IF e.paid_workflow AND e.status='approved' AND e.journal_entry_id IS NOT NULL THEN RETURN e.journal_entry_id; END IF;
  IF NOT e.paid_workflow OR e.status<>'pending' OR e.journal_entry_id IS NOT NULL THEN RAISE EXCEPTION 'EXPENSE_RECONCILIATION_REQUIRED'; END IF;
  IF e.amount_qar<=0 OR e.amount_qar<>round(e.amount*e.exchange_rate,3)
    OR e.method NOT IN ('cash','bank_transfer')
    OR NOT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE id=e.account_id AND is_active AND NOT is_control AND account_type='expense' AND code<>'5000')
    THEN RAISE EXCEPTION 'EXPENSE_ACCOUNT_REQUIRED'; END IF;
  IF e.cost_center_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.cost_centers WHERE id=e.cost_center_id AND is_active) THEN RAISE EXCEPTION 'EXPENSE_COST_CENTER_INVALID'; END IF;
  IF EXISTS(SELECT 1 FROM public.journal_entries WHERE reference_type='expense' AND reference_id=e.id) THEN RAISE EXCEPTION 'EXPENSE_ALREADY_LINKED'; END IF;
  SELECT id INTO STRICT cash_account FROM public.chart_of_accounts WHERE code=CASE WHEN e.method='cash' THEN '1000' ELSE '1100' END
    AND is_active AND account_type='asset';
  INSERT INTO public.journal_entries(entry_number,status,entry_date,description,reference_type,reference_id,total_debit,total_credit,posted_by)
  VALUES('JE-EXP-'||replace(e.id::text,'-',''),'draft',e.expense_date,e.description,'expense',e.id,e.amount_qar,e.amount_qar,actor)
  RETURNING id INTO je;
  INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount,description,sort_order,cost_center_id)
  VALUES(je,e.account_id,e.amount_qar,0,e.description,1,e.cost_center_id),(je,cash_account,0,e.amount_qar,e.description,2,NULL);
  UPDATE public.journal_entries SET status='posted',posted_at=now() WHERE id=je;
  UPDATE public.expenses SET status='approved',approved_by=actor,approved_at=now(),journal_entry_id=je WHERE id=e.id;
  RETURN je;
END $$;

-- Legacy review supports selecting a cost center in the same atomic posting operation.
CREATE FUNCTION public.erp_review_legacy_expense_with_center(
 p_id uuid,p_category_id uuid,p_account_id uuid,p_cost_center_id uuid,p_method public.payment_method,
 p_description text,p_reference text,p_review_note text,p_confirm boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE e public.expenses%ROWTYPE; actor uuid:=public.erp_my_employee(); j uuid;
BEGIN
 IF auth.uid() IS NULL OR actor IS NULL OR public.erp_has_permission('finance','approve') IS NOT TRUE THEN RAISE EXCEPTION 'EXPENSE_APPROVE_FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT e FROM public.expenses WHERE id=p_id FOR UPDATE;
 SELECT journal_id INTO j FROM public.erp_legacy_expense_review WHERE expense_id=p_id;
 IF FOUND THEN RETURN j; END IF;
 IF e.paid_workflow OR e.journal_entry_id IS NOT NULL OR e.status NOT IN ('approved','pending') THEN RAISE EXCEPTION 'EXPENSE_NOT_EDITABLE'; END IF;
 IF p_cost_center_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.cost_centers WHERE id=p_cost_center_id AND is_active) THEN RAISE EXCEPTION 'EXPENSE_COST_CENTER_INVALID'; END IF;
 IF e.cost_center_id IS DISTINCT FROM p_cost_center_id THEN
  INSERT INTO public.erp_expense_change_audit(expense_id,action,actor_id,original_record) VALUES(e.id,'edit',actor,to_jsonb(e));
  UPDATE public.expenses SET cost_center_id=p_cost_center_id WHERE id=e.id;
 END IF;
 RETURN public.erp_review_legacy_expense(p_id,p_category_id,p_account_id,p_method,p_description,p_reference,p_review_note,p_confirm);
END $$;
REVOKE ALL ON FUNCTION public.erp_review_legacy_expense_with_center(uuid,uuid,uuid,uuid,public.payment_method,text,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_review_legacy_expense_with_center(uuid,uuid,uuid,uuid,public.payment_method,text,text,text,boolean) TO authenticated;
