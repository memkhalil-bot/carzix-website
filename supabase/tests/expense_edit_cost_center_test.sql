BEGIN;
DO $$
DECLARE e uuid:='40000000-0000-0000-0000-000000000099'; cat uuid:='30000000-0000-0000-0000-000000000001';
 acc uuid:='20000000-0000-0000-0000-000000000003'; center uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
 receipt text:='10000000-0000-0000-0000-000000000001/receipt.pdf'; j uuid;
BEGIN
 PERFORM set_config('test.auth','yes',true);
 PERFORM set_config('test.edit','no',true);
 PERFORM set_config('test.delete','no',true);
 PERFORM set_config('test.approve','yes',true);
 INSERT INTO cost_centers VALUES(center,true);
 BEGIN PERFORM erp_edit_unposted_expense(e,cat,acc,center,NULL,125,'cash',CURRENT_DATE,'Updated','REF',receipt); RAISE EXCEPTION 'missing edit permission guard'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('test.edit','yes',true);
 BEGIN PERFORM erp_edit_unposted_expense(e,cat,acc,other,NULL,125,'cash',CURRENT_DATE,'Updated','REF',receipt); RAISE EXCEPTION 'invalid center permitted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'EXPENSE_COST_CENTER_INVALID' THEN RAISE; END IF; END;
 PERFORM erp_edit_unposted_expense(e,cat,acc,center,NULL,125,'cash',CURRENT_DATE,'Updated','REF',receipt);
 IF NOT EXISTS(SELECT 1 FROM expenses WHERE id=e AND amount_qar=125 AND cost_center_id=center AND journal_entry_id IS NULL AND receipt_object_path=receipt)
 OR NOT EXISTS(SELECT 1 FROM erp_expense_change_audit WHERE expense_id=e AND action='edit' AND original_record->>'description'='Historical') THEN RAISE EXCEPTION 'edit or audit not saved'; END IF;
 j:=erp_review_legacy_expense_with_center(e,cat,acc,center,'cash','Updated','REF','Reviewed',true);
 IF j IS NULL OR j<>erp_review_legacy_expense_with_center(e,cat,acc,center,'cash','Updated','REF','Reviewed',true)
 OR NOT EXISTS(SELECT 1 FROM journal_entry_lines WHERE entry_id=j AND debit_amount=125 AND credit_amount=0 AND cost_center_id=center)
 OR NOT EXISTS(SELECT 1 FROM journal_entry_lines WHERE entry_id=j AND credit_amount=125 AND debit_amount=0 AND cost_center_id IS NULL)
 THEN RAISE EXCEPTION 'incorrect cost center or balanced journal'; END IF;
 PERFORM set_config('test.delete','yes',true);
 BEGIN PERFORM erp_delete_unposted_expense(e); RAISE EXCEPTION 'posted delete permitted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'EXPENSE_NOT_EDITABLE' THEN RAISE; END IF; END;
 BEGIN PERFORM erp_edit_unposted_expense(e,cat,acc,center,NULL,130,'cash',CURRENT_DATE,'Updated','REF',NULL); RAISE EXCEPTION 'posted edit permitted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'EXPENSE_NOT_EDITABLE' THEN RAISE; END IF; END;
 INSERT INTO expenses(id,expense_number,description,amount,amount_qar,currency,exchange_rate,method,status,expense_date) VALUES(other,'DELETE-TEST','Original',10,10,'QAR',1,'cash','approved',CURRENT_DATE);
 PERFORM set_config('test.delete','no',true);
 BEGIN PERFORM erp_delete_unposted_expense(other); RAISE EXCEPTION 'delete permission bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('test.delete','yes',true);
 PERFORM erp_delete_unposted_expense(other);
 IF EXISTS(SELECT 1 FROM expenses WHERE id=other) OR NOT EXISTS(SELECT 1 FROM erp_expense_change_audit WHERE expense_id=other AND action='delete' AND original_record->>'description'='Original') THEN RAISE EXCEPTION 'delete or audit failed'; END IF;
 IF has_function_privilege('anon','erp_delete_unposted_expense(uuid)','EXECUTE') OR has_function_privilege('anon','erp_edit_unposted_expense(uuid,uuid,uuid,uuid,uuid,numeric,payment_method,date,text,text,text)','EXECUTE') OR has_table_privilege('authenticated','erp_expense_change_audit','SELECT') THEN RAISE EXCEPTION 'unexpected privilege'; END IF;
END $$;
ROLLBACK;
