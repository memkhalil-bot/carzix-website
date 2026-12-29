-- Supplier returns: verified physical return + credit memo, then verified cash receipt.
-- No existing invoices or stock movements are changed by this migration.
INSERT INTO public.chart_of_accounts(code,name,name_ar,account_type,is_control,is_active,normal_balance)
VALUES('1420','Supplier refunds receivable','مبالغ مستردة من الموردين','asset',false,true,'debit')
ON CONFLICT(code) DO NOTHING;
CREATE TABLE public.erp_supplier_returns(
 id uuid PRIMARY KEY, si_id uuid NOT NULL REFERENCES public.supplier_invoices(id),
 grn_item_id uuid NOT NULL REFERENCES public.goods_receipt_items(id),
 warehouse_id uuid NOT NULL REFERENCES public.warehouses(id),
 variant_id uuid NOT NULL REFERENCES public.product_variants(id),
 quantity numeric(12,3) NOT NULL CHECK(quantity>0),
 unit_cost_usd numeric NOT NULL CHECK(unit_cost_usd>0),
 credit_qar numeric NOT NULL CHECK(credit_qar>0),
 ap_credit_qar numeric NOT NULL CHECK(ap_credit_qar>=0),
 refund_due_qar numeric NOT NULL CHECK(refund_due_qar>=0),
 credit_reference text NOT NULL, reason text NOT NULL, return_date date NOT NULL,
 status text NOT NULL CHECK(status IN ('posting','posted')),
 journal_id uuid REFERENCES public.journal_entries(id),
 created_by uuid NOT NULL REFERENCES public.employees(id), created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(credit_qar=ap_credit_qar+refund_due_qar)
);
CREATE INDEX ON public.erp_supplier_returns(si_id);
CREATE INDEX ON public.erp_supplier_returns(grn_item_id);
CREATE TABLE public.erp_supplier_refunds(
 id uuid PRIMARY KEY, return_id uuid NOT NULL REFERENCES public.erp_supplier_returns(id),
 amount_qar numeric NOT NULL CHECK(amount_qar>0), method public.payment_method NOT NULL,
 payment_date date NOT NULL, bank_reference text NOT NULL,
 journal_id uuid NOT NULL REFERENCES public.journal_entries(id),
 created_by uuid NOT NULL REFERENCES public.employees(id), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(return_id,bank_reference)
);
ALTER TABLE public.erp_supplier_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_supplier_refunds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.erp_supplier_returns,public.erp_supplier_refunds FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.erp_supplier_returns,public.erp_supplier_refunds TO authenticated;
CREATE POLICY supplier_returns_read ON public.erp_supplier_returns FOR SELECT TO authenticated USING(public.erp_has_permission('finance','view') AND public.erp_has_permission('procurement','view'));
CREATE POLICY supplier_refunds_read ON public.erp_supplier_refunds FOR SELECT TO authenticated USING(public.erp_has_permission('finance','view') AND public.erp_has_permission('procurement','view'));

-- Only a return record in its uncommitted posting phase can authorize a stock deduction.
CREATE FUNCTION public.erp_guard_purchase_return_movement() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.txn_type::text='purchase_return' AND NOT EXISTS(
  SELECT 1 FROM public.erp_supplier_returns r WHERE r.id=NEW.reference_id AND NEW.reference_type='supplier_return'
   AND r.status='posting' AND r.variant_id=NEW.variant_id AND r.warehouse_id=NEW.warehouse_id AND NEW.quantity=-r.quantity
 ) THEN RAISE EXCEPTION 'SUPPLIER_RETURN_USE_INVOICE'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER erp_purchase_return_movement_guard BEFORE INSERT ON public.inventory_transactions FOR EACH ROW EXECUTE FUNCTION public.erp_guard_purchase_return_movement();

