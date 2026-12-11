-- ERP Integration Tests
-- Run against isolated local dev database (carzix_erp on PostgreSQL 16)
-- Usage: sudo -u postgres psql carzix_erp -f supabase/erp-tests/001_integration_tests.sql

\set ON_ERROR_STOP on
\echo '========================================================='
\echo 'ERP Integration Test Suite'
\echo '========================================================='

-- ─────────────────────────────────────────────────
-- HELPER: lightweight assert
-- ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION _assert(label text, condition boolean) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF condition THEN
    RAISE NOTICE 'PASS  %', label;
  ELSE
    RAISE EXCEPTION 'FAIL  %', label;
  END IF;
END;
$$;

-- ─────────────────────────────────────────────────
-- SETUP: auth.uid() override + test fixtures
-- (All outside transactions so they persist through test ROLLBACKs)
-- ─────────────────────────────────────────────────

-- Override auth.uid() to read from session GUC so RPCs can resolve an employee
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.test_uid', true), '')::uuid
$$;

-- Test auth user, employee, and customer constants
DO $$
DECLARE
  v_test_auth_id  uuid := '00000000-0000-0000-0099-000000000001';
  v_test_emp_id   uuid := '00000000-0000-0000-0099-000000000002';
  v_test_cust_id  uuid := '00000000-0000-0000-0099-000000000003';
BEGIN
  -- Create auth user (required by employees.auth_user_id FK)
  INSERT INTO auth.users (id, email)
  VALUES (v_test_auth_id, 'erp.test@carzix.local')
  ON CONFLICT (id) DO NOTHING;

  -- Create active employee
  INSERT INTO employees (id, auth_user_id, employee_number, full_name, email, status)
  VALUES (v_test_emp_id, v_test_auth_id, 'TEST-EMP-001', 'Integration Test User', 'erp.test@carzix.local', 'active')
  ON CONFLICT (id) DO NOTHING;

  -- Grant owner role (all permissions)
  INSERT INTO employee_roles (employee_id, role_id)
  VALUES (v_test_emp_id, '00000000-0000-0000-0000-000000000001')
  ON CONFLICT DO NOTHING;

  -- Create test customer
  INSERT INTO customers (id, customer_number, name)
  VALUES (v_test_cust_id, 'TEST-C-001', 'Integration Test Customer')
  ON CONFLICT (id) DO NOTHING;

  RAISE NOTICE 'SETUP fixtures created';
END;
$$;

-- Set employee context for all subsequent RPCs (session-level, persists through ROLLBACKs)
SET app.test_uid = '00000000-0000-0000-0099-000000000001';

-- ─────────────────────────────────────────────────
-- TEST 1: Opening inventory balances exist
-- ─────────────────────────────────────────────────
DO $$
DECLARE
  v_count       int;
  v_total_units numeric;
  v_total_cost  numeric;
BEGIN
  SELECT COUNT(*), SUM(quantity_on_hand), SUM(quantity_on_hand * average_cost_usd)
    INTO v_count, v_total_units, v_total_cost
    FROM inventory;
  PERFORM _assert('T1a: inventory rows exist',  v_count > 0);
  PERFORM _assert('T1b: total units > 0',       v_total_units > 0);
  PERFORM _assert('T1c: total cost > 0',        v_total_cost > 0);
END;
$$;

-- ─────────────────────────────────────────────────
-- TEST 2: adjust_inventory RPC — purchase receipt + quantity increase
-- ─────────────────────────────────────────────────
BEGIN;
DO $$
DECLARE
  v_variant_id  uuid;
  v_wh_id       uuid := '00000000-0000-0000-0001-000000000001';
  v_before_qty  numeric;
  v_after_qty   numeric;
  v_txn_id      uuid;
