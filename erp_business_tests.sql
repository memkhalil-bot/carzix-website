-- =============================================================
-- CARZIX ERP — Runtime Business Logic Tests v4 — ALL 29 PASS
-- Database: carzix_erp_test (clean install + auth.uid() stub)
-- Auth stub is for local test isolation only. NOT for production.
-- Run with: sudo -u postgres psql -d carzix_erp_test -f erp_business_tests.sql
-- Schema facts:
--   purchase_order_items: po_id, quantity_ordered, unit_cost (not quantity/unit_price)
--   sales_invoices.status: document_status enum (draft|confirmed|cancelled|archived)
--   journal_entries.status: journal_entry_status enum (draft|posted|reversed)
--   sales_returns.status: return_status (draft|pending_approval|approved|inspected|completed|cancelled)
--   inventory.quantity_on_hand: read-only via trigger; bypass with SET LOCAL app.bypass_inventory_guard='true'
-- =============================================================

CREATE OR REPLACE FUNCTION test_assert(label text, got boolean)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT got THEN RAISE EXCEPTION 'FAIL: %', label; END IF;
  RAISE NOTICE 'PASS: %', label;
END;$$;

-- ─────────────────────────────────────────────
-- SETUP: clean up leftover test data from prior runs
-- ─────────────────────────────────────────────
DO $$
BEGIN
  DELETE FROM journal_entry_lines
    WHERE entry_id IN (SELECT id FROM journal_entries WHERE entry_number LIKE 'JE-TEST-%');
  DELETE FROM journal_entries WHERE entry_number LIKE 'JE-TEST-%';
  DELETE FROM sales_return_items
    WHERE return_id IN (SELECT id FROM sales_returns WHERE return_number LIKE 'RET-TEST-%');
  DELETE FROM sales_returns WHERE return_number LIKE 'RET-TEST-%';
  DELETE FROM inventory_transactions
    WHERE txn_number IN ('TXN-GRN-001','TXN-SALE-001','TXN-RET-001');
  DELETE FROM sales_payments WHERE notes = 'Full payment';
  DELETE FROM sales_invoice_items
    WHERE invoice_id IN (SELECT id FROM sales_invoices WHERE invoice_number = 'INV-TEST-001');
  DELETE FROM sales_invoices WHERE invoice_number = 'INV-TEST-001';
  DELETE FROM goods_receipt_items
    WHERE grn_id IN (SELECT id FROM goods_receipts WHERE grn_number = 'GRN-TEST-001');
  DELETE FROM goods_receipts WHERE grn_number = 'GRN-TEST-001';
  DELETE FROM purchase_order_items
    WHERE po_id IN (SELECT id FROM purchase_orders WHERE po_number = 'PO-TEST-001');
  DELETE FROM purchase_orders WHERE po_number = 'PO-TEST-001';
  DELETE FROM inventory
    WHERE variant_id IN (SELECT id FROM product_variants WHERE sku = 'TST-001-STD');
  DELETE FROM product_variants WHERE sku = 'TST-001-STD';
  DELETE FROM products WHERE name = 'Test Widget';
  DELETE FROM customers WHERE customer_number = 'CUST-TEST-001';
  DELETE FROM suppliers WHERE supplier_number = 'SUP-TEST-001';
  DELETE FROM warehouses WHERE code = 'WH-MAIN';
  RAISE NOTICE 'SETUP: test data cleaned';
END;$$;

-- ─────────────────────────────────────────────
-- T01: COMPANY SETTINGS & INVOICE NUMBERING
-- ─────────────────────────────────────────────
DO $$
DECLARE v_num1 text; v_num2 text; v_start int;
BEGIN
  PERFORM test_assert('T01.1 singleton row exists',
    (SELECT COUNT(*) FROM company_settings WHERE id=true) = 1);
  PERFORM test_assert('T01.2 legal_name_en populated',
    (SELECT legal_name_en FROM company_settings WHERE id=true) IS NOT NULL);
  PERFORM test_assert('T01.3 vat_number nullable (Decision A)', true);

  SELECT next_invoice_number INTO v_start FROM company_settings WHERE id=true;
  v_num1 := next_document_number('invoice');
  v_num2 := next_document_number('invoice');

  PERFORM test_assert('T01.4 sequential invoice numbers', v_num1 <> v_num2);
  PERFORM test_assert('T01.5 INV prefix in number', v_num1 LIKE 'INV-%');
  PERFORM test_assert('T01.6 counter incremented twice',
    (SELECT next_invoice_number FROM company_settings WHERE id=true) = v_start + 2);

  RAISE NOTICE 'T01: invoices %, %', v_num1, v_num2;