CREATE FUNCTION public.erp_post_supplier_return(p_id uuid,p_si_id uuid,p_grn_item_id uuid,p_quantity numeric,p_credit_reference text,p_reason text,p_date date,p_confirm boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE s public.supplier_invoices%ROWTYPE; g public.goods_receipts%ROWTYPE; item public.goods_receipt_items%ROWTYPE;
 st public.inventory%ROWTYPE; old public.erp_supplier_returns%ROWTYPE; actor uuid:=public.erp_my_employee();
 inv uuid; ap uuid; receivable uuid; j uuid; credit numeric; ap_credit numeric; refund numeric; prev numeric; original_value numeric;
BEGIN
 IF auth.uid() IS NULL OR actor IS NULL OR public.erp_has_permission('inventory','edit') IS NOT TRUE OR public.erp_has_permission('procurement','approve') IS NOT TRUE OR public.erp_has_permission('finance','approve') IS NOT TRUE
 THEN RAISE EXCEPTION 'SUPPLIER_RETURN_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_confirm IS NOT TRUE OR p_quantity IS NULL OR p_quantity<=0 OR p_quantity<>round(p_quantity,3) OR p_quantity::text IN ('NaN','Infinity','-Infinity')
 OR nullif(btrim(p_credit_reference),'') IS NULL OR nullif(btrim(p_reason),'') IS NULL OR p_date IS NULL OR p_date>CURRENT_DATE
 THEN RAISE EXCEPTION 'SUPPLIER_RETURN_INVALID'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,201));
 SELECT * INTO old FROM public.erp_supplier_returns WHERE id=p_id;
 IF FOUND THEN
  IF old.si_id<>p_si_id OR old.grn_item_id<>p_grn_item_id OR old.quantity<>p_quantity OR old.credit_reference<>btrim(p_credit_reference) OR old.reason<>btrim(p_reason) OR old.return_date<>p_date THEN RAISE EXCEPTION 'SUPPLIER_RETURN_RETRY_CONFLICT'; END IF;
  RETURN p_id;
 END IF;
 SELECT * INTO STRICT s FROM public.supplier_invoices WHERE id=p_si_id FOR UPDATE;
 IF s.currency<>'QAR' OR s.grn_id IS NULL OR s.status NOT IN ('received','approved','partially_paid','paid','overdue') OR s.exchange_rate<=0 OR p_date<s.invoice_date
 OR NOT EXISTS(SELECT 1 FROM public.journal_entries WHERE id=s.journal_entry_id AND status='posted' AND reference_type='grn_confirm' AND reference_id=s.id)
 THEN RAISE EXCEPTION 'SUPPLIER_RETURN_UNVERIFIED_INVOICE'; END IF;
 SELECT * INTO STRICT g FROM public.goods_receipts WHERE id=s.grn_id FOR UPDATE;
 SELECT * INTO STRICT item FROM public.goods_receipt_items WHERE id=p_grn_item_id AND grn_id=g.id FOR UPDATE;
 IF g.status<>'confirmed' OR item.variant_id IS NULL OR item.unit_cost_usd<=0 OR g.warehouse_id IS NULL THEN RAISE EXCEPTION 'SUPPLIER_RETURN_UNVERIFIED_INVOICE'; END IF;
 SELECT coalesce(sum(quantity),0) INTO prev FROM public.erp_supplier_returns WHERE grn_item_id=item.id;
 IF prev+p_quantity>item.quantity_received THEN RAISE EXCEPTION 'SUPPLIER_RETURN_EXCEEDS_RECEIPT'; END IF;
 SELECT * INTO STRICT st FROM public.inventory WHERE variant_id=item.variant_id AND warehouse_id=g.warehouse_id FOR UPDATE;
 -- Weighted average valuation: mixed-cost returns require separate accounting reconciliation.
 IF st.quantity_on_hand-st.quantity_reserved<p_quantity THEN RAISE EXCEPTION 'SUPPLIER_RETURN_STOCK_UNAVAILABLE'; END IF;
 IF st.average_cost_usd IS DISTINCT FROM item.unit_cost_usd THEN RAISE EXCEPTION 'SUPPLIER_RETURN_MIXED_COST'; END IF;
 -- Ensure shipment allocations cannot be sold and returned simultaneously.
 IF to_regclass('public.erp_shipment_sale_allocations') IS NOT NULL THEN
  EXECUTE 'SELECT coalesce(sum(quantity),0) FROM public.erp_shipment_sale_allocations WHERE grn_item_id=$1' INTO original_value USING item.id;
  IF original_value+prev+p_quantity>item.quantity_received THEN RAISE EXCEPTION 'SUPPLIER_RETURN_EXCEEDS_RECEIPT'; END IF;
 END IF;
 credit:=round(p_quantity*item.unit_cost_usd*s.exchange_rate,3);
 IF credit<=0 THEN RAISE EXCEPTION 'SUPPLIER_RETURN_INVALID'; END IF;
 SELECT id INTO STRICT inv FROM public.chart_of_accounts WHERE code='1300' AND account_type='asset' AND is_active;
 SELECT id INTO STRICT ap FROM public.chart_of_accounts WHERE code='2000' AND account_type='liability' AND is_active;
 SELECT id INTO STRICT receivable FROM public.chart_of_accounts WHERE code='1420' AND account_type='asset' AND is_active;
 SELECT coalesce(sum(debit_amount-credit_amount),0) INTO original_value FROM public.journal_entry_lines WHERE entry_id=s.journal_entry_id AND account_id=inv;
 IF credit+(SELECT coalesce(sum(credit_qar),0) FROM public.erp_supplier_returns WHERE si_id=s.id)>original_value THEN RAISE EXCEPTION 'SUPPLIER_RETURN_EXCEEDS_ORIGINAL_VALUE'; END IF;
 ap_credit:=least(credit,s.amount_due); refund:=credit-ap_credit;
 INSERT INTO public.erp_supplier_returns(id,si_id,grn_item_id,warehouse_id,variant_id,quantity,unit_cost_usd,credit_qar,ap_credit_qar,refund_due_qar,credit_reference,reason,return_date,status,created_by)
 VALUES(p_id,s.id,item.id,g.warehouse_id,item.variant_id,p_quantity,item.unit_cost_usd,credit,ap_credit,refund,btrim(p_credit_reference),btrim(p_reason),p_date,'posting',actor);
 PERFORM public.adjust_inventory(item.variant_id,g.warehouse_id,-p_quantity,'purchase_return',item.unit_cost_usd,'supplier_return',p_id,btrim(p_reason));
 -- Reduce only unpaid liability, never represent a supplier credit as a cash payment.
 UPDATE public.supplier_invoices SET total_amount=total_amount-ap_credit,
 status=CASE WHEN amount_paid>=total_amount-ap_credit THEN 'paid'::public.supplier_inv_status ELSE status END WHERE id=s.id;
 INSERT INTO public.journal_entries(entry_number,status,entry_date,description,reference_type,reference_id,total_debit,total_credit,posted_by)
 VALUES('JE-PR-'||replace(p_id::text,'-',''),'draft',p_date,'Supplier return '||s.si_number,'supplier_return',p_id,credit,credit,actor) RETURNING id INTO j;
 IF ap_credit>0 THEN INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount) VALUES(j,ap,ap_credit,0); END IF;
 IF refund>0 THEN INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount) VALUES(j,receivable,refund,0); END IF;
 INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount) VALUES(j,inv,0,credit);
 UPDATE public.journal_entries SET status='posted',posted_at=now() WHERE id=j;
 UPDATE public.erp_supplier_returns SET status='posted',journal_id=j WHERE id=p_id;
 RETURN p_id;