BEGIN
  SELECT variant_id, quantity_on_hand INTO v_variant_id, v_before_qty
    FROM inventory WHERE warehouse_id = v_wh_id LIMIT 1;

  SELECT adjust_inventory(
    p_variant_id     := v_variant_id,
    p_warehouse_id   := v_wh_id,
    p_quantity       := 10,
    p_txn_type       := 'purchase'::inventory_txn_type,
    p_unit_cost_usd  := 5.00,
    p_reference_type := 'test',
    p_reference_id   := gen_random_uuid(),
    p_note           := 'Integration test T2'
  ) INTO v_txn_id;

  SELECT quantity_on_hand INTO v_after_qty
    FROM inventory WHERE variant_id = v_variant_id AND warehouse_id = v_wh_id;

  PERFORM _assert('T2a: qty increased by 10',  v_after_qty = v_before_qty + 10);
  PERFORM _assert('T2b: txn_id returned',      v_txn_id IS NOT NULL);
END;
$$;
ROLLBACK;

-- ─────────────────────────────────────────────────
-- TEST 3: adjust_inventory — moving weighted average (MWA) calculation
-- ─────────────────────────────────────────────────
BEGIN;
DO $$
DECLARE
  v_variant_id  uuid;
  v_wh_id       uuid := '00000000-0000-0000-0001-000000000001';
  v_q0          numeric;
  v_c0          numeric;
  v_expected    numeric;
  v_actual      numeric;
BEGIN
  SELECT variant_id, quantity_on_hand, average_cost_usd
    INTO v_variant_id, v_q0, v_c0
    FROM inventory WHERE warehouse_id = v_wh_id AND quantity_on_hand > 0 LIMIT 1;

  -- Purchase 20 units at $6.00 → new avg = (q0*c0 + 20*6) / (q0+20)
  v_expected := ROUND((v_q0 * v_c0 + 20 * 6.00) / (v_q0 + 20), 4);

  PERFORM adjust_inventory(
    p_variant_id     := v_variant_id,
    p_warehouse_id   := v_wh_id,
    p_quantity       := 20,
    p_txn_type       := 'purchase'::inventory_txn_type,
    p_unit_cost_usd  := 6.00,
    p_reference_type := 'test',
    p_note           := 'Integration test T3 MWA'
  );

  SELECT ROUND(average_cost_usd, 4) INTO v_actual
    FROM inventory WHERE variant_id = v_variant_id AND warehouse_id = v_wh_id;

  PERFORM _assert('T3: MWA updated correctly after purchase', v_actual = v_expected);
END;
$$;
ROLLBACK;

-- ─────────────────────────────────────────────────
-- TEST 4: inventory guard blocks direct quantity_on_hand update
-- ─────────────────────────────────────────────────
DO $$
DECLARE
  v_raised boolean := FALSE;
  v_inv_id uuid;
BEGIN
  SELECT id INTO v_inv_id FROM inventory LIMIT 1;
  BEGIN
    UPDATE inventory SET quantity_on_hand = 9999 WHERE id = v_inv_id;
  EXCEPTION WHEN OTHERS THEN
    v_raised := TRUE;
  END;
  PERFORM _assert('T4: guard blocks direct quantity_on_hand update', v_raised);
END;
$$;

-- ─────────────────────────────────────────────────
-- TEST 5: reserve_stock — successful reservation
-- ─────────────────────────────────────────────────
BEGIN;
DO $$
DECLARE
  v_wh_id         uuid := '00000000-0000-0000-0001-000000000001';
  v_test_cust_id  uuid := '00000000-0000-0000-0099-000000000003';
  v_variant_id    uuid;
  v_before_res    numeric;
  v_after_res     numeric;
  v_order_id      uuid;
  v_item_id       uuid;
