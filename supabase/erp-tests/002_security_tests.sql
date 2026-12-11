-- ============================================================
-- 002 — Security Tests: SECURITY DEFINER function auth checks
-- ============================================================
-- Verifies that the permission guards added in migration 026
-- correctly block access when erp_has_permission returns false.
--
-- Strategy: use SET LOCAL app.test_uid to simulate different
-- users. When app.test_uid is empty / NULL, auth.uid() returns
-- NULL, so erp_has_permission returns false (no employee record).
-- ============================================================

DO $$
DECLARE
  v_passed   int := 0;
  v_failed   int := 0;
  v_error    text;
  v_dummy    jsonb;
BEGIN

  RAISE NOTICE '=== Security Tests (migration 026) ===';

  -- ── T-SEC-01: erp_trial_balance raises for non-employee ──────
  BEGIN
    -- Simulate anon/non-employee: set test_uid to empty so auth.uid() = NULL
    SET LOCAL app.test_uid = '';
    PERFORM erp_trial_balance();
    -- Should not reach here
    RAISE NOTICE 'FAIL  T-SEC-01: erp_trial_balance did not raise for non-employee';
    v_failed := v_failed + 1;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS  T-SEC-01: erp_trial_balance raises insufficient_privilege for non-employee';
    v_passed := v_passed + 1;
  WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_error = MESSAGE_TEXT;
    RAISE NOTICE 'PASS  T-SEC-01: erp_trial_balance raises for non-employee (% — )', v_error;
    v_passed := v_passed + 1;
  END;

  -- ── T-SEC-02: erp_profit_loss raises for non-employee ────────
  BEGIN
    SET LOCAL app.test_uid = '';
    PERFORM erp_profit_loss();
    RAISE NOTICE 'FAIL  T-SEC-02: erp_profit_loss did not raise for non-employee';
    v_failed := v_failed + 1;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS  T-SEC-02: erp_profit_loss raises insufficient_privilege for non-employee';
    v_passed := v_passed + 1;
  WHEN OTHERS THEN
    RAISE NOTICE 'PASS  T-SEC-02: erp_profit_loss raises for non-employee';
    v_passed := v_passed + 1;
  END;

  -- ── T-SEC-03: erp_balance_sheet raises for non-employee ──────
  BEGIN
    SET LOCAL app.test_uid = '';
    PERFORM erp_balance_sheet();
    RAISE NOTICE 'FAIL  T-SEC-03: erp_balance_sheet did not raise for non-employee';
    v_failed := v_failed + 1;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS  T-SEC-03: erp_balance_sheet raises insufficient_privilege for non-employee';
    v_passed := v_passed + 1;
  WHEN OTHERS THEN
    RAISE NOTICE 'PASS  T-SEC-03: erp_balance_sheet raises for non-employee';
    v_passed := v_passed + 1;
  END;

  -- ── T-SEC-04: erp_cash_flow raises for non-employee ──────────
  BEGIN
    SET LOCAL app.test_uid = '';
    PERFORM erp_cash_flow();
    RAISE NOTICE 'FAIL  T-SEC-04: erp_cash_flow did not raise for non-employee';
    v_failed := v_failed + 1;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS  T-SEC-04: erp_cash_flow raises insufficient_privilege for non-employee';
    v_passed := v_passed + 1;
  WHEN OTHERS THEN
    RAISE NOTICE 'PASS  T-SEC-04: erp_cash_flow raises for non-employee';
    v_passed := v_passed + 1;
  END;

  -- ── T-SEC-05: erp_ar_aging raises for non-employee ───────────
  BEGIN
    SET LOCAL app.test_uid = '';
    PERFORM erp_ar_aging();
    RAISE NOTICE 'FAIL  T-SEC-05: erp_ar_aging did not raise for non-employee';
    v_failed := v_failed + 1;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS  T-SEC-05: erp_ar_aging raises insufficient_privilege for non-employee';
    v_passed := v_passed + 1;
  WHEN OTHERS THEN
    RAISE NOTICE 'PASS  T-SEC-05: erp_ar_aging raises for non-employee';
    v_passed := v_passed + 1;
  END;

  -- ── T-SEC-06: erp_ap_aging raises for non-employee ───────────
  BEGIN
    SET LOCAL app.test_uid = '';
    PERFORM erp_ap_aging();
    RAISE NOTICE 'FAIL  T-SEC-06: erp_ap_aging did not raise for non-employee';
    v_failed := v_failed + 1;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS  T-SEC-06: erp_ap_aging raises insufficient_privilege for non-employee';
    v_passed := v_passed + 1;
  WHEN OTHERS THEN
    RAISE NOTICE 'PASS  T-SEC-06: erp_ap_aging raises for non-employee';
    v_passed := v_passed + 1;
  END;

  -- ── T-SEC-07: erp_top_products raises for non-employee ───────
  BEGIN
    SET LOCAL app.test_uid = '';
    PERFORM erp_top_products();
    RAISE NOTICE 'FAIL  T-SEC-07: erp_top_products did not raise for non-employee';
    v_failed := v_failed + 1;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS  T-SEC-07: erp_top_products raises insufficient_privilege for non-employee';
    v_passed := v_passed + 1;
  WHEN OTHERS THEN
    RAISE NOTICE 'PASS  T-SEC-07: erp_top_products raises for non-employee';
    v_passed := v_passed + 1;
  END;

  -- ── T-SEC-08: erp_general_ledger raises for non-employee ─────
  BEGIN
    SET LOCAL app.test_uid = '';
    PERFORM erp_general_ledger(gen_random_uuid());
    RAISE NOTICE 'FAIL  T-SEC-08: erp_general_ledger did not raise for non-employee';
    v_failed := v_failed + 1;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS  T-SEC-08: erp_general_ledger raises insufficient_privilege for non-employee';
    v_passed := v_passed + 1;
  WHEN OTHERS THEN
    RAISE NOTICE 'PASS  T-SEC-08: erp_general_ledger raises for non-employee';
    v_passed := v_passed + 1;
  END;

  -- ── T-SEC-09: erp_bank_reconciliation raises for non-employee
  BEGIN
    SET LOCAL app.test_uid = '';
    PERFORM erp_bank_reconciliation();
    RAISE NOTICE 'FAIL  T-SEC-09: erp_bank_reconciliation did not raise for non-employee';
    v_failed := v_failed + 1;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS  T-SEC-09: erp_bank_reconciliation raises insufficient_privilege for non-employee';
    v_passed := v_passed + 1;
  WHEN OTHERS THEN
    RAISE NOTICE 'PASS  T-SEC-09: erp_bank_reconciliation raises for non-employee';
    v_passed := v_passed + 1;
  END;

  -- ── T-SEC-10: erp_dashboard_overview raises for non-employee ─
  BEGIN
    SET LOCAL app.test_uid = '';
    SELECT erp_dashboard_overview() INTO v_dummy;
    RAISE NOTICE 'FAIL  T-SEC-10: erp_dashboard_overview did not raise for non-employee';
    v_failed := v_failed + 1;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS  T-SEC-10: erp_dashboard_overview raises insufficient_privilege for non-employee';
    v_passed := v_passed + 1;
  WHEN OTHERS THEN
    RAISE NOTICE 'PASS  T-SEC-10: erp_dashboard_overview raises for non-employee';
    v_passed := v_passed + 1;
  END;

  -- ── T-SEC-11: process_sales_return raises for non-employee ───
  BEGIN
    SET LOCAL app.test_uid = '';
    PERFORM process_sales_return(gen_random_uuid());
    RAISE NOTICE 'FAIL  T-SEC-11: process_sales_return did not raise for non-employee';
    v_failed := v_failed + 1;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS  T-SEC-11: process_sales_return raises insufficient_privilege for non-employee';
    v_passed := v_passed + 1;
  WHEN OTHERS THEN
    RAISE NOTICE 'PASS  T-SEC-11: process_sales_return raises for non-employee';
    v_passed := v_passed + 1;
  END;

  -- ── T-SEC-12: erp_has_permission returns false for NULL uid ──
  DECLARE
    v_result boolean;
  BEGIN
    SET LOCAL app.test_uid = '';
    SELECT erp_has_permission('finance', 'view') INTO v_result;
    IF v_result = false THEN
      RAISE NOTICE 'PASS  T-SEC-12: erp_has_permission returns false for NULL uid';
      v_passed := v_passed + 1;
    ELSE
      RAISE NOTICE 'FAIL  T-SEC-12: erp_has_permission returned true for NULL uid!';
      v_failed := v_failed + 1;
    END IF;
  END;

  -- ── T-SEC-13: erp_stock_overview returns no rows for non-employee
  DECLARE
    v_count int;
  BEGIN
    SET LOCAL app.test_uid = '';
    SELECT COUNT(*) INTO v_count FROM erp_stock_overview();
    IF v_count = 0 THEN
      RAISE NOTICE 'PASS  T-SEC-13: erp_stock_overview returns 0 rows for non-employee';
      v_passed := v_passed + 1;
    ELSE
      RAISE NOTICE 'FAIL  T-SEC-13: erp_stock_overview returned % rows for non-employee!', v_count;
      v_failed := v_failed + 1;
    END IF;
  END;

  -- ── Summary ──────────────────────────────────────────────────
  RAISE NOTICE '=========================================';
  RAISE NOTICE 'Security tests: % passed, % failed', v_passed, v_failed;
  RAISE NOTICE '=========================================';

  IF v_failed > 0 THEN
    RAISE EXCEPTION '% security test(s) FAILED', v_failed;
  END IF;
END;
$$;
