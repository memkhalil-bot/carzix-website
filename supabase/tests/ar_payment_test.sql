BEGIN;
SELECT set_config('test.user_id','00000000-0000-0000-0000-000000000001',true);
SELECT set_config('test.authorized','true',true);
INSERT INTO chart_of_accounts(code,account_type,is_active) VALUES('1000','asset',true),('1100','asset',true),('1200','asset',true);
INSERT INTO public.sales_invoices(id,invoice_number,customer_name,issue_date,due_date,status,subtotal,total_amount,amount_paid,currency)
VALUES('00000000-0000-0000-0000-000000000010','AR-FIX-1','Fixture',(now() AT TIME ZONE 'Asia/Qatar')::date-1,current_date,'confirmed',1000,1000,0,'QAR'),
('00000000-0000-0000-0000-000000000011','AR-FIX-2','Fixture',(now() AT TIME ZONE 'Asia/Qatar')::date-1,current_date,'confirmed',1000,1000,0,'QAR'),
('00000000-0000-0000-0000-000000000012','FIELD-FIX-3','Fixture',(now() AT TIME ZONE 'Asia/Qatar')::date-1,current_date,'confirmed',1000,1000,0,'QAR');
INSERT INTO public.journal_entries(entry_number,entry_date,description,reference_type,reference_id,status,total_debit,total_credit) VALUES
('FIX-JE-1',current_date,'Fixture prior invoice','sales_invoice','00000000-0000-0000-0000-000000000010','posted',1000,1000),
('FIX-JE-2',current_date,'Fixture prior invoice','sales_invoice','00000000-0000-0000-0000-000000000011','posted',1000,1000);
DO $$
DECLARE inv uuid:='00000000-0000-0000-0000-000000000010'; inv2 uuid:='00000000-0000-0000-0000-000000000011'; fld uuid:='00000000-0000-0000-0000-000000000012'; d date:=(now() AT TIME ZONE 'Asia/Qatar')::date; req uuid:=gen_random_uuid(); a uuid; b uuid; c uuid; p uuid; p2 uuid; q uuid; failed boolean;
BEGIN
 a:=public.submit_erp_sales_payment(req,inv,400,'cash',d,NULL,NULL,NULL,'standard',NULL);
 IF public.submit_erp_sales_payment(req,inv,400,'cash',d,NULL,NULL,NULL,'standard',NULL)<>a THEN RAISE EXCEPTION 'Request not idempotent'; END IF;
 failed:=false;BEGIN PERFORM public.submit_erp_sales_payment(req,inv,401,'cash',d,NULL,NULL,NULL,'standard',NULL);EXCEPTION WHEN OTHERS THEN failed:=true;END;IF NOT failed THEN RAISE EXCEPTION 'Changed payload replay accepted';END IF;
 failed:=false;BEGIN PERFORM public.approve_payment_submission(a);EXCEPTION WHEN OTHERS THEN failed:=true;END;IF NOT failed THEN RAISE EXCEPTION 'Unverified approval accepted';END IF;
 failed:=false;BEGIN PERFORM public.submit_erp_sales_payment(gen_random_uuid(),inv,601,'cash',d,NULL,NULL,NULL,'standard',NULL);EXCEPTION WHEN OTHERS THEN failed:=true;END;IF NOT failed THEN RAISE EXCEPTION 'Pending reservation not counted';END IF;
 failed:=false;BEGIN PERFORM public.submit_erp_sales_payment(gen_random_uuid(),inv,100,'cheque',d,'CK1','Bank',d+1,'standard',NULL);EXCEPTION WHEN OTHERS THEN failed:=true;END;IF NOT failed THEN RAISE EXCEPTION 'Future cheque accepted';END IF;
 failed:=false;BEGIN PERFORM public.submit_erp_sales_payment(gen_random_uuid(),fld,10,'cash',d,NULL,NULL,NULL,'standard',NULL);EXCEPTION WHEN OTHERS THEN failed:=true;END;IF NOT failed THEN RAISE EXCEPTION 'Field invoice entered ordinary workflow';END IF;
 PERFORM public.verify_payment_submission(a,NULL);PERFORM public.verify_payment_submission(a,NULL);
 p:=public.approve_payment_submission(a);
 IF public.approve_payment_submission(a)<>p OR (SELECT amount_paid FROM sales_invoices WHERE id=inv)<>400 OR (SELECT count(*) FROM sales_payments WHERE invoice_id=inv)<>1 THEN RAISE EXCEPTION 'Approval idempotency failed';END IF;
 IF NOT EXISTS(SELECT 1 FROM journal_entries j JOIN journal_entry_lines l ON j.id=l.entry_id JOIN chart_of_accounts co ON co.id=l.account_id WHERE j.reference_id=p AND j.reference_type='sales_payment' AND j.status='posted' AND co.code='1000' AND l.debit_amount=400 AND l.credit_amount=0) THEN RAISE EXCEPTION 'Cash debit missing';END IF;
 IF NOT EXISTS(SELECT 1 FROM journal_entries j JOIN journal_entry_lines l ON j.id=l.entry_id JOIN chart_of_accounts co ON co.id=l.account_id WHERE j.reference_id=p AND co.code='1200' AND l.credit_amount=400 AND l.debit_amount=0) THEN RAISE EXCEPTION 'AR credit missing';END IF;
 b:=public.submit_erp_sales_payment(gen_random_uuid(),inv,300,'cheque',d,'CK1','Bank',d,'standard',NULL);
 PERFORM public.verify_payment_submission(b,NULL);p2:=public.approve_payment_submission(b);
 IF NOT EXISTS(SELECT 1 FROM journal_entries j JOIN journal_entry_lines l ON j.id=l.entry_id JOIN chart_of_accounts co ON co.id=l.account_id WHERE j.reference_id=p2 AND co.code='1100' AND l.debit_amount=300 AND l.credit_amount=0) OR (SELECT cheque_date FROM sales_payments WHERE id=p2)<>d THEN RAISE EXCEPTION 'Cleared cheque not posted to bank';END IF;
 c:=public.submit_erp_sales_payment(gen_random_uuid(),inv,200,'bank_transfer',d,'FWR-1',NULL,NULL,'fawran',NULL);
 failed:=false;BEGIN PERFORM public.submit_erp_sales_payment(gen_random_uuid(),inv2,200,'bank_transfer',d,'fwr-1','Other Bank',NULL,'standard',NULL);EXCEPTION WHEN unique_violation THEN failed:=true;END;IF NOT failed THEN RAISE EXCEPTION 'Duplicate transfer accepted';END IF;
 PERFORM public.reject_erp_sales_payment(c,'Wrong reference');
 c:=public.submit_erp_sales_payment(gen_random_uuid(),inv,300,'bank_transfer',d,'FWR-2',NULL,NULL,'fawran',NULL);
 PERFORM public.verify_payment_submission(c,NULL);PERFORM public.approve_payment_submission(c);
 IF (SELECT amount_paid FROM sales_invoices WHERE id=inv)<>1000 OR (SELECT count(*) FROM sales_payments WHERE invoice_id=inv)<>3 OR EXISTS(SELECT 1 FROM journal_entries WHERE reference_type='sales_payment' AND (total_debit<>total_credit OR status<>'posted')) THEN RAISE EXCEPTION 'Full settlement or journal totals failed';END IF;
 failed:=false;BEGIN PERFORM public.submit_erp_sales_payment(gen_random_uuid(),inv,1,'cash',d,NULL,NULL,NULL,'standard',NULL);EXCEPTION WHEN OTHERS THEN failed:=true;END;IF NOT failed THEN RAISE EXCEPTION 'Overpayment accepted';END IF;
 failed:=false;BEGIN UPDATE sales_payments SET amount=1 WHERE id=p;EXCEPTION WHEN OTHERS THEN failed:=true;END;IF NOT failed THEN RAISE EXCEPTION 'Posted payments editable';END IF;
 failed:=false;BEGIN UPDATE journal_entries SET description='bad' WHERE reference_id=p;EXCEPTION WHEN OTHERS THEN failed:=true;END;IF NOT failed THEN RAISE EXCEPTION 'Posted payment journal editable';END IF;
 q:=public.submit_payment(50,'cash',NULL,gen_random_uuid(),'QAR',1,d,NULL,NULL,NULL);
 PERFORM public.verify_payment_submission(q,NULL);PERFORM public.approve_payment_submission(q);
 IF NOT EXISTS(SELECT 1 FROM payment_submissions WHERE id=q AND status='approved' AND posted_supplier_payment_id IS NOT NULL) THEN RAISE EXCEPTION 'Supplier path regressed';END IF;
 PERFORM set_config('test.authorized','false',true);
 failed:=false;BEGIN PERFORM public.submit_erp_sales_payment(gen_random_uuid(),inv2,10,'cash',d,NULL,NULL,NULL,'standard',NULL);EXCEPTION WHEN insufficient_privilege THEN failed:=true;END;IF NOT failed THEN RAISE EXCEPTION 'Unauthorized receipt creation';END IF;
 IF has_function_privilege('anon','public.submit_erp_sales_payment(uuid,uuid,numeric,payment_method,date,text,text,date,text,text)','EXECUTE') OR has_function_privilege('authenticated','public.record_payment(text,uuid,numeric,payment_method,date,text,text,text)','EXECUTE') THEN RAISE EXCEPTION 'Unsafe execute grants';END IF;
 RAISE NOTICE 'AR receipts: duplicate request/reference, pending balance, verification, cheque clearance, balanced cash/bank/AR, total balance, rejection, immutable payment and journal, supplier route and permissions passed';
END $$;
GRANT SELECT,INSERT,UPDATE ON public.payment_submissions,public.sales_payments TO authenticated;
SET LOCAL ROLE authenticated;
DO $$
DECLARE failed boolean:=false;
BEGIN
 BEGIN INSERT INTO public.sales_payments(idempotency_key,invoice_id,amount,currency,method) VALUES('bad','00000000-0000-0000-0000-000000000011',10,'QAR','cash');EXCEPTION WHEN insufficient_privilege THEN failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'Direct REST payment bypass accepted';END IF;
 failed:=false;BEGIN UPDATE public.payment_submissions SET status='approved' WHERE invoice_id='00000000-0000-0000-0000-000000000010';EXCEPTION WHEN insufficient_privilege THEN failed:=true;END;
 IF NOT failed THEN RAISE EXCEPTION 'Direct REST approval bypass accepted';END IF;
END $$;
RESET ROLE;
ROLLBACK;