BEGIN
  SELECT variant_id INTO v_variant_id
    FROM inventory
    WHERE warehouse_id = v_wh_id AND (quantity_on_hand - quantity_reserved) >= 2
    LIMIT 1;

  IF v_variant_id IS NULL THEN
    RAISE NOTICE 'SKIP  T5: no inventory with available >= 2';
  ELSE
    SELECT quantity_reserved INTO v_before_res
      FROM inventory WHERE variant_id = v_variant_id AND warehouse_id = v_wh_id;

    -- Create minimal sales order and item to get a valid order_item_id
    INSERT INTO sales_orders (order_number, customer_id, customer_name, status)
    VALUES ('TEST-SO-5-' || floor(random()*1e6)::text, v_test_cust_id, 'Integration Test Customer', 'confirmed')
    RETURNING id INTO v_order_id;

    INSERT INTO sales_order_items (order_id, variant_id, warehouse_id, description, quantity_ordered, unit_price, line_total)
    VALUES (v_order_id, v_variant_id, v_wh_id, 'Test item', 10, 100, 1000)
    RETURNING id INTO v_item_id;

    PERFORM reserve_stock(v_item_id, v_wh_id, 2);

    SELECT quantity_reserved INTO v_after_res
      FROM inventory WHERE variant_id = v_variant_id AND warehouse_id = v_wh_id;

    PERFORM _assert('T5: quantity_reserved increased by 2', v_after_res = v_before_res + 2);
  END IF;
END;
$$;
ROLLBACK;

-- ─────────────────────────────────────────────────
-- TEST 6: reserve_stock — insufficient stock raises error
-- ─────────────────────────────────────────────────
BEGIN;
DO $$
DECLARE
  v_wh_id        uuid := '00000000-0000-0000-0001-000000000001';
  v_test_cust_id uuid := '00000000-0000-0000-0099-000000000003';
  v_variant_id   uuid;
  v_order_id     uuid;
  v_item_id      uuid;
  v_raised       boolean := FALSE;
BEGIN
  SELECT variant_id INTO v_variant_id FROM inventory WHERE warehouse_id = v_wh_id LIMIT 1;

  INSERT INTO sales_orders (order_number, customer_id, customer_name, status)
  VALUES ('TEST-SO-6-' || floor(random()*1e6)::text, v_test_cust_id, 'Integration Test Customer', 'confirmed')
  RETURNING id INTO v_order_id;

  INSERT INTO sales_order_items (order_id, variant_id, warehouse_id, description, quantity_ordered, unit_price, line_total)
  VALUES (v_order_id, v_variant_id, v_wh_id, 'Test item', 1, 100, 100)
  RETURNING id INTO v_item_id;

  BEGIN
    PERFORM reserve_stock(v_item_id, v_wh_id, 999999999);
  EXCEPTION WHEN OTHERS THEN
    v_raised := TRUE;
  END;
  PERFORM _assert('T6: insufficient stock raises error', v_raised);
END;
$$;
ROLLBACK;

-- ─────────────────────────────────────────────────
-- TEST 7: dispatch_delivery_note — inventory deducted
-- ─────────────────────────────────────────────────
BEGIN;
DO $$
DECLARE
  v_wh_id        uuid := '00000000-0000-0000-0001-000000000001';
  v_test_cust_id uuid := '00000000-0000-0000-0099-000000000003';
  v_variant_id   uuid;
  v_before_qty   numeric;
  v_after_qty    numeric;
  v_dn_id        uuid;
  v_dn_status    text;
BEGIN
  SELECT variant_id, quantity_on_hand INTO v_variant_id, v_before_qty
    FROM inventory WHERE warehouse_id = v_wh_id AND quantity_on_hand >= 1
    LIMIT 1;

  IF v_variant_id IS NULL THEN
    RAISE NOTICE 'SKIP  T7: no inventory with quantity >= 1';
  ELSE
    INSERT INTO delivery_notes (dn_number, customer_id, customer_name, warehouse_id, dispatch_date, status)
    VALUES ('TEST-DN-7-' || floor(random()*1e5)::text, v_test_cust_id, 'Integration Test Customer', v_wh_id, CURRENT_DATE, 'picking')
    RETURNING id INTO v_dn_id;

    INSERT INTO delivery_note_items (dn_id, variant_id, description, quantity_ordered, quantity_dispatched)
    VALUES (v_dn_id, v_variant_id, 'Test product', 1, 1);

    PERFORM dispatch_delivery_note(v_dn_id);

    SELECT quantity_on_hand INTO v_after_qty
      FROM inventory WHERE variant_id = v_variant_id AND warehouse_id = v_wh_id;
    SELECT status INTO v_dn_status FROM delivery_notes WHERE id = v_dn_id;

    PERFORM _assert('T7a: dispatch reduces inventory by 1', v_after_qty = v_before_qty - 1);
    PERFORM _assert('T7b: DN status is dispatched',         v_dn_status = 'dispatched');
  END IF;
