-- Prepayments are assets until applied to an already-posted supplier liability.
-- No new expense or cash movement is created during settlement.
INSERT INTO public.chart_of_accounts(code,name,name_ar,account_type,is_control,is_active,normal_balance,description)
VALUES('1410','Supplier advances','دفعات مقدمة للموردين','asset',true,true,'debit','Supplier advances pending settlement against posted invoices')
ON CONFLICT(code) DO NOTHING;
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.chart_of_accounts WHERE code='1410' AND name='Supplier advances'
    AND account_type='asset' AND normal_balance='debit' AND is_control AND is_active) THEN
    RAISE EXCEPTION 'Supplier advance account 1410 conflicts with existing chart; manual review required';
  END IF;
END $$;

CREATE TABLE public.supplier_advances (
  id uuid PRIMARY KEY, advance_number text NOT NULL UNIQUE,
  po_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE RESTRICT,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  amount numeric(14,3) NOT NULL CHECK(amount>0),
  currency public.currency_code NOT NULL CHECK(currency IN ('USD','QAR')),
  exchange_rate numeric(10,4) NOT NULL CHECK(exchange_rate>0),
  amount_qar numeric(14,3) NOT NULL CHECK(amount_qar>0),
  applied_qar numeric(14,3) NOT NULL DEFAULT 0 CHECK(applied_qar>=0 AND applied_qar<=amount_qar),
  remaining_qar numeric(14,3) GENERATED ALWAYS AS (amount_qar-applied_qar) STORED,
  method public.payment_method NOT NULL CHECK(method IN ('cash','bank_transfer')),
  payment_date date NOT NULL,
  bank_reference text NOT NULL,
  journal_entry_id uuid REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  created_by uuid NOT NULL REFERENCES public.employees(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.supplier_advances(po_id);
CREATE UNIQUE INDEX ON public.supplier_advances(po_id,method,payment_date,bank_reference);
CREATE UNIQUE INDEX ON public.supplier_advances(journal_entry_id);
CREATE TABLE public.supplier_advance_applications (
  id uuid PRIMARY KEY,
  advance_id uuid NOT NULL REFERENCES public.supplier_advances(id) ON DELETE RESTRICT,
  si_id uuid NOT NULL REFERENCES public.supplier_invoices(id) ON DELETE RESTRICT,
  amount_qar numeric(14,3) NOT NULL CHECK(amount_qar>0),
  application_date date NOT NULL,
  journal_entry_id uuid NOT NULL UNIQUE REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  created_by uuid NOT NULL REFERENCES public.employees(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.supplier_advance_applications(advance_id);
CREATE INDEX ON public.supplier_advance_applications(si_id);
CREATE SEQUENCE public.supplier_advance_seq;
ALTER TABLE public.supplier_advances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_advance_applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY supplier_advance_view ON public.supplier_advances FOR SELECT TO authenticated
USING(public.erp_has_permission('finance','view'));
CREATE POLICY supplier_advance_application_view ON public.supplier_advance_applications FOR SELECT TO authenticated
USING(public.erp_has_permission('finance','view'));
REVOKE ALL ON public.supplier_advances,public.supplier_advance_applications FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.supplier_advances,public.supplier_advance_applications TO authenticated;

CREATE OR REPLACE FUNCTION public.record_supplier_advance(
 p_id uuid, p_po_id uuid, p_amount numeric, p_currency public.currency_code,
 p_method public.payment_method, p_date date, p_reference text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE actor uuid:=public.erp_my_employee(); po public.purchase_orders%ROWTYPE; a public.supplier_advances%ROWTYPE;
 rate numeric; value_qar numeric; cap numeric; advance_account uuid; cash_account uuid; je uuid;
BEGIN
 IF auth.uid() IS NULL OR actor IS NULL OR public.erp_has_permission('finance','create') IS NOT TRUE
    OR public.erp_has_permission('finance','approve') IS NOT TRUE THEN RAISE EXCEPTION 'ADVANCE_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_amount IS NULL OR p_amount<=0 OR p_amount::text IN('NaN','Infinity','-Infinity')
    OR p_amount<>round(p_amount,3) OR p_currency IS NULL OR p_currency NOT IN('QAR','USD')
    OR p_method IS NULL OR p_method NOT IN('cash','bank_transfer') OR p_date IS NULL OR p_date>CURRENT_DATE
    OR nullif(btrim(p_reference),'') IS NULL THEN RAISE EXCEPTION 'ADVANCE_INVALID'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,1));
 SELECT * INTO a FROM public.supplier_advances WHERE id=p_id;
 IF FOUND THEN
   IF a.po_id<>p_po_id OR a.amount<>p_amount OR a.currency<>p_currency OR a.method<>p_method
      OR a.payment_date<>p_date OR a.bank_reference<>btrim(p_reference) THEN RAISE EXCEPTION 'ADVANCE_REQUEST_CONFLICT'; END IF;
   RETURN a.id;
 END IF;
 SELECT * INTO STRICT po FROM public.purchase_orders WHERE id=p_po_id FOR UPDATE;
 IF po.status IN('cancelled','rejected') OR po.supplier_id IS NULL OR po.currency NOT IN('USD','QAR') THEN RAISE EXCEPTION 'ADVANCE_PO_INVALID'; END IF;
 IF EXISTS(SELECT 1 FROM public.supplier_invoices s LEFT JOIN public.goods_receipts g ON g.id=s.grn_id
   WHERE (s.po_id=po.id OR g.po_id=po.id) AND s.journal_entry_id IS NOT NULL AND s.status<>'cancelled') THEN
   RAISE EXCEPTION 'ADVANCE_USE_POSTED_INVOICE';
 END IF;
 IF p_currency='QAR' THEN rate:=1;
 ELSE
   SELECT usd_to_qar_rate INTO STRICT rate FROM public.company_settings;
   IF po.currency<>'USD' OR rate IS DISTINCT FROM po.exchange_rate THEN RAISE EXCEPTION 'ADVANCE_FX_REVIEW_REQUIRED'; END IF;
 END IF;
 IF rate IS NULL OR rate<=0 OR rate::text IN('NaN','Infinity','-Infinity') OR po.exchange_rate<=0 THEN RAISE EXCEPTION 'ADVANCE_FX_REVIEW_REQUIRED'; END IF;
 IF EXISTS(SELECT 1 FROM public.supplier_advances WHERE po_id=po.id AND method=p_method AND payment_date=p_date AND bank_reference=btrim(p_reference)) THEN RAISE EXCEPTION 'ADVANCE_DUPLICATE_REFERENCE'; END IF;
 value_qar:=round(p_amount*rate,3);
 cap:=round(po.total_amount*(CASE WHEN po.currency='QAR' THEN 1 ELSE po.exchange_rate END),3);
 IF value_qar<=0 OR value_qar+coalesce((SELECT sum(amount_qar) FROM public.supplier_advances WHERE po_id=po.id),0)>cap THEN
   RAISE EXCEPTION 'ADVANCE_EXCEEDS_ORDER';
 END IF;
 SELECT id INTO STRICT advance_account FROM public.chart_of_accounts WHERE code='1410' AND is_active AND account_type='asset' AND is_control;
 SELECT id INTO STRICT cash_account FROM public.chart_of_accounts WHERE code=CASE WHEN p_method='cash' THEN '1000' ELSE '1100' END AND is_active AND account_type='asset';
 INSERT INTO public.supplier_advances(id,advance_number,po_id,supplier_id,amount,currency,exchange_rate,amount_qar,method,payment_date,bank_reference,created_by)
 VALUES(p_id,'ADV-'||to_char(p_date,'YYYY')||'-'||lpad(nextval('public.supplier_advance_seq')::text,5,'0'),po.id,po.supplier_id,p_amount,p_currency,rate,value_qar,p_method,p_date,btrim(p_reference),actor);
 INSERT INTO public.journal_entries(entry_number,status,entry_date,description,reference_type,reference_id,total_debit,total_credit,posted_by)
 VALUES('JE-ADV-'||replace(p_id::text,'-',''),'draft',p_date,'Supplier advance — '||po.po_number,'supplier_advance',p_id,value_qar,value_qar,actor) RETURNING id INTO je;
 INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount,description,sort_order)
 VALUES(je,advance_account,value_qar,0,'Supplier advance',1),(je,cash_account,0,value_qar,'Paid advance',2);
 UPDATE public.journal_entries SET status='posted',posted_at=now() WHERE id=je;
 UPDATE public.supplier_advances SET journal_entry_id=je WHERE id=p_id;
 RETURN p_id;
END $$;

CREATE OR REPLACE FUNCTION public.apply_supplier_advance(p_id uuid,p_advance_id uuid,p_si_id uuid,p_amount_qar numeric,p_date date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE actor uuid:=public.erp_my_employee(); a public.supplier_advances%ROWTYPE; si public.supplier_invoices%ROWTYPE;
 prior public.supplier_advance_applications%ROWTYPE; po_key uuid; advance_account uuid; ap_account uuid; je uuid;
BEGIN
 IF auth.uid() IS NULL OR actor IS NULL OR public.erp_has_permission('finance','create') IS NOT TRUE
    OR public.erp_has_permission('finance','approve') IS NOT TRUE THEN RAISE EXCEPTION 'ADVANCE_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_amount_qar IS NULL OR p_amount_qar<=0 OR p_amount_qar::text IN('NaN','Infinity','-Infinity')
   OR p_amount_qar<>round(p_amount_qar,3) OR p_date IS NULL OR p_date>CURRENT_DATE THEN RAISE EXCEPTION 'ADVANCE_INVALID'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,2));
 SELECT * INTO prior FROM public.supplier_advance_applications WHERE id=p_id;
 IF FOUND THEN
   IF prior.advance_id<>p_advance_id OR prior.si_id<>p_si_id OR prior.amount_qar<>p_amount_qar OR prior.application_date<>p_date THEN RAISE EXCEPTION 'ADVANCE_REQUEST_CONFLICT'; END IF;
   RETURN prior.id;
 END IF;
 SELECT * INTO STRICT si FROM public.supplier_invoices WHERE id=p_si_id FOR UPDATE;
 SELECT * INTO STRICT a FROM public.supplier_advances WHERE id=p_advance_id FOR UPDATE;
 po_key:=si.po_id;
 IF po_key IS NULL THEN SELECT po_id INTO po_key FROM public.goods_receipts WHERE id=si.grn_id; END IF;
 IF po_key IS DISTINCT FROM a.po_id OR si.supplier_id IS DISTINCT FROM a.supplier_id THEN RAISE EXCEPTION 'ADVANCE_WRONG_ORDER'; END IF;
 IF si.status NOT IN('received','approved','partially_paid','overdue') OR si.journal_entry_id IS NULL
    OR NOT EXISTS(SELECT 1 FROM public.journal_entries WHERE id=si.journal_entry_id AND status='posted')
    OR a.journal_entry_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.journal_entries WHERE id=a.journal_entry_id AND status='posted')
    THEN RAISE EXCEPTION 'ADVANCE_INVOICE_NOT_POSTED'; END IF;
 -- Existing GRN invoice is denominated in QAR. No implicit realized FX calculation.
 IF si.currency<>'QAR' OR (a.currency='USD' AND si.exchange_rate IS DISTINCT FROM a.exchange_rate) THEN RAISE EXCEPTION 'ADVANCE_FX_REVIEW_REQUIRED'; END IF;
 IF p_date<a.payment_date OR p_date<si.invoice_date THEN RAISE EXCEPTION 'ADVANCE_INVALID'; END IF;
 IF p_amount_qar>a.remaining_qar OR p_amount_qar>si.amount_due THEN RAISE EXCEPTION 'ADVANCE_EXCEEDS_BALANCE'; END IF;
 SELECT id INTO STRICT advance_account FROM public.chart_of_accounts WHERE code='1410' AND is_active AND account_type='asset' AND is_control;
 SELECT id INTO STRICT ap_account FROM public.chart_of_accounts WHERE code='2000' AND is_active AND account_type='liability' AND is_control;
 INSERT INTO public.journal_entries(entry_number,status,entry_date,description,reference_type,reference_id,total_debit,total_credit,posted_by)
 VALUES('JE-ADV-APP-'||replace(p_id::text,'-',''),'draft',p_date,'Apply supplier advance — '||si.si_number,'supplier_advance_application',p_id,p_amount_qar,p_amount_qar,actor) RETURNING id INTO je;
 INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount,description,sort_order)
 VALUES(je,ap_account,p_amount_qar,0,'Reduce supplier liability',1),(je,advance_account,0,p_amount_qar,'Apply supplier advance',2);
 UPDATE public.journal_entries SET status='posted',posted_at=now() WHERE id=je;
 INSERT INTO public.supplier_advance_applications(id,advance_id,si_id,amount_qar,application_date,journal_entry_id,created_by)
 VALUES(p_id,a.id,si.id,p_amount_qar,p_date,je,actor);
 UPDATE public.supplier_advances SET applied_qar=applied_qar+p_amount_qar WHERE id=a.id;
 PERFORM set_config('app.bypass_financial_guard','true',true);
 UPDATE public.supplier_invoices SET amount_paid=amount_paid+p_amount_qar,status=CASE WHEN amount_paid+p_amount_qar>=total_amount THEN 'paid'::public.supplier_inv_status ELSE 'partially_paid'::public.supplier_inv_status END WHERE id=si.id;
 PERFORM set_config('app.bypass_financial_guard','false',true);
 RETURN p_id;
