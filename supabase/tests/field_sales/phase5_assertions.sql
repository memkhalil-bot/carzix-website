-- Test return of paid and unpaid invoices, reversal consistency, and closing.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $$ DECLARE d date:=(now() AT TIME ZONE 'Asia/Qatar')::date; BEGIN
 BEGIN PERFORM submit_field_day_close(d,0,'test'); RAISE EXCEPTION 'FAIL active session close'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM return_field_invoice('70000000-0000-0000-0000-000000000001','bad',NULL); RAISE EXCEPTION 'FAIL rep refund'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM end_work_session(start_work_session(25,51),25,51,'test end');
 BEGIN PERFORM submit_field_day_close(d,0,'test'); RAISE EXCEPTION 'FAIL unpaid close'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $$ DECLARE paid uuid; unpaid uuid; r uuid; j uuid; s jsonb; BEGIN
 SELECT invoice_id INTO paid FROM rep_invoice_postings WHERE request_id='70000000-0000-0000-0000-000000000001';
 SELECT invoice_id INTO unpaid FROM rep_invoice_postings WHERE request_id='70000000-0000-0000-0000-000000000002';
 BEGIN PERFORM return_field_invoice(paid,'return',NULL); RAISE EXCEPTION 'FAIL paid no refund ref'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN INSERT INTO sales_returns(invoice_id) VALUES(paid); RAISE EXCEPTION 'FAIL generic field return'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 r:=return_field_invoice(paid,'sellable full return','REFUND-TEST');
 IF return_field_invoice(paid,'sellable full return','REFUND-TEST')<>r THEN RAISE EXCEPTION 'FAIL repeat refund'; END IF;
 PERFORM return_field_invoice(unpaid,'unpaid full return',NULL);
 s:=erp_field_sales_summary();
 IF (s->>'today_sales')::numeric<>0 OR (s->>'today_collections')::numeric<>0 OR (s->>'pending_count')::numeric<>0 OR (s->>'month_commission')::numeric<>0 OR (s->>'inventory_value_qar')::numeric<>247.52 THEN RAISE EXCEPTION 'FAIL return metrics %',s; END IF;
 SELECT id INTO j FROM journal_entries WHERE reference_type='field_invoice_return' LIMIT 1;
 BEGIN DELETE FROM journal_entry_lines WHERE entry_id=j; RAISE EXCEPTION 'FAIL return journal mutation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM erp_field_private.invoice_returns)<>2 OR (SELECT count(*) FROM journal_entries)<>6 OR EXISTS(SELECT account_id FROM journal_entry_lines GROUP BY account_id HAVING sum(debit_amount-credit_amount)<>0) THEN RAISE EXCEPTION 'FAIL exact reversal'; END IF;
 IF (SELECT quantity_held FROM rep_stock_custody WHERE employee_id='00000000-0000-0000-0000-000000000002')<>7 THEN RAISE EXCEPTION 'FAIL custody restored'; END IF;
 IF (SELECT count(*) FROM sales_invoices WHERE status='cancelled')<>2 THEN RAISE EXCEPTION 'FAIL invoice status'; END IF;
 IF (SELECT sum(commission_amount) FROM commission_records WHERE source LIKE 'field_%')<>0 THEN RAISE EXCEPTION 'FAIL commission reversal'; END IF;
 RAISE NOTICE 'PASS paid and unpaid full return, exact original ledger reversal, custody and commission restored';
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $$ DECLARE d date:=(now() AT TIME ZONE 'Asia/Qatar')::date; s jsonb; k uuid; sess uuid; BEGIN
 s:=erp_field_close_preview(d);
 IF (s->>'gross')::numeric<>75 OR (s->>'returns')::numeric<>75 OR (s->>'collections')::numeric<>50 OR (s->>'refunds')::numeric<>50 THEN RAISE EXCEPTION 'FAIL closing values %',s; END IF;
 k:=submit_field_day_close(d,1,'count discrepancy');
 BEGIN PERFORM approve_field_day_close(k); RAISE EXCEPTION 'FAIL rep approves close'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $$ DECLARE k uuid; BEGIN SELECT id INTO k FROM daily_closings WHERE field_reconciled;
 BEGIN PERFORM approve_field_day_close(k); RAISE EXCEPTION 'FAIL discrepancy approved'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $$ DECLARE d date:=(now() AT TIME ZONE 'Asia/Qatar')::date; sess uuid; BEGIN
 PERFORM submit_field_day_close(d,0,'recounted');
 sess:=start_work_session(25,51);
 BEGIN PERFORM issue_field_invoice(gen_random_uuid(),'60000000-0000-0000-0000-000000000001',sess,jsonb_build_array(jsonb_build_object('variant_id','20000000-0000-0000-0000-000000000001','quantity',1,'expected_price',25)),'cash',NULL); RAISE EXCEPTION 'FAIL posting after closing'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM end_work_session(sess,25,51,'test');
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $$ DECLARE k uuid; BEGIN SELECT id INTO k FROM daily_closings WHERE field_reconciled;
 PERFORM approve_field_day_close(k); PERFORM approve_field_day_close(k);
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.daily_closings WHERE field_reconciled AND status='approved')<>1 OR (SELECT count(*) FROM sales_invoices)<>2 OR (SELECT count(*) FROM erp_field_private.close_audit)<>3 THEN RAISE EXCEPTION 'FAIL close audit, duplicate approval or post-close rollback'; END IF;
 RAISE NOTICE 'PASS reconciliation discrepancy blocked, correction audited, approval idempotent, no post-close sale';
END $$;
SELECT 'FIELD SALES PHASE 5 TESTS PASSED' AS result;