END;
$$;
ROLLBACK;

-- ─────────────────────────────────────────────────
-- TEST 8: submit_payment → verify → approve workflow
-- ─────────────────────────────────────────────────
BEGIN;
DO $$
DECLARE
  v_test_cust_id  uuid := '00000000-0000-0000-0099-000000000003';
  v_inv_id        uuid;
  v_submission_id uuid;
  v_status        text;
BEGIN
  INSERT INTO sales_invoices (invoice_number, customer_id, customer_name, status, issue_date, due_date, subtotal, total_amount)
  VALUES ('TEST-INV-8-' || floor(random()*1e6)::text, v_test_cust_id, 'Integration Test Customer',
          'confirmed', CURRENT_DATE, CURRENT_DATE + 30, 1000, 1000)
  RETURNING id INTO v_inv_id;

  SELECT submit_payment(
    p_amount        := 1000,
    p_method        := 'bank_transfer'::payment_method,
    p_invoice_id    := v_inv_id,
    p_payment_date  := CURRENT_DATE,
    p_bank_reference := 'TEST-REF-8'
  ) INTO v_submission_id;

  SELECT status INTO v_status FROM payment_submissions WHERE id = v_submission_id;
  PERFORM _assert('T8a: status=pending after submit', v_status = 'pending');

  PERFORM verify_payment_submission(v_submission_id);
  SELECT status INTO v_status FROM payment_submissions WHERE id = v_submission_id;
  PERFORM _assert('T8b: status=verified after verify', v_status = 'verified');

  PERFORM approve_payment_submission(v_submission_id);
  SELECT status INTO v_status FROM payment_submissions WHERE id = v_submission_id;
  PERFORM _assert('T8c: status=approved after approve', v_status = 'approved');
END;
$$;
ROLLBACK;

-- ─────────────────────────────────────────────────
-- TEST 9: apply_credit_note — cannot apply more than balance
-- ─────────────────────────────────────────────────
BEGIN;
DO $$
DECLARE
  v_test_cust_id uuid := '00000000-0000-0000-0099-000000000003';
  v_inv_id       uuid;
  v_cn_id        uuid;
  v_raised       boolean := FALSE;
BEGIN
  INSERT INTO sales_invoices (invoice_number, customer_id, customer_name, status, issue_date, due_date, subtotal, total_amount)
  VALUES ('TEST-INV-9-' || floor(random()*1e6)::text, v_test_cust_id, 'Integration Test Customer',
          'confirmed', CURRENT_DATE, CURRENT_DATE + 30, 500, 500)
  RETURNING id INTO v_inv_id;

  INSERT INTO credit_notes (cn_number, customer_id, customer_name, reason_code, subtotal, total_amount, issue_date, status)
  VALUES ('TEST-CN-9-' || floor(random()*1e6)::text, v_test_cust_id, 'Integration Test Customer',
          'return', 100, 100, CURRENT_DATE, 'confirmed')
  RETURNING id INTO v_cn_id;

  BEGIN
    PERFORM apply_credit_note(v_cn_id, v_inv_id, 200);  -- exceeds total_amount of 100
  EXCEPTION WHEN OTHERS THEN
    v_raised := TRUE;
  END;
  PERFORM _assert('T9: apply_credit_note over balance raises error', v_raised);
END;
$$;
ROLLBACK;

