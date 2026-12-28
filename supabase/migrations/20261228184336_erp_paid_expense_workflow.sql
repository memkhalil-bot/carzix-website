-- Paid operating expenses: approved records post exactly once; historical rows are untouched.
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES public.chart_of_accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cost_center_id uuid REFERENCES public.cost_centers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS receipt_object_path text,
  ADD COLUMN IF NOT EXISTS paid_workflow boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_expenses_account_id ON public.expenses(account_id);
CREATE INDEX IF NOT EXISTS idx_expenses_cost_center_id ON public.expenses(cost_center_id);
CREATE INDEX IF NOT EXISTS idx_expenses_supplier_id ON public.expenses(supplier_id);
-- Only populate missing default category mappings. Never overwrite a configured account.
UPDATE public.expense_categories c SET account_id=a.id
FROM public.chart_of_accounts a
WHERE c.account_id IS NULL AND a.is_active AND NOT a.is_control AND a.account_type='expense'
  AND a.code=CASE c.code WHEN 'admin' THEN '5100' WHEN 'marketing' THEN '5200' WHEN 'logistics' THEN '5300' WHEN 'technology' THEN '5400' END;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('erp-expense-receipts','erp-expense-receipts',false,10485760,ARRAY['application/pdf','image/jpeg','image/png','image/webp'])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
CREATE POLICY erp_expense_receipt_upload ON storage.objects FOR INSERT TO authenticated
WITH CHECK(bucket_id='erp-expense-receipts' AND (storage.foldername(name))[1]=auth.uid()::text
  AND public.erp_has_permission('finance','create'));
CREATE POLICY erp_expense_receipt_read ON storage.objects FOR SELECT TO authenticated
USING(bucket_id='erp-expense-receipts' AND (public.erp_has_permission('finance','view')
  OR ((storage.foldername(name))[1]=auth.uid()::text AND public.erp_has_permission('finance','create'))));

CREATE POLICY erp_expense_receipt_anon_guard ON storage.objects AS RESTRICTIVE FOR ALL TO anon
USING(bucket_id<>'erp-expense-receipts') WITH CHECK(bucket_id<>'erp-expense-receipts');
CREATE POLICY erp_expense_receipt_select_guard ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
USING(bucket_id<>'erp-expense-receipts' OR public.erp_has_permission('finance','view')
  OR ((storage.foldername(name))[1]=auth.uid()::text AND public.erp_has_permission('finance','create')));
CREATE POLICY erp_expense_receipt_insert_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK(bucket_id<>'erp-expense-receipts' OR ((storage.foldername(name))[1]=auth.uid()::text AND public.erp_has_permission('finance','create')));
CREATE POLICY erp_expense_receipt_update_guard ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
USING(bucket_id<>'erp-expense-receipts') WITH CHECK(bucket_id<>'erp-expense-receipts');
CREATE POLICY erp_expense_receipt_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
USING(bucket_id<>'erp-expense-receipts');

-- No direct client DML: the only writers are the permission-checked transactional RPCs.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.expenses FROM PUBLIC, anon, authenticated;
ALTER TABLE public.expenses ALTER COLUMN status SET DEFAULT 'pending';
CREATE SEQUENCE IF NOT EXISTS public.erp_paid_expense_seq;

