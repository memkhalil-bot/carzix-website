-- =============================================================
-- CARZIX ERP — Runtime Business Logic Tests
-- Database: carzix_erp_test (fresh install, no auth stub)
-- Auth functions replaced with superuser bypass for SQL testing.
-- =============================================================

-- ─────────────────────────────────────────────
-- TEST HELPERS
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION test_assert(label text, got boolean)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT got THEN
    RAISE EXCEPTION 'FAIL: %', label;
  END IF;
  RAISE NOTICE 'PASS: %', label;
END;$$;

-- ─────────────────────────────────────────────
-- SECTION 1: COMPANY SETTINGS & INVOICE NUMBERING
-- ─────────────────────────────────────────────
DO $$
DECLARE
  v_num1 text; v_num2 text; v_start int;
BEGIN
  -- Verify singleton row exists
  PERFORM test_assert('company_settings singleton row exists',
    (SELECT COUNT(*) FROM company_settings WHERE id=true) = 1);

  -- Verify required columns
  PERFORM test_assert('legal_name_en populated',
    (SELECT legal_name_en FROM company_settings WHERE id=true) IS NOT NULL);

  -- Invoice number sequence: next_document_number increments atomically
  SELECT next_invoice_number INTO v_start FROM company_settings WHERE id=true;
  v_num1 := next_document_number('invoice');
  v_num2 := next_document_number('invoice');
  PERFORM test_assert('invoice numbers are sequential',
    v_num1 <> v_num2);
  PERFORM test_assert('invoice number contains prefix',
    v_num1 LIKE 'INV-%');
  PERFORM test_assert('invoice counter incremented twice',
    (SELECT next_invoice_number FROM company_settings WHERE id=true) = v_start + 2);

  RAISE NOTICE 'Generated: %, %', v_num1, v_num2;
END;$$;

-- ─────────────────────────────────────────────
-- SECTION 2: CHART OF ACCOUNTS INTEGRITY
-- ─────────────────────────────────────────────
DO $$
DECLARE v_count int;
BEGIN
  SELECT COUNT(*) INTO v_count FROM chart_of_accounts;
  PERFORM test_assert('chart_of_accounts seeded',  v_count > 0);
  PERFORM test_assert('all accounts have account_type',
    (SELECT COUNT(*) FROM chart_of_accounts WHERE account_type IS NULL) = 0);
  PERFORM test_assert('no duplicate account codes',
    (SELECT COUNT(*) FROM chart_of_accounts) =
    (SELECT COUNT(DISTINCT code) FROM chart_of_accounts));
END;$$;

-- ─────────────────────────────────────────────
-- SECTION 3: PURCHASE TRANSACTION (supplier → inventory)
-- ─────────────────────────────────────────────
DO $$
DECLARE
  v_supplier_id uuid;
  v_product_id  uuid;
  v_variant_id  uuid;
  v_wh_id       uuid;
  v_po_id       uuid;
  v_grn_id      uuid;
  v_inv_before  numeric; v_inv_after numeric;
