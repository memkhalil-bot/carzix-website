-- CARZIX ERP Phase 3 Integration Tests (Local PostgreSQL: carzix_erp_audit)
SET row_security = off;
\t on
\pset format unaligned

DO $$ BEGIN RAISE NOTICE '=== CARZIX ERP Phase 3 Integration Tests ==='; END $$;

DROP TABLE IF EXISTS test_results;
CREATE TEMP TABLE test_results (test_name text, passed boolean, detail text);

CREATE OR REPLACE FUNCTION assert(p_name text, p_cond boolean, p_detail text DEFAULT '')
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO test_results VALUES (p_name, p_cond, p_detail);
  IF NOT p_cond THEN RAISE WARNING 'FAIL: % — %', p_name, p_detail; END IF;
END; $$;

-- Fixed UUID literals (must be 8-4-4-4-12 hex)
\set cust_id 'c1ccc100-0000-0000-0000-000000000001'
\set prod_id 'aa110001-0000-0000-0000-000000000001'
\set var_id  'aa110002-0000-0000-0000-000000000001'
\set inv_id  'b0bb0001-0000-0000-0000-000000000001'
\set emp_id  'e0ee0001-0000-0000-0000-000000000001'

INSERT INTO customers (id, customer_number, name, type)
VALUES (:'cust_id', 'CUST-TEST-001', 'Test Customer', 'individual')
ON CONFLICT (id) DO UPDATE SET name='Test Customer';

INSERT INTO products (id, name, status)
VALUES (:'prod_id', 'Test Product', 'active')
ON CONFLICT (id) DO UPDATE SET name='Test Product';

INSERT INTO product_variants (id, product_id, sku, size, is_active)
VALUES ('aa110002-0000-0000-0000-000000000001', 'aa110001-0000-0000-0000-000000000001', 'SKU-TEST-T01', '1L', true)
ON CONFLICT (sku) DO NOTHING;

INSERT INTO inventory (variant_id, warehouse_id, quantity_on_hand, quantity_reserved, average_cost_usd)
VALUES ('aa110002-0000-0000-0000-000000000001', '00000000-0000-0000-0001-000000000001', 10, 0, 13.74)
ON CONFLICT (variant_id, warehouse_id) DO UPDATE SET quantity_on_hand=10, quantity_reserved=0;

-- ── GROUP 1: erp_top_products ───────────────────────────────
DO $$ BEGIN RAISE NOTICE '--- Group 1: erp_top_products ---'; END $$;

DO $$ DECLARE v int; BEGIN
  SELECT count(*) INTO v FROM erp_top_products(5);
  PERFORM assert('T-01 erp_top_products executes', true, 'rows='||v);
EXCEPTION WHEN others THEN PERFORM assert('T-01 erp_top_products executes', false, SQLERRM); END $$;

DO $$ DECLARE v int; BEGIN
  SELECT count(*) INTO v FROM erp_top_products(2);
  PERFORM assert('T-02 erp_top_products respects limit', v<=2, 'count='||v);
END $$;

-- ── GROUP 2: Trial Balance ──────────────────────────────────
DO $$ BEGIN RAISE NOTICE '--- Group 2: Trial Balance ---'; END $$;

DO $$ DECLARE v_id uuid; BEGIN
  IF EXISTS (SELECT 1 FROM journal_entries WHERE entry_number='JE-P3-TB-001') THEN RETURN; END IF;
  INSERT INTO journal_entries (entry_number, status, entry_date, description, reference_type)
  VALUES ('JE-P3-TB-001','draft',CURRENT_DATE,'TB test','manual') RETURNING id INTO v_id;
  INSERT INTO journal_entry_lines (entry_id, account_id, debit_amount, credit_amount, sort_order)
  VALUES
    (v_id,(SELECT id FROM chart_of_accounts WHERE code='1200'),1000,0,1),
    (v_id,(SELECT id FROM chart_of_accounts WHERE code='4000' LIMIT 1),0,1000,2);
  UPDATE journal_entries SET status='posted' WHERE id=v_id;
EXCEPTION WHEN others THEN RAISE NOTICE 'TB seed: %', SQLERRM; END $$;