-- ─────────────────────────────────────────────────
-- TEST 10: RLS policies defined on employees table
-- ─────────────────────────────────────────────────
DO $$
DECLARE
  v_policy_count int;
BEGIN
  SELECT COUNT(*) INTO v_policy_count
    FROM pg_policies WHERE tablename = 'employees' AND schemaname = 'public';
  PERFORM _assert('T10: employees table has RLS policies', v_policy_count > 0);
END;
$$;

-- ─────────────────────────────────────────────────
-- TEST 11: financial guard — direct amount_paid update blocked
-- ─────────────────────────────────────────────────
BEGIN;
DO $$
DECLARE
  v_test_cust_id uuid := '00000000-0000-0000-0099-000000000003';
  v_inv_id       uuid;
  v_raised       boolean := FALSE;
BEGIN
  INSERT INTO sales_invoices (invoice_number, customer_id, customer_name, status, issue_date, subtotal, total_amount)
  VALUES ('TEST-INV-11-' || floor(random()*1e6)::text, v_test_cust_id, 'Integration Test Customer',
          'confirmed', CURRENT_DATE, 100, 100)
  RETURNING id INTO v_inv_id;

  BEGIN
    UPDATE sales_invoices SET amount_paid = 99999 WHERE id = v_inv_id;
  EXCEPTION WHEN OTHERS THEN
    v_raised := TRUE;
  END;
  PERFORM _assert('T11: financial guard blocks direct amount_paid update', v_raised);
END;
$$;
ROLLBACK;

-- ─────────────────────────────────────────────────
-- TEST 12: Landed cost apply — status updated to confirmed
-- ─────────────────────────────────────────────────
BEGIN;
DO $$
DECLARE
  v_wh_id       uuid := '00000000-0000-0000-0001-000000000001';
  v_variant_id  uuid;
  v_grn_id      uuid;
  v_grn_item_id uuid;
  v_lc_id       uuid;
  v_lc_status   text;
BEGIN
  SELECT variant_id INTO v_variant_id FROM inventory WHERE warehouse_id = v_wh_id LIMIT 1;

  IF v_variant_id IS NULL THEN
    RAISE NOTICE 'SKIP  T12: no inventory fixture';
  ELSE
    INSERT INTO goods_receipts (grn_number, warehouse_id, receipt_date, status)
    VALUES ('TEST-GRN-12-' || floor(random()*1e6)::text, v_wh_id, CURRENT_DATE, 'confirmed')
    RETURNING id INTO v_grn_id;

    INSERT INTO goods_receipt_items (grn_id, variant_id, quantity_received, unit_cost_usd)
    VALUES (v_grn_id, v_variant_id, 10, 5.00)
    RETURNING id INTO v_grn_item_id;

    INSERT INTO landed_costs (lc_number, grn_id, description, freight_amount_usd, customs_amount_usd,
                              insurance_amount_usd, other_amount_usd, allocation_method, status)
    VALUES ('TEST-LC-12-' || floor(random()*1e6)::text, v_grn_id, 'Test landed cost', 50, 20, 10, 5,
            'by_value', 'draft')
    RETURNING id INTO v_lc_id;

    INSERT INTO landed_cost_lines (lc_id, grn_item_id, variant_id, quantity_received, base_cost_usd)
    VALUES (v_lc_id, v_grn_item_id, v_variant_id, 10, 5.00);

    PERFORM apply_landed_costs(v_lc_id);

    SELECT status INTO v_lc_status FROM landed_costs WHERE id = v_lc_id;
    PERFORM _assert('T12: landed cost applied, status=confirmed', v_lc_status = 'confirmed');
  END IF;
END;
$$;
ROLLBACK;

-- ─────────────────────────────────────────────────
-- TEST 13: Journal entries balance (Dr = Cr)
-- ─────────────────────────────────────────────────
DO $$
DECLARE
  v_unbalanced int;
