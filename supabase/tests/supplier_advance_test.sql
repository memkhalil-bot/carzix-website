DO $$
DECLARE
 p uuid:='51000000-0000-0000-0000-000000000001'; other_po uuid:='51000000-0000-0000-0000-000000000002';
 a uuid:='52000000-0000-0000-0000-000000000001'; b uuid:='52000000-0000-0000-0000-000000000002';
 invoice uuid:='53000000-0000-0000-0000-000000000001'; other_invoice uuid:='53000000-0000-0000-0000-000000000002';
 app uuid:='54000000-0000-0000-0000-000000000001'; app2 uuid:='54000000-0000-0000-0000-000000000002';
 supplier uuid:='50000000-0000-0000-0000-000000000001'; advance_account uuid; je uuid; other_je uuid;
BEGIN
 PERFORM set_config('test.auth','yes',true); PERFORM set_config('test.create','yes',true); PERFORM set_config('test.approve','no',true);
 BEGIN PERFORM record_supplier_advance(a,p,200,'USD','bank_transfer',current_date,'REF'); RAISE EXCEPTION 'expected failure'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('test.approve','yes',true);
 PERFORM record_supplier_advance(a,p,200,'USD','bank_transfer',current_date,'REF');
 IF (SELECT amount_qar FROM supplier_advances WHERE id=a) IS DISTINCT FROM 740::numeric THEN RAISE EXCEPTION 'advance snapshot incorrect'; END IF;
 SELECT id INTO advance_account FROM chart_of_accounts WHERE code='1410';
 IF NOT EXISTS(SELECT 1 FROM journal_entry_lines l JOIN supplier_advances ad ON ad.journal_entry_id=l.entry_id WHERE ad.id=a AND l.account_id=advance_account AND l.debit_amount=740) THEN RAISE EXCEPTION 'advance not asset'; END IF;
 IF NOT EXISTS(SELECT 1 FROM journal_entry_lines l JOIN supplier_advances ad ON ad.journal_entry_id=l.entry_id WHERE ad.id=a AND l.account_id='20000000-0000-0000-0000-000000000002' AND l.credit_amount=740) THEN RAISE EXCEPTION 'bank not credited'; END IF;
 PERFORM record_supplier_advance(a,p,200,'USD','bank_transfer',current_date,'REF');
 IF (SELECT count(*) FROM supplier_advances WHERE id=a)<>1 THEN RAISE EXCEPTION 'duplicate advance'; END IF;
 BEGIN PERFORM record_supplier_advance(b,p,900,'USD','cash',current_date,'SECOND'); RAISE EXCEPTION 'expected failure'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'ADVANCE_EXCEEDS_ORDER' THEN RAISE; END IF; END;
 UPDATE company_settings SET usd_to_qar_rate=4;
 BEGIN PERFORM record_supplier_advance(b,p,10,'USD','cash',current_date,'SECOND'); RAISE EXCEPTION 'expected failure'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'ADVANCE_FX_REVIEW_REQUIRED' THEN RAISE; END IF; END;
 UPDATE company_settings SET usd_to_qar_rate=3.7;
 INSERT INTO supplier_invoices(id,si_number,po_id,grn_id,supplier_id,status,currency,exchange_rate,total_amount,amount_paid,journal_entry_id,invoice_date) VALUES(invoice,'SI-FIXTURE',p,NULL,supplier,'draft','QAR',3.7,3700,0,NULL,current_date);
 BEGIN PERFORM apply_supplier_advance(app,a,invoice,100,current_date); RAISE EXCEPTION 'expected failure'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'ADVANCE_INVOICE_NOT_POSTED' THEN RAISE; END IF; END;
 INSERT INTO journal_entries(entry_number,status,entry_date,description,reference_type,reference_id,total_debit,total_credit)
 VALUES('FIXTURE-SI','posted',current_date,'Invoice','grn_confirm',invoice,3700,3700) RETURNING id INTO je;
 UPDATE supplier_invoices SET journal_entry_id=je,status='received' WHERE id=invoice;
 INSERT INTO journal_entries(entry_number,status,entry_date,description,reference_type,reference_id,total_debit,total_credit)
 VALUES('FIXTURE-SI-2','posted',current_date,'Other invoice','grn_confirm',other_invoice,1850,1850) RETURNING id INTO other_je;
 INSERT INTO supplier_invoices(id,si_number,po_id,grn_id,supplier_id,status,currency,exchange_rate,total_amount,amount_paid,journal_entry_id,invoice_date) VALUES(other_invoice,'SI-OTHER',other_po,NULL,supplier,'received','QAR',3.7,1850,0,other_je,current_date);
 BEGIN PERFORM apply_supplier_advance(app,a,other_invoice,100,current_date); RAISE EXCEPTION 'expected failure'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'ADVANCE_WRONG_ORDER' THEN RAISE; END IF; END;
 BEGIN PERFORM record_supplier_advance(b,p,100,'QAR','cash',current_date,'REF2'); RAISE EXCEPTION 'expected failure'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'ADVANCE_USE_POSTED_INVOICE' THEN RAISE; END IF; END;
 BEGIN PERFORM apply_supplier_advance(app,a,invoice,741,current_date); RAISE EXCEPTION 'expected failure'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'ADVANCE_EXCEEDS_BALANCE' THEN RAISE; END IF; END;
 PERFORM apply_supplier_advance(app,a,invoice,400,current_date);
 PERFORM apply_supplier_advance(app,a,invoice,400,current_date);
 IF (SELECT amount_due FROM supplier_invoices WHERE id=invoice) IS DISTINCT FROM 3300::numeric OR
    (SELECT remaining_qar FROM supplier_advances WHERE id=a) IS DISTINCT FROM 340::numeric THEN RAISE EXCEPTION 'partial settlement wrong'; END IF;
 PERFORM apply_supplier_advance(app2,a,invoice,340,current_date);
 IF (SELECT amount_due FROM supplier_invoices WHERE id=invoice) IS DISTINCT FROM 2960::numeric OR
    (SELECT remaining_qar FROM supplier_advances WHERE id=a) IS DISTINCT FROM 0::numeric OR
    (SELECT count(*) FROM supplier_advance_applications WHERE advance_id=a)<>2 THEN RAISE EXCEPTION 'final advance settlement wrong'; END IF;
 IF EXISTS(SELECT 1 FROM journal_entry_lines l JOIN supplier_advance_applications s ON s.journal_entry_id=l.entry_id WHERE l.account_id IN('20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002')) THEN RAISE EXCEPTION 'settlement moved cash again'; END IF;
 IF (SELECT sum(l.debit_amount) FROM journal_entry_lines l JOIN supplier_advance_applications s ON s.journal_entry_id=l.entry_id WHERE l.account_id='20000000-0000-0000-0000-000000000005') IS DISTINCT FROM 740::numeric THEN RAISE EXCEPTION 'payable debit wrong'; END IF;
 IF (SELECT sum(l.credit_amount) FROM journal_entry_lines l JOIN supplier_advance_applications s ON s.journal_entry_id=l.entry_id WHERE l.account_id=advance_account) IS DISTINCT FROM 740::numeric THEN RAISE EXCEPTION 'advance asset credit wrong'; END IF;
 IF has_function_privilege('anon','record_supplier_advance(uuid,uuid,numeric,currency_code,payment_method,date,text)','EXECUTE') OR has_table_privilege('authenticated','supplier_advances','INSERT') THEN RAISE EXCEPTION 'direct/anonymous finance write allowed'; END IF;
 RAISE NOTICE 'Supplier advance contract passed: permission, asset/bank journal, FX, cap, draft/wrong PO rejection, idempotent partial/full application and no second cash movement';
END $$;