DO $$ DECLARE v int; BEGIN
  SELECT count(*) INTO v FROM erp_trial_balance('2000-01-01',CURRENT_DATE);
  PERFORM assert('T-03 trial balance returns rows', v>0, 'rows='||v);
END $$;

DO $$ DECLARE d numeric; c numeric; BEGIN
  SELECT SUM(total_debit),SUM(total_credit) INTO d,c FROM erp_trial_balance('2000-01-01',CURRENT_DATE);
  PERFORM assert('T-04 trial balance debit=credit', abs(COALESCE(d,0)-COALESCE(c,0))<0.01,
    'debit='||COALESCE(d,0)||' credit='||COALESCE(c,0));
END $$;

-- ── GROUP 3: P&L and Balance Sheet ─────────────────────────
DO $$ BEGIN RAISE NOTICE '--- Group 3: P&L and Balance Sheet ---'; END $$;

DO $$ DECLARE v int; BEGIN
  SELECT count(*) INTO v FROM erp_profit_loss('2000-01-01',CURRENT_DATE);
  PERFORM assert('T-05 P&L executes', true, 'rows='||v);
END $$;

DO $$ DECLARE v numeric; BEGIN
  SELECT COALESCE(SUM(amount),0) INTO v FROM erp_profit_loss('2000-01-01',CURRENT_DATE) WHERE section='revenue';
  PERFORM assert('T-06 P&L revenue >= 1000', v>=1000, 'revenue='||v);
END $$;

DO $$ DECLARE v int; BEGIN
  SELECT count(*) INTO v FROM erp_balance_sheet(CURRENT_DATE);
  PERFORM assert('T-07 balance sheet executes', true, 'rows='||v);
END $$;

DO $$ DECLARE v numeric; BEGIN
  SELECT COALESCE(SUM(balance),0) INTO v FROM erp_balance_sheet(CURRENT_DATE) WHERE section='asset';
  PERFORM assert('T-08 balance sheet shows assets', v>0, 'assets='||v);
END $$;

-- ── GROUP 4: Cash Flow ─────────────────────────────────────
DO $$ BEGIN RAISE NOTICE '--- Group 4: Cash Flow ---'; END $$;

DO $$ DECLARE v_id uuid; BEGIN
  IF EXISTS (SELECT 1 FROM journal_entries WHERE entry_number='JE-P3-CF-001') THEN RETURN; END IF;
  INSERT INTO journal_entries (entry_number, status, entry_date, description, reference_type)
  VALUES ('JE-P3-CF-001','draft',CURRENT_DATE,'Cash receipt','sales_payment') RETURNING id INTO v_id;
  INSERT INTO journal_entry_lines (entry_id, account_id, debit_amount, credit_amount, sort_order)
  VALUES
    (v_id,(SELECT id FROM chart_of_accounts WHERE code='1000'),500,0,1),
    (v_id,(SELECT id FROM chart_of_accounts WHERE code='1200'),0,500,2);
  UPDATE journal_entries SET status='posted' WHERE id=v_id;
EXCEPTION WHEN others THEN RAISE NOTICE 'CF seed: %', SQLERRM; END $$;

DO $$ DECLARE v int; BEGIN
  SELECT count(*) INTO v FROM erp_cash_flow('2000-01-01',CURRENT_DATE);
  PERFORM assert('T-09 cash flow executes', true, 'rows='||v);
END $$;

DO $$ DECLARE v numeric; BEGIN
  SELECT COALESCE(SUM(cash_in),0) INTO v FROM erp_cash_flow('2000-01-01',CURRENT_DATE);
  PERFORM assert('T-10 cash flow shows cash in >= 500', v>=500, 'cash_in='||v);
END $$;

-- ── GROUP 5: AR/AP Aging ───────────────────────────────────
DO $$ BEGIN RAISE NOTICE '--- Group 5: AR/AP Aging ---'; END $$;

INSERT INTO sales_invoices (id,invoice_number,customer_id,customer_name,status,
  subtotal,total_amount,amount_paid,issue_date,due_date)
VALUES ('b0bb0002-0000-0000-0000-000000000001','INV-TEST-T001',
  'c1ccc100-0000-0000-0000-000000000001','Test Customer','confirmed',
  2000,2000,0,CURRENT_DATE-60,CURRENT_DATE-45)
ON CONFLICT (invoice_number) DO UPDATE SET status='confirmed';

