BEGIN;
DO $$
DECLARE expense_key uuid:='40000000-0000-0000-0000-000000000099'; cat uuid:='30000000-0000-0000-0000-000000000001';
 acc uuid:='20000000-0000-0000-0000-000000000003'; j uuid; before_count int;
BEGIN
 PERFORM set_config('test.auth','yes',true);
 PERFORM set_config('test.approve','no',true);
 BEGIN PERFORM erp_review_legacy_expense(expense_key,cat,acc,'cash','Reviewed','R1','Checked',true); RAISE EXCEPTION 'expected permission denial'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('test.approve','yes',true);
 BEGIN PERFORM erp_review_legacy_expense(expense_key,cat,acc,'cash','Reviewed','R1','Checked',true); RAISE EXCEPTION 'expected evidence denial'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'EXPENSE_REVIEW_EVIDENCE_REQUIRED' THEN RAISE; END IF; END;
 UPDATE expenses SET receipt_object_path='10000000-0000-0000-0000-000000000001/receipt.pdf' WHERE expenses.id=expense_key;
 BEGIN PERFORM erp_review_legacy_expense(expense_key,cat,acc,'cash','Reviewed','R1','Checked',false); RAISE EXCEPTION 'expected confirmation denial'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'EXPENSE_REVIEW_EVIDENCE_REQUIRED' THEN RAISE; END IF; END;
 SELECT count(*) INTO before_count FROM journal_entries;
 j:=erp_review_legacy_expense(expense_key,cat,acc,'cash','Reviewed','R1','Checked',true);
 IF j IS NULL OR j<>erp_review_legacy_expense(expense_key,cat,acc,'cash','Reviewed','R1','Checked',true)
 OR (SELECT count(*) FROM journal_entries)<>before_count+1 THEN RAISE EXCEPTION 'duplicate or missing journal'; END IF;
 IF NOT EXISTS(SELECT 1 FROM erp_legacy_expense_review WHERE expense_id=expense_key AND original_record->>'description'='Historical' AND journal_id=j)
 OR NOT EXISTS(SELECT 1 FROM expenses e WHERE e.id=expense_key AND e.amount_qar=100 AND e.description='Reviewed' AND e.journal_entry_id=j)
 OR (SELECT sum(debit_amount) FROM journal_entry_lines WHERE entry_id=j)<>100
 OR (SELECT sum(credit_amount) FROM journal_entry_lines WHERE entry_id=j)<>100 THEN RAISE EXCEPTION 'incorrect audit or journal'; END IF;
 IF has_function_privilege('anon','erp_review_legacy_expense(uuid,uuid,uuid,payment_method,text,text,text,boolean)','EXECUTE') THEN RAISE EXCEPTION 'anonymous review'; END IF;
END $$;
ROLLBACK;