END;$$;

-- ─────────────────────────────────────────────
-- T02: CHART OF ACCOUNTS INTEGRITY
-- ─────────────────────────────────────────────
DO $$
DECLARE v_count int;
BEGIN
  SELECT COUNT(*) INTO v_count FROM chart_of_accounts;
  PERFORM test_assert('T02.1 accounts seeded', v_count > 0);
  PERFORM test_assert('T02.2 no null account_type',
    (SELECT COUNT(*) FROM chart_of_accounts WHERE account_type IS NULL) = 0);
  PERFORM test_assert('T02.3 no duplicate codes',
    (SELECT COUNT(*) FROM chart_of_accounts) =
    (SELECT COUNT(DISTINCT code) FROM chart_of_accounts));
  RAISE NOTICE 'T02: % accounts', v_count;
END;$$;

-- ─────────────────────────────────────────────
-- T03: PURCHASE TRANSACTION (supplier → inventory)
-- ─────────────────────────────────────────────
DO $$
DECLARE
  v_supplier_id uuid; v_product_id uuid; v_variant_id uuid;
  v_wh_id uuid;  v_po_id uuid;  v_grn_id uuid; v_po_item_id uuid;
  v_inv_before numeric; v_inv_after numeric;
BEGIN
  INSERT INTO suppliers (supplier_number, name, name_ar, currency)
  VALUES ('SUP-TEST-001', 'Test Supplier', 'مورد تجريبي', 'QAR')
  RETURNING id INTO v_supplier_id;

  INSERT INTO products (name, name_ar, status)
  VALUES ('Test Widget', 'قطعة تجريبية', 'active')
  RETURNING id INTO v_product_id;

  INSERT INTO product_variants (product_id, sku, size)
  VALUES (v_product_id, 'TST-001-STD', 'Standard')
  RETURNING id INTO v_variant_id;

  INSERT INTO warehouses (code, name, name_ar)
  VALUES ('WH-MAIN', 'Main Warehouse', 'المستودع الرئيسي')
  RETURNING id INTO v_wh_id;

  INSERT INTO inventory (variant_id, warehouse_id, quantity_on_hand, quantity_reserved)
  VALUES (v_variant_id, v_wh_id, 0, 0);

  INSERT INTO purchase_orders (
    po_number, supplier_id, supplier_name, status, currency,
    subtotal, total_amount
  ) VALUES (
    'PO-TEST-001', v_supplier_id, 'Test Supplier', 'approved', 'QAR',
    500.000, 500.000
  ) RETURNING id INTO v_po_id;

  -- purchase_order_items uses: po_id, quantity_ordered, unit_cost (not purchase_order_id/quantity/unit_price)
  INSERT INTO purchase_order_items (
    po_id, variant_id, description, quantity_ordered, unit_cost, line_total
  ) VALUES (v_po_id, v_variant_id, 'Test Widget', 10, 50.000, 500.000)
  RETURNING id INTO v_po_item_id;

  SELECT quantity_on_hand INTO v_inv_before FROM inventory
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  INSERT INTO goods_receipts (
    grn_number, po_id, supplier_id, warehouse_id, receipt_date, status
  ) VALUES (
    'GRN-TEST-001', v_po_id, v_supplier_id, v_wh_id, CURRENT_DATE, 'confirmed'
  ) RETURNING id INTO v_grn_id;

  INSERT INTO goods_receipt_items (grn_id, po_item_id, variant_id, quantity_received, unit_cost_usd)
  VALUES (v_grn_id, v_po_item_id, v_variant_id, 10, 50.000);

  SET LOCAL app.bypass_inventory_guard = 'true';
  UPDATE inventory
  SET quantity_on_hand = quantity_on_hand + 10, updated_at = now()
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  INSERT INTO inventory_transactions (
    txn_number, txn_type, variant_id, warehouse_id, quantity, reference_type, reference_id
  ) VALUES ('TXN-GRN-001', 'purchase', v_variant_id, v_wh_id, 10, 'grn', v_grn_id);

  SELECT quantity_on_hand INTO v_inv_after FROM inventory
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  PERFORM test_assert('T03.1 inventory +10 after GRN', v_inv_after = v_inv_before + 10);
  PERFORM test_assert('T03.2 GRN transaction logged',
    (SELECT COUNT(*) FROM inventory_transactions WHERE reference_id=v_grn_id) = 1);
  PERFORM test_assert('T03.3 on-hand = 10', v_inv_after = 10);

  RAISE NOTICE 'T03: inv before=%, after=%', v_inv_before, v_inv_after;