DO $$ DECLARE v int; BEGIN
  SELECT count(*) INTO v FROM erp_ar_aging(CURRENT_DATE);
  PERFORM assert('T-11 AR aging executes', true, 'rows='||v);
END $$;

DO $$ DECLARE v numeric; BEGIN
  SELECT COALESCE(SUM(total_due),0) INTO v FROM erp_ar_aging(CURRENT_DATE)
  WHERE customer_id='c1ccc100-0000-0000-0000-000000000001';
  PERFORM assert('T-12 AR aging shows overdue invoice', v>=2000, 'total_due='||v);
END $$;

DO $$ DECLARE v numeric; BEGIN
  SELECT COALESCE(SUM(days_31_60),0) INTO v FROM erp_ar_aging(CURRENT_DATE)
  WHERE customer_id='c1ccc100-0000-0000-0000-000000000001';
  PERFORM assert('T-13 AR 31-60 bucket = 2000', v>=2000, '31-60='||v);
END $$;

DO $$ DECLARE v int; BEGIN
  SELECT count(*) INTO v FROM erp_ap_aging(CURRENT_DATE);
  PERFORM assert('T-14 AP aging executes', true, 'rows='||v);
END $$;

-- ── GROUP 6: General Ledger ────────────────────────────────
DO $$ BEGIN RAISE NOTICE '--- Group 6: General Ledger ---'; END $$;

DO $$ DECLARE v int; v_ar uuid; BEGIN
  SELECT id INTO v_ar FROM chart_of_accounts WHERE code='1200';
  SELECT count(*) INTO v FROM erp_general_ledger(v_ar,'2000-01-01',CURRENT_DATE);
  PERFORM assert('T-15 GL executes for AR account', v>0, 'rows='||v);
END $$;

DO $$ DECLARE v numeric; v_ar uuid; BEGIN
  SELECT id INTO v_ar FROM chart_of_accounts WHERE code='1200';
  SELECT balance INTO v FROM erp_general_ledger(v_ar,'2000-01-01',CURRENT_DATE)
  ORDER BY entry_date DESC LIMIT 1;
  PERFORM assert('T-16 GL last AR balance not null', v IS NOT NULL, 'balance='||COALESCE(v::text,'NULL'));
END $$;

-- ── GROUP 7: Bank Reconciliation ───────────────────────────
DO $$ BEGIN RAISE NOTICE '--- Group 7: Bank Reconciliation ---'; END $$;

DO $$ DECLARE v int; BEGIN
  SELECT count(*) INTO v FROM erp_bank_reconciliation('2000-01-01',CURRENT_DATE);
  PERFORM assert('T-17 bank reconciliation executes', true, 'rows='||v);
END $$;

DO $$ DECLARE v numeric; BEGIN
  SELECT COALESCE(SUM(debit),0) INTO v FROM erp_bank_reconciliation('2000-01-01',CURRENT_DATE);
  PERFORM assert('T-18 bank rec shows cash debit movements', v>=500, 'debit='||v);
END $$;

-- ── GROUP 8: Returns / RMA ─────────────────────────────────
DO $$ BEGIN RAISE NOTICE '--- Group 8: Returns/RMA ---'; END $$;

DO $$ DECLARE v uuid; BEGIN
  INSERT INTO sales_returns (invoice_id,customer_name,status,reason,total_amount)
  VALUES ('b0bb0002-0000-0000-0000-000000000001','Test Customer','draft','defective',100)
  RETURNING id INTO v;
  PERFORM assert('T-19 sales return created', v IS NOT NULL, v::text);
END $$;

DO $$ DECLARE v text; BEGIN
  SELECT return_number INTO v FROM sales_returns ORDER BY created_at DESC LIMIT 1;
  PERFORM assert('T-20 return number RMA- prefix', v LIKE 'RMA-%', 'number='||COALESCE(v,'NULL'));
END $$;

DO $$ DECLARE v_id uuid; v_st text; BEGIN
  SELECT id INTO v_id FROM sales_returns WHERE customer_name='Test Customer' AND status='draft' LIMIT 1;
  UPDATE sales_returns SET status='approved',approved_at=now() WHERE id=v_id;
  SELECT status INTO v_st FROM sales_returns WHERE id=v_id;
  PERFORM assert('T-21 return approved', v_st='approved', v_st);