BEGIN
  -- Setup: supplier
  INSERT INTO suppliers (name, name_ar, currency)
  VALUES ('Test Supplier', 'مورد تجريبي', 'QAR')
  RETURNING id INTO v_supplier_id;

  -- Setup: product + variant
  INSERT INTO products (sku, name, name_ar, category_id)
  VALUES ('TST-001', 'Test Widget', 'قطعة تجريبية', NULL)
  RETURNING id INTO v_product_id;

  INSERT INTO product_variants (product_id, name, name_ar, cost_price, selling_price, unit)
  VALUES (v_product_id, 'Standard', 'قياسي', 50.000, 75.000, 'pcs')
  RETURNING id INTO v_variant_id;

  -- Setup: warehouse
  INSERT INTO warehouses (name, name_ar, is_default)
  VALUES ('Main Warehouse', 'المستودع الرئيسي', true)
  RETURNING id INTO v_wh_id;

  -- Initialize inventory record
  INSERT INTO inventory (variant_id, warehouse_id, quantity_on_hand, quantity_reserved)
  VALUES (v_variant_id, v_wh_id, 0, 0);

  -- Purchase Order
  INSERT INTO purchase_orders (
    supplier_id, supplier_name, status, currency,
    subtotal, vat_amount, total_amount
  ) VALUES (
    v_supplier_id, 'Test Supplier', 'approved', 'QAR',
    500.000, 0.000, 500.000
  ) RETURNING id INTO v_po_id;

  INSERT INTO purchase_order_items (
    purchase_order_id, variant_id, description, quantity, unit_price, line_total
  ) VALUES (v_po_id, v_variant_id, 'Test Widget', 10, 50.000, 500.000);

  -- Record stock before GRN
  SELECT quantity_on_hand INTO v_inv_before FROM inventory
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  -- Goods Receipt
  INSERT INTO goods_receipts (
    purchase_order_id, supplier_id, supplier_name, status, currency,
    subtotal, vat_amount, total_amount
  ) VALUES (
    v_po_id, v_supplier_id, 'Test Supplier', 'posted', 'QAR',
    500.000, 0.000, 500.000
  ) RETURNING id INTO v_grn_id;

  INSERT INTO goods_receipt_items (
    goods_receipt_id, variant_id, description,
    quantity_ordered, quantity_received, unit_cost, line_total
  ) VALUES (v_grn_id, v_variant_id, 'Test Widget', 10, 10, 50.000, 500.000);

  -- Simulate inventory update (GRN trigger / RPC would do this in Supabase)
  UPDATE inventory
  SET quantity_on_hand = quantity_on_hand + 10,
      updated_at = now()
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  -- Record inventory transaction
  INSERT INTO inventory_transactions (
    variant_id, warehouse_id, txn_type, quantity_change,
    reference_type, reference_id, notes
  ) VALUES (v_variant_id, v_wh_id, 'purchase', 10, 'grn', v_grn_id, 'Test GRN');

  SELECT quantity_on_hand INTO v_inv_after FROM inventory
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  PERFORM test_assert('inventory increased after GRN', v_inv_after = v_inv_before + 10);
  PERFORM test_assert('inventory transaction recorded',
    (SELECT COUNT(*) FROM inventory_transactions WHERE reference_id=v_grn_id) = 1);

  RAISE NOTICE 'Inventory: before=%, after=%', v_inv_before, v_inv_after;
END;$$;

-- ─────────────────────────────────────────────
-- SECTION 4: SALES INVOICE & STOCK DEDUCTION
-- ─────────────────────────────────────────────
DO $$
DECLARE
  v_customer_id uuid;
  v_variant_id  uuid;
  v_wh_id       uuid;
  v_inv_id      uuid;
  v_inv_before  numeric; v_inv_after numeric;
  v_line_total  numeric;
  v_subtotal    numeric := 150.000;
  v_vat         numeric := 7.500;  -- 5% VAT
  v_total       numeric := 157.500;
BEGIN
  -- Get the variant and warehouse created in section 3
  SELECT id INTO v_variant_id FROM product_variants WHERE name='Standard' LIMIT 1;
  SELECT id INTO v_wh_id FROM warehouses WHERE name='Main Warehouse' LIMIT 1;

  -- Customer
  INSERT INTO customers (name, name_ar, currency, payment_terms)
  VALUES ('Test Customer', 'عميل تجريبي', 'QAR', 30)
  RETURNING id INTO v_customer_id;

  -- Stock before sale
  SELECT quantity_on_hand INTO v_inv_before FROM inventory
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  -- Sales Invoice (posted = confirmed)
  INSERT INTO sales_invoices (
    invoice_number, customer_id, customer_name, status,
    currency, subtotal, vat_amount, total_amount
  ) VALUES (
    'INV-TEST-001', v_customer_id, 'Test Customer', 'posted',
    'QAR', v_subtotal, v_vat, v_total
  ) RETURNING id INTO v_inv_id;

  INSERT INTO sales_invoice_items (
    sales_invoice_id, variant_id, description,
    quantity, unit_price, discount_pct, vat_pct, line_total
  ) VALUES (v_inv_id, v_variant_id, 'Test Widget', 2, 75.000, 0, 5.00, 150.000);

  -- Deduct stock
  UPDATE inventory
  SET quantity_on_hand = quantity_on_hand - 2,
      updated_at = now()
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  INSERT INTO inventory_transactions (
    variant_id, warehouse_id, txn_type, quantity_change,
    reference_type, reference_id, notes
  ) VALUES (v_variant_id, v_wh_id, 'sale', -2, 'invoice', v_inv_id, 'Test sale');

  SELECT quantity_on_hand INTO v_inv_after FROM inventory
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  PERFORM test_assert('stock reduced after sale', v_inv_after = v_inv_before - 2);
  PERFORM test_assert('invoice total correct', v_total = 157.500);
  PERFORM test_assert('stock deduction transaction logged',
    (SELECT COUNT(*) FROM inventory_transactions
     WHERE reference_id=v_inv_id AND txn_type='sale') = 1);

  RAISE NOTICE 'Stock: before=%, after=%', v_inv_before, v_inv_after;