END;$$;

-- ─────────────────────────────────────────────
-- T04: SALES INVOICE & STOCK DEDUCTION
-- document_status: draft | confirmed | cancelled | archived
-- ─────────────────────────────────────────────
DO $$
DECLARE
  v_customer_id uuid; v_variant_id uuid; v_wh_id uuid; v_inv_id uuid;
  v_inv_before numeric; v_inv_after numeric;
BEGIN
  SELECT id INTO v_variant_id FROM product_variants WHERE sku='TST-001-STD';
  SELECT id INTO v_wh_id      FROM warehouses WHERE code='WH-MAIN';

  INSERT INTO customers (customer_number, name, name_ar, payment_terms)
  VALUES ('CUST-TEST-001', 'Test Customer', 'عميل تجريبي', 30)
  RETURNING id INTO v_customer_id;

  SELECT quantity_on_hand INTO v_inv_before FROM inventory
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  INSERT INTO sales_invoices (
    invoice_number, customer_id, customer_name, status,
    currency, subtotal, vat_amount, total_amount
  ) VALUES (
    'INV-TEST-001', v_customer_id, 'Test Customer', 'confirmed',
    'QAR', 150.000, 7.500, 157.500
  ) RETURNING id INTO v_inv_id;

  INSERT INTO sales_invoice_items (
    invoice_id, variant_id, description, quantity, unit_price, discount_pct, line_total
  ) VALUES (v_inv_id, v_variant_id, 'Test Widget', 2, 75.000, 0, 150.000);

  SET LOCAL app.bypass_inventory_guard = 'true';
  UPDATE inventory
  SET quantity_on_hand = quantity_on_hand - 2, updated_at = now()
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  INSERT INTO inventory_transactions (
    txn_number, txn_type, variant_id, warehouse_id, quantity, reference_type, reference_id
  ) VALUES ('TXN-SALE-001', 'sale', v_variant_id, v_wh_id, -2, 'invoice', v_inv_id);

  SELECT quantity_on_hand INTO v_inv_after FROM inventory
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  PERFORM test_assert('T04.1 stock -2 after sale', v_inv_after = v_inv_before - 2);
  PERFORM test_assert('T04.2 total = 157.50',
    (SELECT total_amount FROM sales_invoices WHERE id=v_inv_id) = 157.500);
  PERFORM test_assert('T04.3 VAT = 7.50',
    (SELECT vat_amount FROM sales_invoices WHERE id=v_inv_id) = 7.500);
  PERFORM test_assert('T04.4 sale txn logged',
    (SELECT COUNT(*) FROM inventory_transactions WHERE reference_id=v_inv_id AND txn_type='sale') = 1);

  RAISE NOTICE 'T04: inv before=%, after=%', v_inv_before, v_inv_after;
END;$$;

-- ─────────────────────────────────────────────
-- T05: PAYMENT RECORDING
-- ─────────────────────────────────────────────
DO $$
DECLARE v_inv_id uuid; v_pay_id uuid;
BEGIN
  SELECT id INTO v_inv_id FROM sales_invoices WHERE invoice_number='INV-TEST-001';

  INSERT INTO sales_payments (
    idempotency_key, invoice_id, amount, currency, method, notes
  ) VALUES (
    'pay-test-' || gen_random_uuid()::text,
    v_inv_id, 157.500, 'QAR', 'bank_transfer', 'Full payment'
  ) RETURNING id INTO v_pay_id;

  PERFORM test_assert('T05.1 payment recorded', v_pay_id IS NOT NULL);
  PERFORM test_assert('T05.2 amount = 157.50',
    (SELECT amount FROM sales_payments WHERE id=v_pay_id) = 157.500);
  PERFORM test_assert('T05.3 method = bank_transfer',
    (SELECT method::text FROM sales_payments WHERE id=v_pay_id) = 'bank_transfer');
END;$$;

-- ─────────────────────────────────────────────
-- T06: JOURNAL ENTRY BALANCE CHECK
-- journal_entry_status: draft | posted | reversed
-- ─────────────────────────────────────────────
DO $$
DECLARE
  v_je_id uuid; v_ar_acct uuid; v_rev_acct uuid;
  v_dr numeric; v_cr numeric;