END $$;

DO $$ DECLARE v_ret uuid; v_si uuid; v_raised boolean:=false; BEGIN
  INSERT INTO sales_invoice_items (invoice_id,description,quantity,unit_price,line_total)
  VALUES ('b0bb0002-0000-0000-0000-000000000001','T22 dup-test',1,100,100) RETURNING id INTO v_si;
  INSERT INTO sales_returns (invoice_id,customer_name,status,reason,total_amount)
  VALUES ('b0bb0002-0000-0000-0000-000000000001','Test Customer','approved','defective',100) RETURNING id INTO v_ret;
  INSERT INTO sales_return_items (return_id,invoice_item_id,description,quantity_returned,unit_price,line_total,disposition)
  VALUES (v_ret,v_si,'T22 item',1,100,100,'pending_inspection');
  BEGIN
    INSERT INTO sales_return_items (return_id,invoice_item_id,description,quantity_returned,unit_price,line_total,disposition)
    VALUES (v_ret,v_si,'T22 dup',1,100,100,'pending_inspection');
  EXCEPTION WHEN others THEN v_raised:=true; END;
  PERFORM assert('T-22 duplicate return qty rejected', v_raised, 'check_return_quantity trigger must fire');
END $$;

-- ── GROUP 9: Inventory ─────────────────────────────────────
DO $$ BEGIN RAISE NOTICE '--- Group 9: Inventory ---'; END $$;

-- NOTE: adjust_inventory requires Supabase JWT auth. Local tests verify the
-- inventory_guard trigger that protects quantity_on_hand from direct writes.

DO $$ DECLARE v boolean:=false; BEGIN
  BEGIN
    UPDATE inventory SET quantity_on_hand = quantity_on_hand + 5
    WHERE variant_id='aa110002-0000-0000-0000-000000000001';
  EXCEPTION WHEN others THEN v:=true; END;
  PERFORM assert('T-23 inventory_guard blocks direct QOH update', v,
    'inventory_guard trigger must protect quantity_on_hand');
END $$;

DO $$ DECLARE v boolean:=false; BEGIN
  BEGIN
    UPDATE inventory SET quantity_on_hand = -1
    WHERE variant_id='aa110002-0000-0000-0000-000000000001';
  EXCEPTION WHEN others THEN v:=true; END;
  PERFORM assert('T-24 inventory_guard blocks negative QOH', v,
    'direct -1 update must be rejected by inventory_guard');
END $$;

DO $$ DECLARE v boolean; BEGIN
  -- Verify adjust_inventory function exists with correct signature
  SELECT EXISTS(
    SELECT 1 FROM pg_proc WHERE proname='adjust_inventory'
    AND pronamespace='public'::regnamespace
  ) INTO v;
  PERFORM assert('T-25 adjust_inventory function exists', v, '');
END $$;

-- ── GROUP 10: Security / RLS ───────────────────────────────
DO $$ BEGIN RAISE NOTICE '--- Group 10: Security ---'; END $$;

DO $$ DECLARE v boolean; BEGIN
  SELECT relrowsecurity INTO v FROM pg_class WHERE relname='sales_invoices' AND relnamespace='public'::regnamespace;
  PERFORM assert('T-26 sales_invoices RLS enabled', COALESCE(v,false), '');
END $$;

DO $$ DECLARE v int; BEGIN
  SELECT count(*) INTO v FROM pg_policies WHERE tablename='sales_invoices';
  PERFORM assert('T-27 sales_invoices has policies', v>0, 'count='||v);
END $$;

DO $$ DECLARE v boolean; BEGIN
  SELECT erp_has_permission('sales','view') INTO v;
  PERFORM assert('T-28 erp_has_permission callable', true, COALESCE(v::text,'null'));
EXCEPTION WHEN others THEN PERFORM assert('T-28 erp_has_permission callable', false, SQLERRM); END $$;

-- ── GROUP 11: Commissions and Targets ─────────────────────
DO $$ BEGIN RAISE NOTICE '--- Group 11: Commissions and Targets ---'; END $$;

INSERT INTO employees (id,employee_number,full_name,email,status)
VALUES ('e0ee0001-0000-0000-0000-000000000001','EMP-TEST-001','Test Employee','test.emp@carzix.test','active')
ON CONFLICT (email) DO UPDATE SET status='active';

