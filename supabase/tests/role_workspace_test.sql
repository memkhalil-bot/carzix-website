BEGIN;
DO $$BEGIN
 IF (SELECT employee_number FROM employees WHERE id='00000000-0000-0000-0000-000000000002')<>'EMP-002' THEN RAISE EXCEPTION 'Short code failed';END IF;
 INSERT INTO employees(id,auth_user_id,status) VALUES('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000003','active');
 IF (SELECT employee_number FROM employees WHERE id='00000000-0000-0000-0000-000000000003')<>'EMP-003' THEN RAISE EXCEPTION 'Sequence failed';END IF;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000002',true);
DO $$BEGIN
 IF cardinality(erp_current_permissions())<>0 THEN RAISE EXCEPTION 'Representative leaked general permissions';END IF;
 BEGIN PERFORM erp_dashboard_overview(); RAISE EXCEPTION 'Rep dashboard leak';EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM erp_set_employee_roles('00000000-0000-0000-0000-000000000002',ARRAY['admin']); RAISE EXCEPTION 'Role escalation allowed';EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000001',true);
SELECT erp_set_employee_roles('00000000-0000-0000-0000-000000000002',ARRAY['finance','warehouse']);
DO $$BEGIN
 BEGIN PERFORM erp_set_employee_roles('00000000-0000-0000-0000-000000000001',ARRAY['finance']); RAISE EXCEPTION 'Owner role damaged';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000002',true);
DO $$DECLARE p text[]:=erp_current_permissions();BEGIN
 IF NOT ('finance.view'=ANY(p) AND 'inventory.view'=ANY(p) AND 'procurement.view'=ANY(p)) OR 'settings.view'=ANY(p) OR 'employees.view'=ANY(p) THEN RAISE EXCEPTION 'Multi-role grants incorrect: %',p;END IF;
 BEGIN PERFORM erp_dashboard_overview(); RAISE EXCEPTION 'Warehouse/finance global dashboard leak';EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000001',true);
SELECT erp_set_employee_roles('00000000-0000-0000-0000-000000000002',ARRAY['admin']);
SELECT set_config('test.uid','00000000-0000-0000-0000-000000000002',true);
DO $$BEGIN
 IF NOT ('employees.edit'=ANY(erp_current_permissions())) THEN RAISE EXCEPTION 'Manager missing permissions';END IF;
 BEGIN UPDATE employees SET status='suspended' WHERE id='00000000-0000-0000-0000-000000000001'; RAISE EXCEPTION 'Owner suspension allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM erp_set_employee_roles('00000000-0000-0000-0000-000000000003',ARRAY['admin']); RAISE EXCEPTION 'Admin granted admin';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
ROLLBACK;
