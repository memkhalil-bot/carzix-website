BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM role_permissions rp JOIN roles r ON r.id=rp.role_id JOIN permissions p ON p.id=rp.permission_id WHERE r.name='viewer' AND p.resource='employees') THEN RAISE EXCEPTION 'Viewer HR leak'; END IF;
 IF (SELECT count(*) FROM role_permissions rp JOIN roles r ON r.id=rp.role_id JOIN permissions p ON p.id=rp.permission_id WHERE r.name IN ('owner','admin') AND p.resource='employees' AND p.action='approve')<>2 THEN RAISE EXCEPTION 'Payroll approval missing'; END IF;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000002',true);
DO $$ DECLARE s jsonb; BEGIN
 s:=erp_document_settings();
 IF s->>'legal_name_en'<>'Fixture company' OR (s->>'usd_to_qar_rate')::numeric<>3.7 OR s ? 'signature_url' OR s ? 'next_invoice_number' THEN RAISE EXCEPTION 'Unsafe document data: %',s; END IF;
 IF EXISTS(SELECT 1 FROM company_settings) THEN RAISE EXCEPTION 'Full settings exposed'; END IF;
 BEGIN PERFORM erp_executive_operating_metrics(); RAISE EXCEPTION 'Rep executive access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000001',true);
DO $$ DECLARE m jsonb; BEGIN
 m:=erp_executive_operating_metrics();
 IF (m->>'total_customers')::int<>2 OR (m->>'active_customers_30d')::int<>1 OR (m->>'pending_invoices')::int<>1 OR (m->>'overdue_invoices')::int<>1 OR (m->>'inventory_value_usd')::numeric<>20 OR (m->'top_products'->0->>'revenue_qar')::numeric<>37 OR jsonb_array_length(m->'top_products')<>1 THEN RAISE EXCEPTION 'Executive metrics mismatch %',m; END IF;
 BEGIN INSERT INTO employee_permission_overrides(employee_id,resource,action,granted) VALUES ('00000000-0000-0000-0000-000000000002','not_registered','view',true); RAISE EXCEPTION 'Unknown permission accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
SELECT erp_set_employee_roles('00000000-0000-0000-0000-000000000002',ARRAY['finance']);
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000002',true);
DO $$ BEGIN
 IF (erp_document_settings()->>'usd_to_qar_rate')::numeric<>3.7 THEN RAISE EXCEPTION 'Accountant rate missing'; END IF;
 IF EXISTS(SELECT 1 FROM company_settings) OR erp_has_permission('employees','view') THEN RAISE EXCEPTION 'Accountant excessive access'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM erp_document_settings(); RAISE EXCEPTION 'Anonymous document access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