END $$;
CREATE FUNCTION public.erp_record_supplier_refund(p_id uuid,p_return_id uuid,p_amount numeric,p_method public.payment_method,p_date date,p_reference text,p_confirm boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE r public.erp_supplier_returns%ROWTYPE; old public.erp_supplier_refunds%ROWTYPE; actor uuid:=public.erp_my_employee(); cash uuid; rec uuid; j uuid;
BEGIN
 IF auth.uid() IS NULL OR actor IS NULL OR public.erp_has_permission('finance','approve') IS NOT TRUE THEN RAISE EXCEPTION 'SUPPLIER_RETURN_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_confirm IS NOT TRUE OR p_amount IS NULL OR p_amount<=0 OR p_amount<>round(p_amount,3) OR p_amount::text IN ('NaN','Infinity','-Infinity')
 OR p_method IS NULL OR p_method NOT IN ('cash','bank_transfer') OR p_date IS NULL OR p_date>CURRENT_DATE OR nullif(btrim(p_reference),'') IS NULL THEN RAISE EXCEPTION 'SUPPLIER_RETURN_INVALID'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,202));
 SELECT * INTO old FROM public.erp_supplier_refunds WHERE id=p_id;
 IF FOUND THEN
  IF old.return_id<>p_return_id OR old.amount_qar<>p_amount OR old.method<>p_method OR old.payment_date<>p_date OR old.bank_reference<>btrim(p_reference) THEN RAISE EXCEPTION 'SUPPLIER_RETURN_RETRY_CONFLICT'; END IF;
  RETURN p_id;
 END IF;
 SELECT * INTO STRICT r FROM public.erp_supplier_returns WHERE id=p_return_id AND status='posted' FOR UPDATE;
 IF p_date<r.return_date OR p_amount>r.refund_due_qar-(SELECT coalesce(sum(amount_qar),0) FROM public.erp_supplier_refunds WHERE return_id=r.id) THEN RAISE EXCEPTION 'SUPPLIER_REFUND_EXCEEDS_DUE'; END IF;
 SELECT id INTO STRICT cash FROM public.chart_of_accounts WHERE code=CASE WHEN p_method='cash' THEN '1000' ELSE '1100' END AND account_type='asset' AND is_active;
 SELECT id INTO STRICT rec FROM public.chart_of_accounts WHERE code='1420' AND account_type='asset' AND is_active;
 INSERT INTO public.journal_entries(entry_number,status,entry_date,description,reference_type,reference_id,total_debit,total_credit,posted_by)
 VALUES('JE-RF-'||replace(p_id::text,'-',''),'draft',p_date,'Supplier refund '||r.credit_reference,'supplier_refund',p_id,p_amount,p_amount,actor) RETURNING id INTO j;
 INSERT INTO public.journal_entry_lines(entry_id,account_id,debit_amount,credit_amount) VALUES(j,cash,p_amount,0),(j,rec,0,p_amount);
 UPDATE public.journal_entries SET status='posted',posted_at=now() WHERE id=j;
 INSERT INTO public.erp_supplier_refunds(id,return_id,amount_qar,method,payment_date,bank_reference,journal_id,created_by)
 VALUES(p_id,r.id,p_amount,p_method,p_date,btrim(p_reference),j,actor);
 RETURN p_id;
