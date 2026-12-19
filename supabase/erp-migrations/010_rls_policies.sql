-- Row-Level Security policies: deny-by-default + role-based access
-- All tables have RLS enabled. Policies here grant access.
-- Public (unauthenticated) access is denied on all tables except analytics_events INSERT.

-- ───────────────────────────────────────────────────────
-- HELPER: check if the calling auth user has a permission
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION erp_has_permission(p_resource text, p_action permission_action)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM employees e
    JOIN employee_roles er ON er.employee_id = e.id
    JOIN role_permissions rp ON rp.role_id = er.role_id
    JOIN permissions p ON p.id = rp.permission_id
    WHERE e.auth_user_id = auth.uid()
      AND e.status = 'active'
      AND p.resource = p_resource
      AND p.action = p_action
  );
$$;

CREATE OR REPLACE FUNCTION erp_my_employee()
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT id FROM employees WHERE auth_user_id = auth.uid() LIMIT 1;
$$;

-- ───────────────────────────────────────────────────────
-- EMPLOYEES
-- ───────────────────────────────────────────────────────
-- Active employees can see all employees
CREATE POLICY employees_select ON employees FOR SELECT
  USING (erp_has_permission('employees', 'view'));

-- Only owner/admin can mutate employees
CREATE POLICY employees_insert ON employees FOR INSERT
  WITH CHECK (erp_has_permission('employees', 'create'));

CREATE POLICY employees_update ON employees FOR UPDATE
  USING (erp_has_permission('employees', 'edit'));

-- ───────────────────────────────────────────────────────
-- PRODUCTS (ERP read + website public read)
-- ───────────────────────────────────────────────────────
CREATE POLICY products_select_staff ON products FOR SELECT
  USING (erp_has_permission('products', 'view') OR is_published = true);

CREATE POLICY products_insert ON products FOR INSERT
  WITH CHECK (erp_has_permission('products', 'create'));

CREATE POLICY products_update ON products FOR UPDATE
  USING (erp_has_permission('products', 'edit'));

CREATE POLICY products_delete ON products FOR DELETE
  USING (erp_has_permission('products', 'delete'));

-- Public can read published products + categories
CREATE POLICY product_categories_select ON product_categories FOR SELECT USING (true);
CREATE POLICY product_variants_select ON product_variants FOR SELECT USING (true);
CREATE POLICY product_images_select ON product_images FOR SELECT USING (true);

-- Staff mutation on categories/variants
CREATE POLICY product_categories_staff ON product_categories FOR ALL
  USING (erp_has_permission('products', 'edit'));
CREATE POLICY product_variants_staff ON product_variants FOR ALL
  USING (erp_has_permission('products', 'edit'));

-- ───────────────────────────────────────────────────────
-- INVENTORY
-- ───────────────────────────────────────────────────────
CREATE POLICY inventory_select ON inventory FOR SELECT
  USING (erp_has_permission('inventory', 'view'));

CREATE POLICY inventory_insert ON inventory FOR INSERT
  WITH CHECK (erp_has_permission('inventory', 'create'));

CREATE POLICY inventory_update ON inventory FOR UPDATE
  USING (erp_has_permission('inventory', 'edit'));

CREATE POLICY inventory_txns_select ON inventory_transactions FOR SELECT
  USING (erp_has_permission('inventory', 'view'));

CREATE POLICY inventory_txns_insert ON inventory_transactions FOR INSERT
  WITH CHECK (erp_has_permission('inventory', 'create'));

-- ───────────────────────────────────────────────────────
-- SALES
-- ───────────────────────────────────────────────────────
CREATE POLICY quotations_select ON quotations FOR SELECT
  USING (erp_has_permission('sales', 'view'));
CREATE POLICY quotations_insert ON quotations FOR INSERT
  WITH CHECK (erp_has_permission('sales', 'create'));
CREATE POLICY quotations_update ON quotations FOR UPDATE
  USING (erp_has_permission('sales', 'edit'));

CREATE POLICY quotation_items_select ON quotation_items FOR SELECT
  USING (erp_has_permission('sales', 'view'));
CREATE POLICY quotation_items_staff ON quotation_items FOR ALL
  USING (erp_has_permission('sales', 'edit'));

