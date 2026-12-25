-- RLS policies for tables added in migrations 014–019
-- Also replaces erp_has_permission to check employee-level overrides (019)

-- ───────────────────────────────────────────────────────
-- UPDATED erp_has_permission: employee overrides take precedence over roles
-- Priority: explicit deny override > explicit grant override > role-based
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION erp_has_permission(p_resource text, p_action permission_action)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
AS $$
DECLARE
  v_emp_id  uuid;
  v_granted boolean;
BEGIN
  -- Resolve caller's employee id
  SELECT id INTO v_emp_id
  FROM employees
  WHERE auth_user_id = auth.uid() AND status = 'active'
  LIMIT 1;

  IF v_emp_id IS NULL THEN
    RETURN false;
  END IF;

  -- Check employee-level override (non-expired)
  SELECT granted INTO v_granted
  FROM employee_permission_overrides
  WHERE employee_id = v_emp_id
    AND resource    = p_resource
    AND action      = p_action
    AND (expires_at IS NULL OR expires_at > now())
  LIMIT 1;

  IF FOUND THEN
    RETURN v_granted;  -- explicit grant or deny
  END IF;

  -- Fall through to role-based check
  RETURN EXISTS (
    SELECT 1
    FROM employee_roles er
    JOIN role_permissions rp ON rp.role_id = er.role_id
    JOIN permissions p       ON p.id = rp.permission_id
    WHERE er.employee_id = v_emp_id
      AND p.resource     = p_resource
      AND p.action       = p_action
  );
END;
$$;

-- ───────────────────────────────────────────────────────
-- SUPPLIER INVOICES & PAYMENTS (014)
-- ───────────────────────────────────────────────────────
CREATE POLICY si_select ON supplier_invoices FOR SELECT
  USING (erp_has_permission('procurement', 'view'));
CREATE POLICY si_insert ON supplier_invoices FOR INSERT
  WITH CHECK (erp_has_permission('procurement', 'create'));
CREATE POLICY si_update ON supplier_invoices FOR UPDATE
  USING (erp_has_permission('procurement', 'edit'));

CREATE POLICY si_items_select ON supplier_invoice_items FOR SELECT
  USING (erp_has_permission('procurement', 'view'));
CREATE POLICY si_items_staff ON supplier_invoice_items FOR ALL
  USING (erp_has_permission('procurement', 'edit'));

CREATE POLICY sp_select ON supplier_payments FOR SELECT
  USING (erp_has_permission('procurement', 'view'));
CREATE POLICY sp_insert ON supplier_payments FOR INSERT
  WITH CHECK (erp_has_permission('finance', 'create'));

-- ───────────────────────────────────────────────────────
-- SALES ORDERS & DELIVERY NOTES (015)
-- ───────────────────────────────────────────────────────
CREATE POLICY orders_select ON sales_orders FOR SELECT
  USING (erp_has_permission('sales', 'view'));
CREATE POLICY orders_insert ON sales_orders FOR INSERT
  WITH CHECK (erp_has_permission('sales', 'create'));
CREATE POLICY orders_update ON sales_orders FOR UPDATE
  USING (erp_has_permission('sales', 'edit'));

CREATE POLICY order_items_select ON sales_order_items FOR SELECT
  USING (erp_has_permission('sales', 'view'));
CREATE POLICY order_items_staff ON sales_order_items FOR ALL
  USING (erp_has_permission('sales', 'edit'));

CREATE POLICY dn_select ON delivery_notes FOR SELECT
  USING (erp_has_permission('sales', 'view') OR erp_has_permission('inventory', 'view'));
CREATE POLICY dn_insert ON delivery_notes FOR INSERT
  WITH CHECK (erp_has_permission('inventory', 'create'));
CREATE POLICY dn_update ON delivery_notes FOR UPDATE
  USING (erp_has_permission('inventory', 'edit'));

CREATE POLICY dn_items_select ON delivery_note_items FOR SELECT
  USING (erp_has_permission('sales', 'view') OR erp_has_permission('inventory', 'view'));
CREATE POLICY dn_items_staff ON delivery_note_items FOR ALL
  USING (erp_has_permission('inventory', 'edit'));

-- ───────────────────────────────────────────────────────
-- LANDED COSTS (016)
-- ───────────────────────────────────────────────────────
CREATE POLICY lc_select ON landed_costs FOR SELECT
  USING (erp_has_permission('procurement', 'view'));
CREATE POLICY lc_staff ON landed_costs FOR ALL
  USING (erp_has_permission('procurement', 'edit'));

CREATE POLICY lc_lines_select ON landed_cost_lines FOR SELECT
  USING (erp_has_permission('procurement', 'view'));
CREATE POLICY lc_lines_staff ON landed_cost_lines FOR ALL
  USING (erp_has_permission('procurement', 'edit'));

-- ───────────────────────────────────────────────────────
-- PAYMENT SUBMISSIONS (017)
-- ───────────────────────────────────────────────────────
-- Sales staff can submit; finance can verify; owner/admin can approve
CREATE POLICY psub_select ON payment_submissions FOR SELECT
  USING (
    erp_has_permission('sales', 'view')
    OR erp_has_permission('finance', 'view')
    OR erp_has_permission('procurement', 'view')
  );
CREATE POLICY psub_insert ON payment_submissions FOR INSERT
  WITH CHECK (erp_has_permission('sales', 'create') OR erp_has_permission('procurement', 'create'));
CREATE POLICY psub_update ON payment_submissions FOR UPDATE
  USING (erp_has_permission('finance', 'edit'));

-- ───────────────────────────────────────────────────────
-- CREDIT NOTES (018)
-- ───────────────────────────────────────────────────────
CREATE POLICY cn_select ON credit_notes FOR SELECT
  USING (erp_has_permission('sales', 'view'));
CREATE POLICY cn_insert ON credit_notes FOR INSERT
  WITH CHECK (erp_has_permission('sales', 'create'));
CREATE POLICY cn_update ON credit_notes FOR UPDATE
  USING (erp_has_permission('sales', 'edit'));

CREATE POLICY cn_items_select ON credit_note_items FOR SELECT
  USING (erp_has_permission('sales', 'view'));
CREATE POLICY cn_items_staff ON credit_note_items FOR ALL
  USING (erp_has_permission('sales', 'edit'));

CREATE POLICY cna_select ON credit_note_applications FOR SELECT
  USING (erp_has_permission('sales', 'view') OR erp_has_permission('finance', 'view'));
CREATE POLICY cna_insert ON credit_note_applications FOR INSERT
  WITH CHECK (erp_has_permission('finance', 'create'));

-- ───────────────────────────────────────────────────────
-- FINANCIAL LIMITS & OVERRIDES (019)
-- Only owner/admin can manage these
-- ───────────────────────────────────────────────────────
CREATE POLICY emp_overrides_select ON employee_permission_overrides FOR SELECT
  USING (erp_has_permission('employees', 'view'));
CREATE POLICY emp_overrides_staff ON employee_permission_overrides FOR ALL
  USING (erp_has_permission('employees', 'edit'));

CREATE POLICY emp_limits_select ON employee_financial_limits FOR SELECT
  USING (erp_has_permission('employees', 'view'));
CREATE POLICY emp_limits_staff ON employee_financial_limits FOR ALL
  USING (erp_has_permission('employees', 'edit'));

CREATE POLICY escalations_select ON approval_escalations FOR SELECT
  USING (erp_has_permission('settings', 'view'));
CREATE POLICY escalations_staff ON approval_escalations FOR ALL
  USING (erp_has_permission('settings', 'edit'));
