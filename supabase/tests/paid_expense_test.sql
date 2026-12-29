DO $$
DECLARE
  a uuid:='40000000-0000-0000-0000-000000000001';
  b uuid:='40000000-0000-0000-0000-000000000002';
  cat uuid:='30000000-0000-0000-0000-000000000001';
  acc uuid:='20000000-0000-0000-0000-000000000003';
  rec text:='10000000-0000-0000-0000-000000000001/receipt.pdf';
  j uuid; j2 uuid;
BEGIN
  PERFORM set_config('test.auth','yes',true);
  PERFORM set_config('test.create','yes',true);
  PERFORM set_config('test.approve','no',true);
  IF public.create_paid_erp_expense(a,cat,100,'USD','bank_transfer',current_date,'Office expense',acc,NULL,NULL,'REF',rec)<>a THEN RAISE EXCEPTION 'create failed'; END IF;
  IF NOT EXISTS(SELECT 1 FROM expenses WHERE id=a AND status='pending' AND amount_qar=370 AND receipt_object_path=rec AND account_id=acc) THEN RAISE EXCEPTION 'snapshot, attachment or draft failed'; END IF;
  IF EXISTS(SELECT 1 FROM journal_entries) THEN RAISE EXCEPTION 'premature posting'; END IF;
  BEGIN PERFORM approve_paid_erp_expense(a); RAISE EXCEPTION 'expected refusal'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM create_paid_erp_expense(b,'30000000-0000-0000-0000-000000000002',1,'QAR','cash',current_date,'Stock',acc); RAISE EXCEPTION 'expected refusal'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'EXPENSE_USE_PROCUREMENT' THEN RAISE; END IF; END;
  BEGIN PERFORM create_paid_erp_expense(b,cat,1,'QAR','cash',current_date,'Cost', '20000000-0000-0000-0000-000000000004'); RAISE EXCEPTION 'expected refusal'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'EXPENSE_ACCOUNT_REQUIRED' THEN RAISE; END IF; END;
  BEGIN PERFORM create_paid_erp_expense(b,cat,1,'QAR','cash',current_date,'Receipt',acc,NULL,NULL,NULL,'other/receipt.pdf'); RAISE EXCEPTION 'expected refusal'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'EXPENSE_RECEIPT_INVALID' THEN RAISE; END IF; END;
  UPDATE company_settings SET usd_to_qar_rate=4;
  IF create_paid_erp_expense(a,cat,100,'USD','bank_transfer',current_date,'Office expense',acc,NULL,NULL,'REF',rec)<>a THEN RAISE EXCEPTION 'retry failed'; END IF;
  IF (SELECT amount_qar FROM expenses WHERE id=a)<>370 THEN RAISE EXCEPTION 'historic rate changed'; END IF;
  BEGIN PERFORM create_paid_erp_expense(a,cat,101,'USD','bank_transfer',current_date,'Office expense',acc,NULL,NULL,'REF',rec); RAISE EXCEPTION 'expected refusal'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'EXPENSE_REQUEST_CONFLICT' THEN RAISE; END IF; END;
  PERFORM set_config('test.approve','yes',true);
  j:=approve_paid_erp_expense(a); j2:=approve_paid_erp_expense(a);
  IF j<>j2 OR (SELECT count(*) FROM journal_entries)<>1 THEN RAISE EXCEPTION 'duplicate posting'; END IF;
  IF NOT EXISTS(SELECT 1 FROM expenses WHERE id=a AND journal_entry_id=j AND status='approved') THEN RAISE EXCEPTION 'unlinked posting'; END IF;
  IF (SELECT sum(debit_amount) FROM journal_entry_lines WHERE entry_id=j AND account_id=acc)<>370 OR
     (SELECT sum(credit_amount) FROM journal_entry_lines WHERE entry_id=j AND account_id='20000000-0000-0000-0000-000000000002')<>370 THEN RAISE EXCEPTION 'incorrect expense/bank journal'; END IF;
  PERFORM create_paid_erp_expense(b,cat,50,'QAR','cash',current_date,'Cash expense',acc);
  j2:=approve_paid_erp_expense(b);
  IF NOT EXISTS(SELECT 1 FROM journal_entry_lines WHERE entry_id=j2 AND account_id='20000000-0000-0000-0000-000000000001' AND credit_amount=50) THEN RAISE EXCEPTION 'cash journal wrong'; END IF;
  BEGIN PERFORM approve_paid_erp_expense('40000000-0000-0000-0000-000000000099'); RAISE EXCEPTION 'expected refusal'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'EXPENSE_RECONCILIATION_REQUIRED' THEN RAISE; END IF; END;
  BEGIN UPDATE journal_entry_lines SET debit_amount=0 WHERE entry_id=j; RAISE EXCEPTION 'expected refusal'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'EXPENSE_JOURNAL_IMMUTABLE' THEN RAISE; END IF; END;
  IF has_table_privilege('authenticated','expenses','UPDATE') OR has_table_privilege('authenticated','expenses','INSERT') THEN RAISE EXCEPTION 'direct DML is allowed'; END IF;
  IF has_function_privilege('anon','approve_paid_erp_expense(uuid)','execute') THEN RAISE EXCEPTION 'anonymous approval allowed'; END IF;
  IF (SELECT public FROM storage.buckets WHERE id='erp-expense-receipts') THEN RAISE EXCEPTION 'public receipt bucket'; END IF;
  RAISE NOTICE 'Paid expense contract passed: snapshot, attachment, restrictions, idempotency, cash/bank, legacy safety, immutable journal and privileges';
END $$;
GRANT USAGE ON SCHEMA storage,auth TO authenticated,anon;
GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated,anon;
CREATE POLICY fixture_broad_read ON storage.objects FOR SELECT USING(true);
CREATE POLICY fixture_broad_write ON storage.objects FOR ALL USING(true) WITH CHECK(true);
SET ROLE authenticated;
SELECT set_config('test.auth','yes',false),set_config('test.create','no',false),set_config('test.view','no',false);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='erp-expense-receipts') THEN RAISE EXCEPTION 'unauthorized read'; END IF;
 BEGIN INSERT INTO storage.objects VALUES('erp-expense-receipts','10000000-0000-0000-0000-000000000001/no.pdf'); RAISE EXCEPTION 'unauthorized insert'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('test.create','yes',false);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='erp-expense-receipts') THEN RAISE EXCEPTION 'authorized own read denied'; END IF;
 INSERT INTO storage.objects VALUES('erp-expense-receipts','10000000-0000-0000-0000-000000000001/test.pdf');
 BEGIN INSERT INTO storage.objects VALUES('erp-expense-receipts','other/test.pdf'); RAISE EXCEPTION 'cross-folder write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 DELETE FROM storage.objects WHERE bucket_id='erp-expense-receipts';
 IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE name LIKE '%/test.pdf') THEN RAISE EXCEPTION 'receipt deletion allowed'; END IF;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='erp-expense-receipts') THEN RAISE EXCEPTION 'anonymous receipt read'; END IF;
END $$;
RESET ROLE;