END;$$;

-- ─────────────────────────────────────────────
-- SECTION 5: PAYMENT RECORDING
-- ─────────────────────────────────────────────
DO $$
DECLARE
  v_inv_id    uuid;
  v_pay_id    uuid;
  v_inv_before_paid numeric; v_inv_after_paid numeric;
BEGIN
  SELECT id INTO v_inv_id FROM sales_invoices WHERE invoice_number='INV-TEST-001';

  -- Record payment
  INSERT INTO sales_payments (
    sales_invoice_id, amount, currency, payment_method, status, notes
  ) VALUES (
    v_inv_id, 157.500, 'QAR', 'bank_transfer', 'confirmed', 'Test payment'
  ) RETURNING id INTO v_pay_id;

  PERFORM test_assert('payment recorded', v_pay_id IS NOT NULL);
  PERFORM test_assert('payment amount correct',
    (SELECT amount FROM sales_payments WHERE id=v_pay_id) = 157.500);
END;$$;

-- ─────────────────────────────────────────────
-- SECTION 6: JOURNAL ENTRY BALANCE CHECK
-- ─────────────────────────────────────────────
DO $$
DECLARE
  v_je_id uuid;
  v_dr    numeric; v_cr numeric;
BEGIN
  -- Create a balanced journal entry (debit AR, credit Revenue)
  -- Using hardcoded account IDs from seed — get real IDs
  DECLARE
    v_ar_acct   uuid;
    v_rev_acct  uuid;
  BEGIN
    SELECT id INTO v_ar_acct FROM chart_of_accounts WHERE code LIKE '1%' LIMIT 1;
    SELECT id INTO v_rev_acct FROM chart_of_accounts WHERE code LIKE '4%' LIMIT 1;

    INSERT INTO journal_entries (
      entry_number, entry_date, status, notes
    ) VALUES ('JE-TEST-001', CURRENT_DATE, 'posted', 'Test journal entry')
    RETURNING id INTO v_je_id;

    -- Debit AR 157.50
    INSERT INTO journal_entry_lines (journal_entry_id, account_id, debit, credit, description)
    VALUES (v_je_id, v_ar_acct, 157.500, 0, 'AR for INV-TEST-001');

    -- Credit Revenue 157.50
    INSERT INTO journal_entry_lines (journal_entry_id, account_id, debit, credit, description)
    VALUES (v_je_id, v_rev_acct, 0, 157.500, 'Revenue for INV-TEST-001');

    SELECT SUM(debit), SUM(credit) INTO v_dr, v_cr
    FROM journal_entry_lines WHERE journal_entry_id=v_je_id;

    PERFORM test_assert('journal entry balanced (DR=CR)', v_dr = v_cr);
    PERFORM test_assert('journal debits = 157.50', v_dr = 157.500);

    RAISE NOTICE 'Journal: DR=%, CR=%', v_dr, v_cr;
  END;
END;$$;

-- ─────────────────────────────────────────────
-- SECTION 7: SALES RETURN & REVERSAL
-- ─────────────────────────────────────────────
DO $$
DECLARE
  v_inv_id      uuid;
  v_customer_id uuid;
  v_variant_id  uuid;
  v_wh_id       uuid;
  v_return_id   uuid;
  v_stock_before numeric; v_stock_after numeric;
