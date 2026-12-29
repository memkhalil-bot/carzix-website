DO $$
DECLARE req uuid:='20000000-0000-0000-0000-000000000001'; v uuid; c uuid; v2 uuid; d jsonb:='{"name":"Test prospect","phone":"55512345","contact_name":"Contact","whatsapp":"55512345"}';
BEGIN
 PERFORM set_config('test.role','sales_rep',true);
 PERFORM set_config('test.approve','no',true);
 v:=erp_field_private.record_visit(req,NULL,d,'prospecting',NULL,NULL,NULL,25,51,NULL,NULL,NULL);
 IF v<>erp_field_private.record_visit(req,NULL,d,'prospecting',NULL,NULL,NULL,25,51,NULL,NULL,NULL)
 OR EXISTS(SELECT 1 FROM customers) OR NOT EXISTS(SELECT 1 FROM customer_visits WHERE id=v AND customer_id IS NULL)
 THEN RAISE EXCEPTION 'prospect created early or retry failed'; END IF;
 BEGIN PERFORM erp_customer_registration_queue(); RAISE EXCEPTION 'rep queue exposed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM erp_review_customer_registration(v,true,'No'); RAISE EXCEPTION 'rep approval allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('test.role','owner',true);
 PERFORM set_config('test.approve','yes',true);
 IF NOT EXISTS(SELECT 1 FROM erp_customer_registration_queue() WHERE visit_id=v AND status='pending') THEN RAISE EXCEPTION 'missing queue'; END IF;
 c:=erp_review_customer_registration(v,true,'Verified');
 IF c IS NULL OR c<>erp_review_customer_registration(v,true,'Verified') OR (SELECT count(*) FROM customers)<>1 OR NOT EXISTS(SELECT 1 FROM customer_visits WHERE id=v AND customer_id=c) OR NOT EXISTS(SELECT 1 FROM customer_contacts WHERE customer_id=c) THEN RAISE EXCEPTION 'approval/link/retry failed'; END IF;
 v2:=erp_field_private.record_visit(gen_random_uuid(),NULL,d,'prospecting',NULL,NULL,NULL,25,51,NULL,NULL,NULL);
 BEGIN PERFORM erp_review_customer_registration(v2,true,'Duplicate'); RAISE EXCEPTION 'duplicate allowed'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'CUSTOMER_REVIEW_DUPLICATE' THEN RAISE; END IF; END;
 IF erp_review_customer_registration(v2,true,'Same customer',c)<>c OR (SELECT count(*) FROM customers)<>1 THEN RAISE EXCEPTION 'existing link failed'; END IF;
 v2:=erp_field_private.record_visit(gen_random_uuid(),NULL,d,'prospecting',NULL,NULL,NULL,25,51,NULL,NULL,NULL);
 PERFORM erp_review_customer_registration(v2,false,'Rejected');
 IF NOT EXISTS(SELECT 1 FROM erp_customer_registration_queue() WHERE visit_id=v2 AND status='rejected') OR (SELECT count(*) FROM customers)<>1 THEN RAISE EXCEPTION 'rejection failed'; END IF;
 IF has_function_privilege('anon','erp_customer_registration_queue()','execute') THEN RAISE EXCEPTION 'anonymous queue exposed'; END IF;
END $$;