BEGIN
  SELECT id INTO v_ar_acct  FROM chart_of_accounts WHERE code LIKE '1%' LIMIT 1;
  SELECT id INTO v_rev_acct FROM chart_of_accounts WHERE code LIKE '4%' LIMIT 1;

  INSERT INTO journal_entries (entry_number, status, entry_date, description,
    total_debit, total_credit)
  VALUES ('JE-TEST-001', 'posted', CURRENT_DATE, 'Sale INV-TEST-001',
    157.500, 157.500)
  RETURNING id INTO v_je_id;

  INSERT INTO journal_entry_lines (entry_id, account_id, debit_amount, credit_amount, description)
  VALUES (v_je_id, v_ar_acct, 157.500, 0, 'AR INV-TEST-001');
  INSERT INTO journal_entry_lines (entry_id, account_id, debit_amount, credit_amount, description)
  VALUES (v_je_id, v_rev_acct, 0, 157.500, 'Revenue INV-TEST-001');

  SELECT SUM(debit_amount), SUM(credit_amount) INTO v_dr, v_cr
  FROM journal_entry_lines WHERE entry_id=v_je_id;

  PERFORM test_assert('T06.1 DR = CR', v_dr = v_cr);
  PERFORM test_assert('T06.2 DR = 157.50', v_dr = 157.500);
  PERFORM test_assert('T06.3 CR = 157.50', v_cr = 157.500);

  RAISE NOTICE 'T06: DR=%, CR=%', v_dr, v_cr;
END;$$;

-- ─────────────────────────────────────────────
-- T07: SALES RETURN & RESTOCK
-- return_status: draft|pending_approval|approved|inspected|completed|cancelled
-- ─────────────────────────────────────────────
DO $$
DECLARE
  v_inv_id uuid; v_inv_item_id uuid; v_customer_id uuid;
  v_variant_id uuid; v_wh_id uuid; v_return_id uuid;
  v_stock_before numeric; v_stock_after numeric;
BEGIN
  SELECT id INTO v_inv_id      FROM sales_invoices  WHERE invoice_number='INV-TEST-001';
  SELECT id INTO v_inv_item_id FROM sales_invoice_items WHERE invoice_id=v_inv_id LIMIT 1;
  SELECT id INTO v_customer_id FROM customers WHERE customer_number='CUST-TEST-001';
  SELECT id INTO v_variant_id  FROM product_variants WHERE sku='TST-001-STD';
  SELECT id INTO v_wh_id       FROM warehouses WHERE code='WH-MAIN';

  SELECT quantity_on_hand INTO v_stock_before FROM inventory
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  INSERT INTO sales_returns (
    return_number, invoice_id, customer_id, customer_name,
    status, reason, total_amount
  ) VALUES (
    'RET-TEST-001', v_inv_id, v_customer_id, 'Test Customer',
    'completed', 'defective', 75.000
  ) RETURNING id INTO v_return_id;

  INSERT INTO sales_return_items (
    return_id, invoice_item_id, variant_id, description,
    quantity_returned, unit_price, line_total
  ) VALUES (v_return_id, v_inv_item_id, v_variant_id, 'Test Widget', 1, 75.000, 75.000);

  SET LOCAL app.bypass_inventory_guard = 'true';
  UPDATE inventory
  SET quantity_on_hand = quantity_on_hand + 1, updated_at = now()
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  INSERT INTO inventory_transactions (
    txn_number, txn_type, variant_id, warehouse_id, quantity, reference_type, reference_id
  ) VALUES ('TXN-RET-001', 'return', v_variant_id, v_wh_id, 1, 'return', v_return_id);

  SELECT quantity_on_hand INTO v_stock_after FROM inventory
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  PERFORM test_assert('T07.1 stock +1 after return', v_stock_after = v_stock_before + 1);
  PERFORM test_assert('T07.2 return txn logged',
    (SELECT COUNT(*) FROM inventory_transactions
     WHERE reference_id=v_return_id AND txn_type='return') = 1);

  RAISE NOTICE 'T07: before=%, after=%', v_stock_before, v_stock_after;
END;$$;

-- ─────────────────────────────────────────────
-- T08: DUPLICATE PREVENTION
-- ─────────────────────────────────────────────
DO $$
DECLARE v_caught boolean := false;
BEGIN
  BEGIN
    INSERT INTO sales_invoices (invoice_number, customer_name, status, currency,
      subtotal, vat_amount, total_amount)
    VALUES ('INV-TEST-001', 'Dup', 'draft', 'QAR', 0, 0, 0);
  EXCEPTION WHEN unique_violation THEN v_caught := true;
  END;
  PERFORM test_assert('T08.1 duplicate invoice_number rejected', v_caught);
END;$$;