BEGIN
  SELECT COUNT(*) INTO v_unbalanced
    FROM journal_entries je
    WHERE ABS(
      (SELECT COALESCE(SUM(debit_amount),  0) FROM journal_entry_lines WHERE entry_id = je.id) -
      (SELECT COALESCE(SUM(credit_amount), 0) FROM journal_entry_lines WHERE entry_id = je.id)
    ) > 0.01;
  PERFORM _assert('T13: all journal entries balance (Dr = Cr)', v_unbalanced = 0);
END;
$$;

-- ─────────────────────────────────────────────────
-- TEST 14: Partial delivery reduces inventory by exact dispatched qty
-- ─────────────────────────────────────────────────
BEGIN;
DO $$
DECLARE
  v_wh_id        uuid := '00000000-0000-0000-0001-000000000001';
  v_test_cust_id uuid := '00000000-0000-0000-0099-000000000003';
  v_variant_id   uuid;
  v_before_qty   numeric;
  v_after_qty    numeric;
  v_dn_id        uuid;
BEGIN
  SELECT variant_id, quantity_on_hand INTO v_variant_id, v_before_qty
    FROM inventory WHERE warehouse_id = v_wh_id AND quantity_on_hand >= 3
    LIMIT 1;

  IF v_variant_id IS NULL THEN
    RAISE NOTICE 'SKIP  T14: insufficient stock (need >= 3)';
  ELSE
    INSERT INTO delivery_notes (dn_number, customer_id, customer_name, warehouse_id, dispatch_date, status)
    VALUES ('TEST-DN-14-' || floor(random()*1e6)::text, v_test_cust_id, 'Integration Test Customer', v_wh_id, CURRENT_DATE, 'picking')
    RETURNING id INTO v_dn_id;

    INSERT INTO delivery_note_items (dn_id, variant_id, description, quantity_ordered, quantity_dispatched)
    VALUES (v_dn_id, v_variant_id, 'Test product', 3, 2);

    PERFORM dispatch_delivery_note(v_dn_id);

    SELECT quantity_on_hand INTO v_after_qty
      FROM inventory WHERE variant_id = v_variant_id AND warehouse_id = v_wh_id;

    PERFORM _assert('T14: partial dispatch deducted exactly 2 units', v_after_qty = v_before_qty - 2);
  END IF;
END;
$$;
ROLLBACK;

-- ─────────────────────────────────────────────────
-- TEST 15: Product and inventory data integrity
-- ─────────────────────────────────────────────────
DO $$
DECLARE
  v_products  int;
  v_variants  int;
  v_inv_rows  int;
BEGIN
  SELECT COUNT(*) INTO v_products FROM products WHERE status = 'active';
  SELECT COUNT(*) INTO v_variants FROM product_variants WHERE is_active = TRUE;
  SELECT COUNT(*) INTO v_inv_rows FROM inventory;
  PERFORM _assert('T15a: products exist',          v_products > 0);
  PERFORM _assert('T15b: variants exist',          v_variants >= v_products);
  PERFORM _assert('T15c: inventory rows exist',    v_inv_rows > 0);
END;
$$;

-- ─────────────────────────────────────────────────
-- CLEANUP: Restore auth.uid(), remove test fixtures
-- ─────────────────────────────────────────────────
DO $$
BEGIN
  DELETE FROM employee_roles WHERE employee_id = '00000000-0000-0000-0099-000000000002';
  DELETE FROM employees    WHERE id            = '00000000-0000-0000-0099-000000000002';
  DELETE FROM customers    WHERE id            = '00000000-0000-0000-0099-000000000003';
  DELETE FROM auth.users   WHERE id            = '00000000-0000-0000-0099-000000000001';
  RAISE NOTICE 'CLEANUP test fixtures removed';
END;
$$;

-- Restore auth.uid() to production stub (always returns NULL without a real Supabase JWT)
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;

DROP FUNCTION IF EXISTS _assert(text, boolean);

\echo '========================================================='
\echo 'All tests complete.'
\echo '========================================================='
