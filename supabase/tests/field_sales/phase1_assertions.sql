\set ON_ERROR_STOP on
-- SQL-level authorization tests. Every identity and value is synthetic.
INSERT INTO employee_roles(employee_id,role_id)
SELECT e.id,r.id FROM employees e CROSS JOIN roles r
WHERE e.employee_number IN ('R1','R2','SUSP') AND r.name='sales_rep';

-- Inject a second broad permissive policy to prove restrictive safeguards are effective.
CREATE POLICY adversarial_permissive ON rep_stock_custody FOR ALL TO authenticated USING(true) WITH CHECK(true);

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $$ DECLARE s uuid; s2 uuid; n int; BEGIN
 IF (SELECT count(*) FROM employees) <> 1 THEN RAISE EXCEPTION 'FAIL self identity visibility'; END IF;
 IF (SELECT count(*) FROM employee_roles) <> 1 THEN RAISE EXCEPTION 'FAIL role isolation'; END IF;
 IF (SELECT count(*) FROM roles WHERE name='sales_rep') <> 1 THEN RAISE EXCEPTION 'FAIL own role visibility'; END IF;
 IF (SELECT count(*) FROM rep_stock_custody) <> 1 OR (SELECT sum(quantity_held) FROM rep_stock_custody) <> 5 THEN RAISE EXCEPTION 'FAIL custody isolation'; END IF;
 IF (SELECT count(*) FROM commission_records) <> 1 THEN RAISE EXCEPTION 'FAIL commission isolation'; END IF;
 IF (SELECT count(*) FROM customer_visits) <> 1 OR (SELECT count(*) FROM visit_photos) <> 1 THEN RAISE EXCEPTION 'FAIL visits/photos isolation'; END IF;
 UPDATE rep_stock_custody SET quantity_held=999; GET DIAGNOSTICS n=ROW_COUNT;
 IF n <> 0 THEN RAISE EXCEPTION 'FAIL direct custody manipulation'; END IF;
 BEGIN
   INSERT INTO rep_stock_custody(employee_id,variant_id,quantity_held) VALUES ('00000000-0000-0000-0000-000000000002',gen_random_uuid(),999);
   RAISE EXCEPTION 'FAIL custody insert';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (public.erp_field_sales_capabilities()->>'sessions')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL capabilities'; END IF;
 IF (public.erp_field_sales_capabilities()->>'invoices')::boolean IS DISTINCT FROM false THEN RAISE EXCEPTION 'FAIL premature invoice enable'; END IF;
 BEGIN PERFORM public.start_work_session(91,51); RAISE EXCEPTION 'FAIL invalid GPS'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 s:=public.start_work_session(25.3,51.5);
 s2:=public.start_work_session(25.3,51.5);
 IF s IS DISTINCT FROM s2 THEN RAISE EXCEPTION 'FAIL duplicate sessions'; END IF;
 IF (SELECT count(*) FROM rep_work_sessions WHERE status='active') <> 1 THEN RAISE EXCEPTION 'FAIL one open session'; END IF;
 UPDATE rep_work_sessions SET status='closed'; GET DIAGNOSTICS n=ROW_COUNT;
 IF n <> 0 THEN RAISE EXCEPTION 'FAIL direct close bypass'; END IF;
 RAISE NOTICE 'PASS: self identity/role, custody/commission/visit/photo isolation, direct write denial, capability gating, GPS and idempotent start';
END $$;
RESET ROLE;

-- Pass another rep's session ID without exposing its row under RLS.
SELECT id AS first_session FROM rep_work_sessions WHERE employee_id='00000000-0000-0000-0000-000000000002' \gset
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
SELECT set_config('test.other_session', :'first_session',false);
DO $$ BEGIN
 IF (SELECT count(*) FROM rep_work_sessions) <> 0 THEN RAISE EXCEPTION 'FAIL cross-rep session visibility'; END IF;
 BEGIN PERFORM public.end_work_session(current_setting('test.other_session')::uuid);
   RAISE EXCEPTION 'FAIL cross-rep close';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.start_work_session(NULL,NULL);
 IF (SELECT count(*) FROM rep_work_sessions) <> 1 THEN RAISE EXCEPTION 'FAIL own session'; END IF;
 RAISE NOTICE 'PASS: another rep cannot see or close first rep session';
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $$ DECLARE s uuid; BEGIN
 s:=current_setting('test.other_session')::uuid;
 PERFORM public.end_work_session(s,25.4,51.6,'Synthetic closing');
 PERFORM public.end_work_session(s);
 IF NOT EXISTS(SELECT 1 FROM rep_work_sessions WHERE id=s AND status='closed' AND end_lat=25.4 AND end_lng=51.6) THEN RAISE EXCEPTION 'FAIL close or retry changed record'; END IF;
 IF public.start_work_session(NULL,NULL)=s THEN RAISE EXCEPTION 'FAIL new session after closing'; END IF;
 RAISE NOTICE 'PASS: own end, idempotent retry, next start';
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $$ BEGIN
 IF (SELECT count(*) FROM rep_stock_custody) <> 2 THEN RAISE EXCEPTION 'FAIL owner visibility'; END IF;
 IF (SELECT count(*) FROM rep_work_sessions) <> 3 THEN RAISE EXCEPTION 'FAIL owner work visibility'; END IF;
 BEGIN PERFORM public.start_work_session(NULL,NULL); RAISE EXCEPTION 'FAIL owner not assigned rep'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: owner overview, no implicit representative role';
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
DO $$ BEGIN
 IF (SELECT count(*) FROM rep_stock_custody) <> 0 OR (SELECT count(*) FROM commission_records) <> 0 THEN RAISE EXCEPTION 'FAIL unrelated role isolation'; END IF;
 BEGIN PERFORM public.start_work_session(NULL,NULL); RAISE EXCEPTION 'FAIL viewer session'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: unrelated viewer forbidden';
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
DO $$ BEGIN
 IF (SELECT count(*) FROM rep_stock_custody) <> 0 THEN RAISE EXCEPTION 'FAIL suspended access'; END IF;
 BEGIN PERFORM public.start_work_session(NULL,NULL); RAISE EXCEPTION 'FAIL suspended session'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: suspended employee forbidden';
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.start_work_session(NULL,NULL); RAISE EXCEPTION 'FAIL anonymous call'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM 1 FROM rep_stock_custody; RAISE EXCEPTION 'FAIL anonymous table grant'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: anonymous denied';
END $$;
RESET ROLE;
SELECT 'FIELD SALES PHASE 1 TESTS PASSED' AS result;