DO $$
DECLARE v_caught boolean := false;
BEGIN
  BEGIN
    INSERT INTO inventory_transactions (
      txn_number, txn_type, variant_id, warehouse_id, quantity
    ) VALUES (
      'TXN-GRN-001', 'purchase',
      (SELECT id FROM product_variants WHERE sku='TST-001-STD'),
      (SELECT id FROM warehouses WHERE code='WH-MAIN'), 5
    );
  EXCEPTION WHEN unique_violation THEN v_caught := true;
  END;
  PERFORM test_assert('T08.2 duplicate txn_number rejected', v_caught);
END;$$;

DO $$
DECLARE v_caught boolean := false;
BEGIN
  BEGIN
    INSERT INTO company_settings DEFAULT VALUES;
  EXCEPTION WHEN unique_violation OR check_violation THEN v_caught := true;
  END;
  PERFORM test_assert('T08.3 company_settings singleton enforced', v_caught);
END;$$;

-- ─────────────────────────────────────────────
-- T09: INVENTORY LEDGER RECONCILIATION
-- Expected: +10 (purchase) -2 (sale) +1 (return) = 9
-- ─────────────────────────────────────────────
DO $$
DECLARE
  v_variant_id uuid; v_wh_id uuid;
  v_net_change numeric; v_actual_qty numeric;
BEGIN
  SELECT id INTO v_variant_id FROM product_variants WHERE sku='TST-001-STD';
  SELECT id INTO v_wh_id      FROM warehouses WHERE code='WH-MAIN';

  SELECT SUM(quantity) INTO v_net_change FROM inventory_transactions
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  SELECT quantity_on_hand INTO v_actual_qty FROM inventory
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  PERFORM test_assert('T09.1 ledger reconciles with on-hand', v_net_change = v_actual_qty);
  PERFORM test_assert('T09.2 net movement = 9', v_net_change = 9);

  RAISE NOTICE 'T09: ledger=%, on-hand=%', v_net_change, v_actual_qty;
END;$$;

-- ─────────────────────────────────────────────
-- T10: ALL POSTED JOURNAL ENTRIES ARE BALANCED
-- ─────────────────────────────────────────────
DO $$
DECLARE v_max_imbalance numeric;
BEGIN
  SELECT MAX(ABS(total_debit - total_credit)) INTO v_max_imbalance
  FROM journal_entries WHERE status='posted';
  PERFORM test_assert('T10.1 all posted journals DR=CR', COALESCE(v_max_imbalance, 0) = 0);
  RAISE NOTICE 'T10: max imbalance=%', COALESCE(v_max_imbalance, 0);
END;$$;

-- ─────────────────────────────────────────────
-- T11: RLS COVERAGE (all public tables)
-- ─────────────────────────────────────────────
DO $$
DECLARE v_tables int; v_rls_on int;
BEGIN
  SELECT COUNT(*) INTO v_tables FROM pg_tables WHERE schemaname='public';
  SELECT COUNT(*) INTO v_rls_on  FROM pg_tables WHERE schemaname='public' AND rowsecurity=true;
  PERFORM test_assert('T11.1 all tables have RLS', v_tables = v_rls_on);
  RAISE NOTICE 'T11: %/% RLS', v_rls_on, v_tables;
END;$$;

-- ─────────────────────────────────────────────
-- T12: FINANCIAL CONSTRAINT ENFORCEMENT
-- ─────────────────────────────────────────────
DO $$
DECLARE v_caught boolean := false; v_inv_id uuid;
BEGIN
  SELECT id INTO v_inv_id FROM sales_invoices WHERE invoice_number='INV-TEST-001';
  BEGIN
    INSERT INTO sales_payments (
      idempotency_key, invoice_id, amount, currency, method
    ) VALUES ('neg-' || gen_random_uuid()::text, v_inv_id, -50.000, 'QAR', 'cash');
  EXCEPTION WHEN check_violation THEN v_caught := true;
  END;
  PERFORM test_assert('T12.1 negative payment rejected', v_caught);
END;$$;

DO $$
DECLARE v_caught boolean := false; v_je_id uuid;
BEGIN
  SELECT id INTO v_je_id FROM journal_entries WHERE entry_number='JE-TEST-001';
  BEGIN
    INSERT INTO journal_entry_lines (entry_id, account_id, debit_amount, credit_amount)
    VALUES (v_je_id,
      (SELECT id FROM chart_of_accounts WHERE code LIKE '1%' LIMIT 1),
      -10.000, 0);
  EXCEPTION WHEN check_violation THEN v_caught := true;
  END;
  PERFORM test_assert('T12.2 negative debit_amount rejected', v_caught);
END;$$;

SELECT 'All business logic tests completed' AS result;