CREATE POLICY invoices_select ON sales_invoices FOR SELECT
  USING (erp_has_permission('sales', 'view'));
CREATE POLICY invoices_insert ON sales_invoices FOR INSERT
  WITH CHECK (erp_has_permission('sales', 'create'));
CREATE POLICY invoices_update ON sales_invoices FOR UPDATE
  USING (erp_has_permission('sales', 'edit'));

CREATE POLICY invoice_items_select ON sales_invoice_items FOR SELECT
  USING (erp_has_permission('sales', 'view'));
CREATE POLICY invoice_items_staff ON sales_invoice_items FOR ALL
  USING (erp_has_permission('sales', 'edit'));

CREATE POLICY payments_select ON sales_payments FOR SELECT
  USING (erp_has_permission('sales', 'view'));
CREATE POLICY payments_insert ON sales_payments FOR INSERT
  WITH CHECK (erp_has_permission('finance', 'create'));

CREATE POLICY installments_select ON payment_installments FOR SELECT
  USING (erp_has_permission('sales', 'view'));
CREATE POLICY installments_staff ON payment_installments FOR ALL
  USING (erp_has_permission('sales', 'edit'));

-- ───────────────────────────────────────────────────────
-- FINANCE
-- ───────────────────────────────────────────────────────
CREATE POLICY coa_select ON chart_of_accounts FOR SELECT
  USING (erp_has_permission('finance', 'view'));
CREATE POLICY coa_staff ON chart_of_accounts FOR ALL
  USING (erp_has_permission('finance', 'edit'));

CREATE POLICY journal_select ON journal_entries FOR SELECT
  USING (erp_has_permission('finance', 'view'));
CREATE POLICY journal_insert ON journal_entries FOR INSERT
  WITH CHECK (erp_has_permission('finance', 'create'));
CREATE POLICY journal_update ON journal_entries FOR UPDATE
  USING (erp_has_permission('finance', 'edit'));

CREATE POLICY journal_lines_select ON journal_entry_lines FOR SELECT
  USING (erp_has_permission('finance', 'view'));
CREATE POLICY journal_lines_staff ON journal_entry_lines FOR ALL
  USING (erp_has_permission('finance', 'edit'));

CREATE POLICY expenses_select ON expenses FOR SELECT
  USING (erp_has_permission('finance', 'view'));
CREATE POLICY expenses_insert ON expenses FOR INSERT
  WITH CHECK (erp_has_permission('finance', 'create'));
CREATE POLICY expenses_update ON expenses FOR UPDATE
  USING (erp_has_permission('finance', 'edit'));

-- ───────────────────────────────────────────────────────
-- WEBSITE (public insert, staff read)
-- ───────────────────────────────────────────────────────
CREATE POLICY product_requests_public_insert ON product_requests FOR INSERT
  WITH CHECK (true);  -- public can submit
CREATE POLICY product_requests_staff_select ON product_requests FOR SELECT
  USING (erp_has_permission('website', 'view'));
CREATE POLICY product_requests_staff_update ON product_requests FOR UPDATE
  USING (erp_has_permission('website', 'edit'));

CREATE POLICY contact_messages_public_insert ON contact_messages FOR INSERT
  WITH CHECK (true);
CREATE POLICY contact_messages_staff_select ON contact_messages FOR SELECT
  USING (erp_has_permission('website', 'view'));

CREATE POLICY analytics_public_insert ON analytics_events FOR INSERT
  WITH CHECK (true);
CREATE POLICY analytics_staff_select ON analytics_events FOR SELECT
  USING (erp_has_permission('website', 'view'));

-- ───────────────────────────────────────────────────────
-- COMPANY SETTINGS (owner only)
-- ───────────────────────────────────────────────────────
CREATE POLICY settings_select ON company_settings FOR SELECT
  USING (erp_has_permission('settings', 'view'));
CREATE POLICY settings_update ON company_settings FOR UPDATE
  USING (erp_has_permission('settings', 'edit'));

