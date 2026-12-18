SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
DO $$ BEGIN
 IF (erp_field_sales_capabilities()->>'invoices')::boolean THEN RAISE EXCEPTION 'FAIL release enabled by default'; END IF;
 BEGIN PERFORM start_work_session(25,51); RAISE EXCEPTION 'FAIL disabled work start'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
-- Test-only activation on disposable database. Never copy this update to production.
UPDATE erp_field_private.release_control SET enabled=true;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
DO $$ DECLARE c jsonb; v uuid; path text; req uuid:='90000000-0000-0000-0000-000000000001'; BEGIN
 IF NOT (erp_field_sales_capabilities()->>'invoices')::boolean THEN RAISE EXCEPTION 'FAIL enabled capability'; END IF;
 c:=erp_field_invoice_catalog('60000000-0000-0000-0000-000000000001');
 IF (c->'custody'->0->>'quantity_held')::numeric<>7 OR (c->'prices'->0->>'unit_price')::numeric<>25 OR c::text LIKE '%average_cost%' THEN RAISE EXCEPTION 'FAIL scoped catalog %',c; END IF;
 PERFORM start_work_session(25,51);
 v:=record_field_visit(req,NULL,'{"name":"API Synthetic Customer","phone":"55500000","contact_name":"Fixture contact"}','prospecting','follow_up','test',NULL,25,51,'test address','Competitor','fixture');
 IF record_field_visit(req,NULL,'{"name":"API Synthetic Customer","phone":"55500000","contact_name":"Fixture contact"}','prospecting','follow_up','test',NULL,25,51,'test address','Competitor','fixture')<>v THEN RAISE EXCEPTION 'FAIL visit retry'; END IF;
 path:='visits/'||v::text||'/90000000-0000-0000-0000-000000000099.jpg';
 INSERT INTO storage.objects(bucket_id,name) VALUES('erp-visit-photos',path);
 PERFORM attach_field_visit_photo(v,path,'fixture');
 IF (SELECT count(*) FROM visit_photos WHERE visit_id=v)<>1 THEN RAISE EXCEPTION 'FAIL photo attachment'; END IF;
 BEGIN INSERT INTO storage.objects(bucket_id,name) VALUES('erp-visit-photos','visits/30000000-0000-0000-0000-000000000002/90000000-0000-0000-0000-000000000098.jpg'); RAISE EXCEPTION 'FAIL other rep photo upload'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN IF (SELECT count(*) FROM erp_field_private.visit_requests)<>1 OR (SELECT count(*) FROM customers)<>2 OR (SELECT count(*) FROM competitor_records)<>1 OR EXISTS(SELECT 1 FROM storage.buckets WHERE public) THEN RAISE EXCEPTION 'FAIL visit atomicity or storage public'; END IF; END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $$ BEGIN IF (SELECT count(*) FROM storage.objects)<>0 THEN RAISE EXCEPTION 'FAIL other rep photo read'; END IF; END $$;
RESET ROLE;
SELECT 'FIELD SALES PHASE 6 TESTS PASSED' AS result;
