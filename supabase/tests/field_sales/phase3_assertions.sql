-- Synthetic end-to-end posting and collection assertions.
INSERT INTO rep_product_commission_rates(employee_id,variant_id,rate_pct,approved_by) VALUES('00000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001',5,'00000000-0000-0000-0000-000000000001');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $$
DECLARE sess uuid; req uuid:='70000000-0000-0000-0000-000000000001'; cust uuid:='60000000-0000-0000-0000-000000000001'; v uuid:='20000000-0000-0000-0000-000000000001'; items jsonb; r jsonb;
BEGIN
 sess:=start_work_session(25,51);
 items:=jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',2,'expected_price',25));
 BEGIN PERFORM issue_field_invoice(gen_random_uuid(),cust,sess,jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',2,'expected_price',1)),'pos','TEST-REF'); RAISE EXCEPTION 'FAIL price tampering'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM issue_field_invoice(gen_random_uuid(),cust,sess,jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',99,'expected_price',25)),'pos','TEST-REF'); RAISE EXCEPTION 'FAIL stock overdraw'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM issue_field_invoice(gen_random_uuid(),cust,sess,items,'pos',NULL); RAISE EXCEPTION 'FAIL missing card reference'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 r:=issue_field_invoice(req,cust,sess,items,'pos','TEST-REF');
 IF (r->>'total')::numeric<>50 OR (r->>'commission')::numeric<>2.5 OR (r->>'paid')::boolean THEN RAISE EXCEPTION 'FAIL invoice totals or paid'; END IF;
 IF issue_field_invoice(req,cust,sess,items,'pos','TEST-REF')<>r THEN RAISE EXCEPTION 'FAIL retry'; END IF;
 BEGIN PERFORM issue_field_invoice(req,cust,sess,items,'pos','DIFFERENT'); RAISE EXCEPTION 'FAIL changed request'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM verify_field_collection((r->>'invoice_id')::uuid,'TEST-REF'); RAISE EXCEPTION 'FAIL rep verifies own payment'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE sales_invoices SET status='cancelled' WHERE id=(r->>'invoice_id')::uuid; RAISE EXCEPTION 'FAIL legacy mutation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS server price, stock, commission, two-step collection, replay, mutation guard';
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM sales_invoices)<>1 OR (SELECT count(*) FROM sales_invoice_items)<>1 OR (SELECT count(*) FROM sales_payments)<>0 OR (SELECT amount_due FROM sales_invoices)<>50 THEN RAISE EXCEPTION 'FAIL duplicate or falsely paid'; END IF;
 IF (SELECT quantity_held FROM rep_stock_custody WHERE employee_id='00000000-0000-0000-0000-000000000002')<>5 THEN RAISE EXCEPTION 'FAIL custody balance'; END IF;
 IF (SELECT total_debit FROM journal_entries)<>64.56 OR (SELECT total_credit FROM journal_entries)<>64.56 THEN RAISE EXCEPTION 'FAIL sale and cost journal'; END IF;
 IF (SELECT count(*) FROM commission_records WHERE source LIKE 'field_invoice:%')<>1 THEN RAISE EXCEPTION 'FAIL commission duplicate'; END IF;
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
DO $$ BEGIN
 IF (SELECT count(invoice_id) FROM rep_invoice_postings)<>0 THEN RAISE EXCEPTION 'FAIL other rep visibility'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $$ DECLARE inv uuid; p uuid; BEGIN
 SELECT invoice_id INTO inv FROM rep_invoice_postings;
 BEGIN PERFORM verify_field_collection(inv,'WRONG'); RAISE EXCEPTION 'FAIL wrong reference'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 p:=verify_field_collection(inv,'TEST-REF');
 IF verify_field_collection(inv,'TEST-REF')<>p THEN RAISE EXCEPTION 'FAIL collection retry'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM sales_payments)<>1 OR (SELECT amount_due FROM sales_invoices)<>0 OR (SELECT amount_paid FROM sales_invoices)<>50 THEN RAISE EXCEPTION 'FAIL payment balance'; END IF;
 IF (SELECT count(*) FROM journal_entries)<>2 OR EXISTS(SELECT 1 FROM journal_entries WHERE total_debit<>total_credit OR status<>'posted') THEN RAISE EXCEPTION 'FAIL balanced posting'; END IF;
 IF (SELECT sum(debit_amount-credit_amount) FROM journal_entry_lines l JOIN chart_of_accounts a ON a.id=l.account_id WHERE a.code='1200')<>0 THEN RAISE EXCEPTION 'FAIL receivables balance'; END IF;
 RAISE NOTICE 'PASS one verified payment, balanced journals, zero remaining receivable';
END $$;
SELECT 'FIELD SALES PHASE 3 TESTS PASSED' AS result;