END $$;
REVOKE ALL ON FUNCTION public.erp_post_supplier_return(uuid,uuid,uuid,numeric,text,text,date,boolean),public.erp_record_supplier_refund(uuid,uuid,numeric,public.payment_method,date,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_post_supplier_return(uuid,uuid,uuid,numeric,text,text,date,boolean),public.erp_record_supplier_refund(uuid,uuid,numeric,public.payment_method,date,text,boolean) TO authenticated;

-- Protect the posted entries from edits or deletion.
CREATE FUNCTION public.erp_guard_supplier_return_journal() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE h public.journal_entries%ROWTYPE; k uuid;
BEGIN
 IF TG_TABLE_NAME='journal_entries' THEN h:=OLD;
 ELSE
  IF TG_OP='UPDATE' AND NEW.entry_id<>OLD.entry_id THEN RAISE EXCEPTION 'Journal line cannot be reparented'; END IF;
  k:=CASE WHEN TG_OP='INSERT' THEN NEW.entry_id ELSE OLD.entry_id END;
  SELECT * INTO h FROM public.journal_entries WHERE id=k FOR UPDATE;
 END IF;
 IF h.reference_type IN ('supplier_return','supplier_refund') AND h.status='posted' THEN RAISE EXCEPTION 'SUPPLIER_RETURN_JOURNAL_IMMUTABLE'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER erp_supplier_return_journal_guard BEFORE UPDATE OR DELETE ON public.journal_entries FOR EACH ROW EXECUTE FUNCTION public.erp_guard_supplier_return_journal();
CREATE TRIGGER erp_supplier_return_line_guard BEFORE INSERT OR UPDATE OR DELETE ON public.journal_entry_lines FOR EACH ROW EXECUTE FUNCTION public.erp_guard_supplier_return_journal();