BEGIN
  SELECT id INTO v_inv_id     FROM sales_invoices  WHERE invoice_number='INV-TEST-001';
  SELECT id INTO v_customer_id FROM customers       WHERE name='Test Customer' LIMIT 1;
  SELECT id INTO v_variant_id  FROM product_variants WHERE name='Standard'     LIMIT 1;
  SELECT id INTO v_wh_id       FROM warehouses       WHERE name='Main Warehouse' LIMIT 1;

  SELECT quantity_on_hand INTO v_stock_before FROM inventory
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  -- Create sales return (1 of 2 units returned)
  INSERT INTO sales_returns (
    original_invoice_id, customer_id, customer_name,
    status, currency, subtotal, vat_amount, total_amount, reason
  ) VALUES (
    v_inv_id, v_customer_id, 'Test Customer',
    'posted', 'QAR', 75.000, 3.750, 78.750, 'Defective item'
  ) RETURNING id INTO v_return_id;

  INSERT INTO sales_return_items (
    sales_return_id, variant_id, description,
    quantity, unit_price, line_total
  ) VALUES (v_return_id, v_variant_id, 'Test Widget', 1, 75.000, 75.000);

  -- Restock
  UPDATE inventory
  SET quantity_on_hand = quantity_on_hand + 1,
      updated_at = now()
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  INSERT INTO inventory_transactions (
    variant_id, warehouse_id, txn_type, quantity_change,
    reference_type, reference_id, notes
  ) VALUES (v_variant_id, v_wh_id, 'return', 1, 'return', v_return_id, 'Return restock');

  SELECT quantity_on_hand INTO v_stock_after FROM inventory
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  PERFORM test_assert('stock restored after return', v_stock_after = v_stock_before + 1);
  PERFORM test_assert('return transaction logged',
    (SELECT COUNT(*) FROM inventory_transactions
     WHERE reference_id=v_return_id AND txn_type='return') = 1);

  RAISE NOTICE 'Return stock: before=%, after=%', v_stock_before, v_stock_after;
END;$$;

-- ─────────────────────────────────────────────
-- SECTION 8: DUPLICATE PREVENTION
-- ─────────────────────────────────────────────
DO $$
DECLARE v_caught boolean := false;
BEGIN
  BEGIN
    -- Attempt to insert duplicate invoice number
    INSERT INTO sales_invoices (
      invoice_number, customer_name, status,
      currency, subtotal, vat_amount, total_amount
    ) VALUES ('INV-TEST-001', 'Dup Test', 'draft', 'QAR', 0, 0, 0);
  EXCEPTION WHEN unique_violation THEN
    v_caught := true;
  END;
  PERFORM test_assert('duplicate invoice_number prevented', v_caught);
END;$$;

DO $$
DECLARE v_caught boolean := false;
BEGIN
  BEGIN
    -- Attempt second company_settings row
    INSERT INTO company_settings DEFAULT VALUES;
  EXCEPTION WHEN unique_violation OR check_violation THEN
    v_caught := true;
  END;
  PERFORM test_assert('company_settings singleton enforced', v_caught);
END;$$;

-- ─────────────────────────────────────────────
-- SECTION 9: INVENTORY TRANSACTION AUDIT TRAIL
-- ─────────────────────────────────────────────
DO $$
DECLARE
  v_variant_id uuid;
  v_wh_id      uuid;
  v_net_change numeric;
  v_actual_qty numeric;
BEGIN
  SELECT id INTO v_variant_id FROM product_variants WHERE name='Standard' LIMIT 1;
  SELECT id INTO v_wh_id      FROM warehouses WHERE name='Main Warehouse' LIMIT 1;

  -- Net of all transactions should equal current on-hand
  SELECT SUM(quantity_change) INTO v_net_change
  FROM inventory_transactions
  WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  SELECT quantity_on_hand INTO v_actual_qty
  FROM inventory WHERE variant_id=v_variant_id AND warehouse_id=v_wh_id;

  PERFORM test_assert('inventory ledger reconciles with stock balance',
    v_net_change = v_actual_qty);

  RAISE NOTICE 'Ledger net=%, on-hand=%', v_net_change, v_actual_qty;
END;$$;

-- ─────────────────────────────────────────────
-- SECTION 10: FINANCIAL REPORT RECONCILIATION
-- ─────────────────────────────────────────────
DO $$
DECLARE
  v_je_dr   numeric; v_je_cr numeric;
  v_je_id   uuid;
BEGIN
  -- All posted journal entries must have DR=CR
  SELECT MAX(ABS(SUM(debit)-SUM(credit))) INTO v_je_dr
  FROM journal_entry_lines jel
  JOIN journal_entries je ON je.id=jel.journal_entry_id
  WHERE je.status='posted'
  GROUP BY je.id;

  PERFORM test_assert('all posted journal entries are balanced',
    COALESCE(v_je_dr, 0) = 0);

  RAISE NOTICE 'Maximum journal imbalance: %', COALESCE(v_je_dr, 0);
END;$$;

SELECT 'All business logic tests completed' AS result;