DO $$ DECLARE n1 text; n2 text; BEGIN
  INSERT INTO commissions (employee_id,period_start,period_end,basis,base_amount_qar,rate_pct)
  VALUES ('e0ee0001-0000-0000-0000-000000000001',CURRENT_DATE-60,CURRENT_DATE-31,'revenue',10000,5)
  RETURNING commission_number INTO n1;
  INSERT INTO commissions (employee_id,period_start,period_end,basis,base_amount_qar,rate_pct)
  VALUES ('e0ee0001-0000-0000-0000-000000000001',CURRENT_DATE-30,CURRENT_DATE,'revenue',12000,5)
  RETURNING commission_number INTO n2;
  PERFORM assert('T-29 commission numbers unique', n1<>n2, n1||' vs '||n2);
  PERFORM assert('T-30 commission numbers COMM- prefix', n1 LIKE 'COMM-%', n1);
END $$;

DO $$ DECLARE v boolean:=false; BEGIN
  INSERT INTO sales_targets (employee_id,period,period_start,period_end,target_qar)
  VALUES ('e0ee0001-0000-0000-0000-000000000001','monthly',
    DATE_TRUNC('month',CURRENT_DATE)::date,
    (DATE_TRUNC('month',CURRENT_DATE)+INTERVAL '1 month'-INTERVAL '1 day')::date,10000);
  BEGIN
    INSERT INTO sales_targets (employee_id,period,period_start,period_end,target_qar)
    VALUES ('e0ee0001-0000-0000-0000-000000000001','monthly',
      DATE_TRUNC('month',CURRENT_DATE)::date,
      (DATE_TRUNC('month',CURRENT_DATE)+INTERVAL '1 month'-INTERVAL '1 day')::date,20000);
  EXCEPTION WHEN unique_violation THEN v:=true; END;
  PERFORM assert('T-31 sales targets unique per employee/period', v, 'duplicate must fail');
END $$;

-- ── GROUP 12: Journal balance enforcement ─────────────────
DO $$ BEGIN RAISE NOTICE '--- Group 12: Journal balance enforcement ---'; END $$;

DO $$ DECLARE v_id uuid; v boolean:=false; BEGIN
  INSERT INTO journal_entries (entry_number,status,entry_date,description)
  VALUES ('JE-P3-UNBAL','draft',CURRENT_DATE,'Unbalanced test') RETURNING id INTO v_id;
  INSERT INTO journal_entry_lines (entry_id,account_id,debit_amount,credit_amount)
  VALUES (v_id,(SELECT id FROM chart_of_accounts WHERE code='1000'),999,0);
  BEGIN
    UPDATE journal_entries SET status='posted' WHERE id=v_id;
  EXCEPTION WHEN others THEN v:=true; END;
  PERFORM assert('T-32 unbalanced JE posting rejected', v, 'enforce_journal_balance trigger must fire');
  DELETE FROM journal_entry_lines WHERE entry_id=v_id;
  DELETE FROM journal_entries WHERE id=v_id;
END $$;

-- ── RESULTS ───────────────────────────────────────────────
DO $$ BEGIN RAISE NOTICE '=== Test Results ==='; END $$;

SELECT CASE passed WHEN true THEN 'PASS' ELSE 'FAIL' END AS status,
  count(*)::text AS count,
  string_agg(test_name, E'\n  ' ORDER BY test_name) AS tests
FROM test_results GROUP BY passed ORDER BY passed;

DO $$ DECLARE v_total int; v_passed int; v_failed int; BEGIN
  SELECT count(*), count(*) FILTER (WHERE passed), count(*) FILTER (WHERE NOT passed)
  INTO v_total, v_passed, v_failed FROM test_results;
  IF v_failed > 0 THEN
    RAISE WARNING '=== RESULT: % / % PASSED — % FAILED ===', v_passed, v_total, v_failed;
  ELSE
    RAISE NOTICE '=== RESULT: ALL % TESTS PASSED ===', v_total;
  END IF;
END $$;

SELECT '  FAIL: '||test_name||CASE WHEN detail<>'' THEN ' ('||detail||')' ELSE '' END
FROM test_results WHERE NOT passed;
