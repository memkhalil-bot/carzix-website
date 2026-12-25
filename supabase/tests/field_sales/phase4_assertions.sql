-- Validate management, audited rate changes and field summary with phase 3 fixture.
GRANT UPDATE,DELETE ON journal_entries,journal_entry_lines TO authenticated;
GRANT SELECT ON journal_entries,journal_entry_lines TO authenticated;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $$ DECLARE r jsonb; rep uuid:='00000000-0000-0000-0000-000000000002'; v uuid:='20000000-0000-0000-0000-000000000001'; j uuid; BEGIN
 r:=erp_field_sales_summary();
 IF (r->>'today_sales')::numeric<>50 OR (r->>'today_collections')::numeric<>50 OR (r->>'month_commission')::numeric<>2.5 OR (r->>'inventory_value_qar')::numeric<>232.96 THEN RAISE EXCEPTION 'FAIL owner totals: %',r; END IF;
 r:=erp_field_management(NULL,0,false);
 IF (r->>'count')::int<>1 OR jsonb_array_length(r->'collections')<>1 OR NOT (r->>'can_set_rates')::boolean THEN RAISE EXCEPTION 'FAIL management list'; END IF;
 PERFORM set_rep_product_commission(rep,v,8,5);
 PERFORM set_rep_product_commission(rep,v,8,8);
 BEGIN PERFORM set_rep_product_commission(rep,v,9,5); RAISE EXCEPTION 'FAIL stale rate write'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM set_rep_product_commission(rep,v,101,8); RAISE EXCEPTION 'FAIL invalid rate'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 r:=erp_field_management(rep,0,true);
 IF (r->'rates'->0->>'rate_pct')::numeric<>8 OR (r->>'count')::int<>0 THEN RAISE EXCEPTION 'FAIL rate or pending list'; END IF;
 SELECT id INTO j FROM journal_entries WHERE reference_type='sales_invoice';
 BEGIN UPDATE journal_entries SET status='reversed' WHERE id=j; RAISE EXCEPTION 'FAIL legacy journal reversal'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM journal_entry_lines WHERE entry_id=j; RAISE EXCEPTION 'FAIL journal lines delete'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS owner totals, rate audit, optimistic lock, journal protections';
END $$;
RESET ROLE;
DO $$ BEGIN IF (SELECT count(*) FROM erp_field_private.commission_rate_audit)<>1 OR (SELECT commission_amount FROM rep_invoice_postings)<>2.5 THEN RAISE EXCEPTION 'FAIL historical commission changed'; END IF; END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
DO $$ DECLARE r jsonb; BEGIN
 r:=erp_field_sales_summary();
 IF (r->>'today_sales')::numeric<>0 OR r->>'inventory_value_qar' IS NOT NULL THEN RAISE EXCEPTION 'FAIL cross rep summary'; END IF;
 BEGIN PERFORM erp_field_management(); RAISE EXCEPTION 'FAIL rep management'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM set_rep_product_commission('00000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001',99,8); RAISE EXCEPTION 'FAIL rep rate change'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $$ DECLARE sess uuid; r jsonb; BEGIN
 sess:=start_work_session(25,51);
 r:=issue_field_invoice('70000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000001',sess,jsonb_build_array(jsonb_build_object('variant_id','20000000-0000-0000-0000-000000000001','quantity',1,'expected_price',25)),'pos','TEST-REF');
 IF (r->>'commission')::numeric<>2 THEN RAISE EXCEPTION 'FAIL new rate'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $$ DECLARE inv uuid; r jsonb; BEGIN
 r:=erp_field_management(NULL,0,true); inv:=(r->'collections'->0->>'invoice_id')::uuid;
 BEGIN PERFORM verify_field_collection(inv,'TEST-REF'); RAISE EXCEPTION 'FAIL duplicate external reference'; EXCEPTION WHEN unique_violation THEN NULL; END;
 r:=erp_field_sales_summary();
 IF (r->>'today_sales')::numeric<>75 OR (r->>'today_collections')::numeric<>50 OR (r->>'pending_collections')::numeric<>25 OR (r->>'month_commission')::numeric<>4.5 THEN RAISE EXCEPTION 'FAIL duplicate reference rollback: %',r; END IF;
 RAISE NOTICE 'PASS duplicate settlement reference rejected and rollback preserved';
END $$;
RESET ROLE;
DO $$ BEGIN IF (SELECT count(*) FROM sales_payments)<>1 OR (SELECT count(*) FROM journal_entries)<>3 THEN RAISE EXCEPTION 'FAIL partial duplicate payment side effects'; END IF; END $$;
SELECT 'FIELD SALES PHASE 4 TESTS PASSED' AS result;