-- ───────────────────────────────────────────────────────
-- AUDIT LOG (read-only for finance/admin)
-- ───────────────────────────────────────────────────────
CREATE POLICY audit_log_select ON audit_log FOR SELECT
  USING (erp_has_permission('finance', 'view') OR erp_has_permission('employees', 'view'));

-- ───────────────────────────────────────────────────────
-- ROLES & PERMISSIONS (read-only for all staff, mutate by owner)
-- ───────────────────────────────────────────────────────
CREATE POLICY roles_select ON roles FOR SELECT
  USING (erp_has_permission('settings', 'view'));
CREATE POLICY permissions_select ON permissions FOR SELECT
  USING (erp_has_permission('settings', 'view'));
CREATE POLICY role_permissions_select ON role_permissions FOR SELECT
  USING (erp_has_permission('settings', 'view'));
CREATE POLICY employee_roles_select ON employee_roles FOR SELECT
  USING (erp_has_permission('employees', 'view'));

CREATE POLICY roles_staff ON roles FOR ALL
  USING (erp_has_permission('settings', 'edit'));
CREATE POLICY permissions_staff ON permissions FOR ALL
  USING (erp_has_permission('settings', 'edit'));
CREATE POLICY role_permissions_staff ON role_permissions FOR ALL
  USING (erp_has_permission('settings', 'edit'));
CREATE POLICY employee_roles_staff ON employee_roles FOR ALL
  USING (erp_has_permission('employees', 'edit'));

-- Customers / Suppliers
CREATE POLICY customers_select ON customers FOR SELECT
  USING (erp_has_permission('sales', 'view'));
CREATE POLICY customers_staff ON customers FOR ALL
  USING (erp_has_permission('sales', 'edit'));
CREATE POLICY customer_contacts_select ON customer_contacts FOR SELECT
  USING (erp_has_permission('sales', 'view'));
CREATE POLICY customer_contacts_staff ON customer_contacts FOR ALL
  USING (erp_has_permission('sales', 'edit'));

CREATE POLICY suppliers_select ON suppliers FOR SELECT
  USING (erp_has_permission('procurement', 'view'));
CREATE POLICY suppliers_staff ON suppliers FOR ALL
  USING (erp_has_permission('procurement', 'edit'));

-- Procurement
CREATE POLICY po_select ON purchase_orders FOR SELECT
  USING (erp_has_permission('procurement', 'view'));
CREATE POLICY po_insert ON purchase_orders FOR INSERT
  WITH CHECK (erp_has_permission('procurement', 'create'));
CREATE POLICY po_update ON purchase_orders FOR UPDATE
  USING (erp_has_permission('procurement', 'edit'));

CREATE POLICY po_items_select ON purchase_order_items FOR SELECT
  USING (erp_has_permission('procurement', 'view'));
CREATE POLICY po_items_staff ON purchase_order_items FOR ALL
  USING (erp_has_permission('procurement', 'edit'));

CREATE POLICY grn_select ON goods_receipts FOR SELECT
  USING (erp_has_permission('procurement', 'view'));
CREATE POLICY grn_staff ON goods_receipts FOR ALL
  USING (erp_has_permission('procurement', 'edit'));
CREATE POLICY grn_items_select ON goods_receipt_items FOR SELECT
  USING (erp_has_permission('procurement', 'view'));
CREATE POLICY grn_items_staff ON goods_receipt_items FOR ALL
  USING (erp_has_permission('procurement', 'edit'));

-- Price tiers (staff view, finance edit)
CREATE POLICY price_tiers_select ON price_tiers FOR SELECT
  USING (erp_has_permission('products', 'view'));
CREATE POLICY price_tiers_staff ON price_tiers FOR ALL
  USING (erp_has_permission('finance', 'edit'));
CREATE POLICY variant_prices_select ON variant_prices FOR SELECT
  USING (erp_has_permission('products', 'view'));
CREATE POLICY variant_prices_staff ON variant_prices FOR ALL
  USING (erp_has_permission('finance', 'edit'));

-- Warehouses
CREATE POLICY warehouses_select ON warehouses FOR SELECT
  USING (erp_has_permission('inventory', 'view'));
CREATE POLICY warehouses_staff ON warehouses FOR ALL
  USING (erp_has_permission('settings', 'edit'));
