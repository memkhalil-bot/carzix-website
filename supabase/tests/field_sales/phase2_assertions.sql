\set ON_ERROR_STOP on
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $$ DECLARE h uuid; again uuid; ret uuid; bad uuid; cancelled uuid;
 v1 constant uuid:='20000000-0000-0000-0000-000000000001';
 v2 constant uuid:='20000000-0000-0000-0000-000000000002';
 emp constant uuid:='00000000-0000-0000-0000-000000000002';
 wh constant uuid:='40000000-0000-0000-0000-000000000001';
 req constant uuid:='50000000-0000-0000-0000-000000000001';
BEGIN
 h:=create_rep_stock_transfer(req,emp,wh,'to_rep',jsonb_build_array(jsonb_build_object('variant_id',v1,'quantity',4)));
 again:=create_rep_stock_transfer(req,emp,wh,'to_rep',jsonb_build_array(jsonb_build_object('variant_id',v1,'quantity',4)));
 IF h IS DISTINCT FROM again THEN RAISE EXCEPTION 'FAIL creation retry'; END IF;
 BEGIN PERFORM create_rep_stock_transfer(req,emp,wh,'to_rep',jsonb_build_array(jsonb_build_object('variant_id',v1,'quantity',3)));
 RAISE EXCEPTION 'FAIL mismatched idempotency payload'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM confirm_rep_stock_transfer(h);
 PERFORM confirm_rep_stock_transfer(h);
 IF (SELECT quantity_held FROM rep_stock_custody WHERE employee_id=emp AND variant_id=v1)<>9 THEN RAISE EXCEPTION 'FAIL custody inbound'; END IF;
 IF (SELECT count(id) FROM rep_custody_movements WHERE transfer_id=h)<>1 THEN RAISE EXCEPTION 'FAIL duplicate ledger'; END IF;
 ret:=create_rep_stock_transfer(gen_random_uuid(),emp,wh,'from_rep',jsonb_build_array(jsonb_build_object('variant_id',v1,'quantity',2)));
 PERFORM confirm_rep_stock_transfer(ret);
 IF (SELECT quantity_held FROM rep_stock_custody WHERE employee_id=emp AND variant_id=v1)<>7 THEN RAISE EXCEPTION 'FAIL returned custody'; END IF;
 bad:=create_rep_stock_transfer(gen_random_uuid(),emp,wh,'to_rep',jsonb_build_array(jsonb_build_object('variant_id',v1,'quantity',1),jsonb_build_object('variant_id',v2,'quantity',5)));
 BEGIN PERFORM confirm_rep_stock_transfer(bad); RAISE EXCEPTION 'FAIL stock oversell'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF (SELECT quantity_held FROM rep_stock_custody WHERE employee_id=emp AND variant_id=v1)<>7 OR (SELECT count(id) FROM rep_custody_movements WHERE transfer_id=bad)<>0 THEN RAISE EXCEPTION 'FAIL atomic rollback'; END IF;
 cancelled:=create_rep_stock_transfer(gen_random_uuid(),emp,wh,'to_rep',jsonb_build_array(jsonb_build_object('variant_id',v1,'quantity',1)));
 PERFORM cancel_rep_stock_transfer(cancelled);
 PERFORM cancel_rep_stock_transfer(cancelled);
 BEGIN PERFORM confirm_rep_stock_transfer(cancelled); RAISE EXCEPTION 'FAIL cancelled transfer confirmed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM create_rep_stock_transfer(gen_random_uuid(),emp,wh,'to_rep',jsonb_build_array(jsonb_build_object('variant_id',v1,'quantity',1),jsonb_build_object('variant_id',v1,'quantity',1)));
 RAISE EXCEPTION 'FAIL duplicate variant'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM create_rep_stock_transfer(gen_random_uuid(),emp,wh,'to_rep',jsonb_build_array(jsonb_build_object('variant_id',v1,'quantity',-1)));
 RAISE EXCEPTION 'FAIL negative quantity'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM create_rep_stock_transfer(gen_random_uuid(),'00000000-0000-0000-0000-000000000001',wh,'to_rep',jsonb_build_array(jsonb_build_object('variant_id',v1,'quantity',1)));
 RAISE EXCEPTION 'FAIL owner without rep role selected'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 -- Final warehouse 18, reserved 3, therefore only 15 available.
 bad:=create_rep_stock_transfer(gen_random_uuid(),emp,wh,'to_rep',jsonb_build_array(jsonb_build_object('variant_id',v1,'quantity',16)));
 BEGIN PERFORM confirm_rep_stock_transfer(bad); RAISE EXCEPTION 'FAIL reserved stock consumed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 RAISE NOTICE 'PASS: inbound, return, idempotent create/post, input checks, cancelled status, reserved stock, rollback';
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT quantity_on_hand FROM inventory WHERE variant_id='20000000-0000-0000-0000-000000000001')<>18 THEN RAISE EXCEPTION 'FAIL warehouse balance'; END IF;
 IF (SELECT count(*) FROM inventory_transactions)<>2 THEN RAISE EXCEPTION 'FAIL warehouse duplicate/rollback ledger'; END IF;
 IF (SELECT sum(quantity_on_hand*average_cost_usd) FROM inventory)+(SELECT sum(quantity_held*average_cost_usd) FROM rep_stock_custody)<>68 THEN RAISE EXCEPTION 'FAIL total valuation conservation'; END IF;
 RAISE NOTICE 'PASS: total cost 68 USD conserved, warehouse ledger matches two committed transfers';
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
DO $$ BEGIN
 IF (SELECT count(id) FROM rep_stock_transfers)<>0 THEN RAISE EXCEPTION 'FAIL other rep transfer access'; END IF;
 BEGIN PERFORM create_rep_stock_transfer(gen_random_uuid(),'00000000-0000-0000-0000-000000000003','40000000-0000-0000-0000-000000000001','to_rep','[]'::jsonb);
   RAISE EXCEPTION 'FAIL rep creates transfer'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM average_cost_usd FROM rep_stock_custody; RAISE EXCEPTION 'FAIL internal cost visible'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM unit_cost_usd FROM rep_custody_movements; RAISE EXCEPTION 'FAIL movement cost visible'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: unrelated rep cannot access transfers, initiate transfers or read cost';
END $$;
RESET ROLE;
SELECT 'FIELD SALES PHASE 2 TESTS PASSED' AS result;