CREATE OR REPLACE FUNCTION public.create_paid_erp_expense(
  p_request_id uuid, p_category_id uuid, p_amount numeric, p_currency public.currency_code,
  p_method public.payment_method, p_expense_date date, p_description text,
  p_account_id uuid DEFAULT NULL, p_cost_center_id uuid DEFAULT NULL,
  p_supplier_id uuid DEFAULT NULL, p_reference text DEFAULT NULL, p_receipt_object_path text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE
  actor uuid := public.erp_my_employee(); rate numeric; category public.expense_categories%ROWTYPE;
  account uuid; existing public.expenses%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR actor IS NULL OR public.erp_has_permission('finance','create') IS NOT TRUE THEN
    RAISE EXCEPTION 'EXPENSE_CREATE_FORBIDDEN' USING ERRCODE='42501';
  END IF;
  IF p_request_id IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_amount::text IN ('NaN','Infinity','-Infinity')
    OR p_amount<>round(p_amount,3) OR p_currency IS NULL OR p_currency NOT IN ('QAR','USD')
    OR p_method IS NULL OR p_method NOT IN ('cash','bank_transfer') OR p_expense_date IS NULL
    OR p_expense_date>CURRENT_DATE OR nullif(btrim(p_description),'') IS NULL THEN
    RAISE EXCEPTION 'EXPENSE_INVALID';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
  SELECT * INTO existing FROM public.expenses WHERE id=p_request_id;
  IF FOUND THEN
    IF NOT existing.paid_workflow OR existing.created_by IS DISTINCT FROM actor
      OR existing.category_id IS DISTINCT FROM p_category_id OR existing.amount IS DISTINCT FROM p_amount
      OR existing.currency IS DISTINCT FROM p_currency OR existing.method IS DISTINCT FROM p_method
      OR existing.expense_date IS DISTINCT FROM p_expense_date OR existing.description IS DISTINCT FROM btrim(p_description)
      OR existing.reference IS DISTINCT FROM p_reference OR existing.receipt_object_path IS DISTINCT FROM p_receipt_object_path
      OR existing.cost_center_id IS DISTINCT FROM p_cost_center_id OR existing.supplier_id IS DISTINCT FROM p_supplier_id
      OR (p_account_id IS NOT NULL AND existing.account_id IS DISTINCT FROM p_account_id) THEN
      RAISE EXCEPTION 'EXPENSE_REQUEST_CONFLICT';
    END IF;
    RETURN existing.id;
  END IF;
  SELECT * INTO category FROM public.expense_categories WHERE id=p_category_id AND is_active;
  IF NOT FOUND OR category.code='purchases' THEN RAISE EXCEPTION 'EXPENSE_USE_PROCUREMENT'; END IF;
  account:=coalesce(p_account_id,category.account_id);
  IF NOT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE id=account AND account_type='expense'
    AND is_active AND NOT is_control AND code<>'5000') THEN RAISE EXCEPTION 'EXPENSE_ACCOUNT_REQUIRED'; END IF;
  IF p_cost_center_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.cost_centers WHERE id=p_cost_center_id AND is_active) THEN
    RAISE EXCEPTION 'EXPENSE_COST_CENTER_INVALID';
  END IF;
  IF p_receipt_object_path IS NOT NULL AND (
    split_part(p_receipt_object_path,'/',1)<>auth.uid()::text OR NOT EXISTS(
      SELECT 1 FROM storage.objects WHERE bucket_id='erp-expense-receipts' AND name=p_receipt_object_path
    )) THEN RAISE EXCEPTION 'EXPENSE_RECEIPT_INVALID'; END IF;
  IF p_currency='QAR' THEN rate:=1;
  ELSE SELECT usd_to_qar_rate INTO STRICT rate FROM public.company_settings; END IF;
  IF rate IS NULL OR rate<=0 OR rate::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'EXPENSE_RATE_REQUIRED'; END IF;
  INSERT INTO public.expenses(id,expense_number,category_id,description,amount,currency,exchange_rate,amount_qar,
    method,expense_date,reference,account_id,cost_center_id,supplier_id,receipt_object_path,status,created_by,paid_workflow)
  VALUES(p_request_id,'EXP-P-'||to_char(p_expense_date,'YYYY')||'-'||lpad(nextval('public.erp_paid_expense_seq')::text,6,'0'),
    p_category_id,btrim(p_description),p_amount,p_currency,rate,round(p_amount*rate,3),p_method,p_expense_date,
    p_reference,account,p_cost_center_id,p_supplier_id,p_receipt_object_path,'pending',actor,true);
  RETURN p_request_id;
END $$;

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
  SELECT id INTO STRICT cash_account FROM public.chart_of_accounts WHERE code=CASE WHEN e.method='cash' THEN '1000' ELSE '1100' END
    AND is_active AND account_type='asset';
  INSERT INTO public.journal_entries(entry_number,status,entry_date,description,reference_type,reference_id,total_debit,total_credit,posted_by)
  VALUES('JE-EXP-'||replace(e.id::text,'-',''),'draft',e.expense_date,e.description,'expense',e.id,e.amount_qar,e.amount_qar,actor)
  RETURNING id INTO je;
  INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount,description,sort_order)
  VALUES(je,e.account_id,e.amount_qar,0,e.description,1),(je,cash_account,0,e.amount_qar,e.description,2);
  UPDATE public.journal_entries SET status='posted',posted_at=now() WHERE id=je;
  UPDATE public.expenses SET status='approved',approved_by=actor,approved_at=now(),journal_entry_id=je WHERE id=e.id;
  RETURN je;
END $$;
REVOKE EXECUTE ON FUNCTION public.create_paid_erp_expense(uuid,uuid,numeric,public.currency_code,public.payment_method,date,text,uuid,uuid,uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_paid_erp_expense(uuid,uuid,numeric,public.currency_code,public.payment_method,date,text,uuid,uuid,uuid,text,text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.approve_paid_erp_expense(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.approve_paid_erp_expense(uuid) TO authenticated;

-- Posted expense journal and its lines are immutable; corrections require an explicit reversal workflow.
CREATE OR REPLACE FUNCTION public.guard_posted_expense_journal()
RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE h public.journal_entries%ROWTYPE; k uuid;
BEGIN
  IF TG_TABLE_NAME='journal_entries' THEN
    IF OLD.reference_type='expense' AND OLD.status='posted' THEN RAISE EXCEPTION 'EXPENSE_JOURNAL_IMMUTABLE'; END IF;
  ELSE
    IF TG_OP='UPDATE' AND OLD.entry_id<>NEW.entry_id THEN RAISE EXCEPTION 'Journal line cannot be reparented'; END IF;
    k:=CASE WHEN TG_OP='INSERT' THEN NEW.entry_id ELSE OLD.entry_id END;
    SELECT * INTO h FROM public.journal_entries WHERE id=k FOR UPDATE;
    IF h.reference_type='expense' AND h.status='posted' THEN RAISE EXCEPTION 'EXPENSE_JOURNAL_IMMUTABLE'; END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER erp_expense_journal_guard BEFORE UPDATE OR DELETE ON public.journal_entries
FOR EACH ROW EXECUTE FUNCTION public.guard_posted_expense_journal();
CREATE TRIGGER erp_expense_journal_line_guard BEFORE INSERT OR UPDATE OR DELETE ON public.journal_entry_lines
FOR EACH ROW EXECUTE FUNCTION public.guard_posted_expense_journal();