END $$;

REVOKE EXECUTE ON FUNCTION public.record_supplier_advance(uuid,uuid,numeric,public.currency_code,public.payment_method,date,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_supplier_advance(uuid,uuid,numeric,public.currency_code,public.payment_method,date,text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.apply_supplier_advance(uuid,uuid,uuid,numeric,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.apply_supplier_advance(uuid,uuid,uuid,numeric,date) TO authenticated;

-- Reuse the expense journal guard for both new immutable advance journal types.
CREATE OR REPLACE FUNCTION public.guard_posted_expense_journal()
RETURNS trigger LANGUAGE plpgsql SET search_path TO pg_catalog,public,pg_temp AS $$
DECLARE h public.journal_entries%ROWTYPE; k uuid;
BEGIN
 IF TG_TABLE_NAME='journal_entries' THEN
   IF OLD.reference_type IN('expense','supplier_advance','supplier_advance_application') AND OLD.status='posted' THEN RAISE EXCEPTION 'EXPENSE_JOURNAL_IMMUTABLE'; END IF;
 ELSE
   IF TG_OP='UPDATE' AND OLD.entry_id<>NEW.entry_id THEN RAISE EXCEPTION 'Journal line cannot be reparented'; END IF;
   k:=CASE WHEN TG_OP='INSERT' THEN NEW.entry_id ELSE OLD.entry_id END;
   SELECT * INTO h FROM public.journal_entries WHERE id=k FOR UPDATE;
   IF h.reference_type IN('expense','supplier_advance','supplier_advance_application') AND h.status='posted' THEN RAISE EXCEPTION 'EXPENSE_JOURNAL_IMMUTABLE'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
