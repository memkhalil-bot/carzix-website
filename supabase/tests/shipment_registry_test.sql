BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000001',true);
SELECT erp_register_shipment('Shipment A','CONT-1',NULL,NULL,ARRAY['10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002']::uuid[]);
DO $$ DECLARE v jsonb:=erp_shipment_overview()->0; BEGIN
 IF (v->>'order_total_qar')::numeric<>470 OR (v->>'posted_invoice_qar')::numeric<>370 OR (v->>'outstanding_qar')::numeric<>185 OR (v->>'unused_advance_qar')::numeric<>20 OR (v->>'confirmed_receipts')::int<>1 THEN RAISE EXCEPTION 'Incorrect shipment figures %',v; END IF;
 BEGIN PERFORM erp_register_shipment('Duplicate','',NULL,NULL,ARRAY['10000000-0000-0000-0000-000000000001']::uuid[]); RAISE EXCEPTION 'Duplicate PO allowed'; EXCEPTION WHEN unique_violation THEN NULL; END;
 IF jsonb_array_length(erp_shipment_overview())<>1 THEN RAISE EXCEPTION 'Partial duplicate shipment'; END IF;
 BEGIN PERFORM erp_register_shipment('Draft','',NULL,NULL,ARRAY['10000000-0000-0000-0000-000000000003']::uuid[]); RAISE EXCEPTION 'Draft PO accepted' USING ERRCODE='XX000'; EXCEPTION WHEN raise_exception THEN NULL; END;
END $$;
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000002',true);
DO $$ BEGIN
 BEGIN PERFORM erp_shipment_overview(); RAISE EXCEPTION 'Rep shipment read allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM erp_register_shipment('Rep','',NULL,NULL,ARRAY['10000000-0000-0000-0000-000000000003']::uuid[]); RAISE EXCEPTION 'Rep shipment create allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000001',true);
SELECT erp_set_employee_roles('00000000-0000-0000-0000-000000000002',ARRAY['warehouse']);
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000002',true);
DO $$ DECLARE v jsonb:=erp_shipment_overview()->0; BEGIN
 IF v->>'order_total_qar' IS NOT NULL OR v->>'posted_invoice_qar' IS NOT NULL OR v->>'outstanding_qar' IS NOT NULL OR v->>'unused_advance_qar' IS NOT NULL THEN RAISE EXCEPTION 'Warehouse financial leak'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
