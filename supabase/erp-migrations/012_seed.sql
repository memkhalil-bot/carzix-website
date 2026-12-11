-- Seed: roles, permissions, role-permission matrix, CoA, default warehouse, price tier

-- ───────────────────────────────────────────────────────
-- ROLES
-- ───────────────────────────────────────────────────────
INSERT INTO roles (id, name, name_ar, description, is_system) VALUES
  ('00000000-0000-0000-0000-000000000001', 'owner',     'المالك',       'Full access to everything',                      true),
  ('00000000-0000-0000-0000-000000000002', 'admin',     'مدير النظام',  'All ERP access except irreversible owner actions', true),
  ('00000000-0000-0000-0000-000000000003', 'finance',   'المحاسبة',     'Finance, payments, expenses, reports',            true),
  ('00000000-0000-0000-0000-000000000004', 'sales',     'المبيعات',     'Quotations, invoices, customers, requests',       true),
  ('00000000-0000-0000-0000-000000000005', 'warehouse', 'المستودع',     'Inventory and goods receipts',                    true),
  ('00000000-0000-0000-0000-000000000006', 'viewer',    'عرض فقط',      'Read-only access to all modules',                 true)
ON CONFLICT (name) DO NOTHING;

-- ───────────────────────────────────────────────────────
-- PERMISSIONS
-- ───────────────────────────────────────────────────────
INSERT INTO permissions (resource, action)
SELECT r, a::permission_action
FROM (VALUES
  ('products','view'),('products','create'),('products','edit'),('products','delete'),
  ('inventory','view'),('inventory','create'),('inventory','edit'),('inventory','delete'),
  ('sales','view'),('sales','create'),('sales','edit'),('sales','delete'),('sales','approve'),('sales','export'),
  ('procurement','view'),('procurement','create'),('procurement','edit'),('procurement','delete'),('procurement','approve'),
  ('finance','view'),('finance','create'),('finance','edit'),('finance','delete'),('finance','approve'),('finance','export'),
  ('customers','view'),('customers','create'),('customers','edit'),('customers','delete'),
  ('employees','view'),('employees','create'),('employees','edit'),('employees','delete'),
  ('settings','view'),('settings','edit'),
  ('website','view'),('website','edit'),
  ('reports','view'),('reports','export')
) AS t(r, a)
ON CONFLICT (resource, action) DO NOTHING;

-- ───────────────────────────────────────────────────────
-- ROLE-PERMISSION MATRIX
-- ───────────────────────────────────────────────────────
-- Owner: all permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000001', id FROM permissions
ON CONFLICT DO NOTHING;

-- Admin: all except settings.edit (owner only for irreversible)
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000002', id FROM permissions
WHERE NOT (resource = 'settings' AND action = 'delete')
ON CONFLICT DO NOTHING;

-- Finance: finance.*, reports, view sales/procurement/inventory
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000003', id FROM permissions
WHERE resource IN ('finance','reports')
   OR (resource IN ('sales','procurement','inventory','products','customers') AND action = 'view')
   OR (resource = 'settings' AND action = 'view')
   OR (resource = 'employees' AND action = 'view')
ON CONFLICT DO NOTHING;

-- Sales: sales.*, customers.*, products view, website view+edit
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000004', id FROM permissions
WHERE resource IN ('sales','customers')
   OR (resource IN ('products','inventory','finance') AND action = 'view')
   OR resource = 'website'
   OR (resource = 'reports' AND action = 'view')
ON CONFLICT DO NOTHING;

-- Warehouse: inventory.*, procurement.*, products view
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000005', id FROM permissions
WHERE resource IN ('inventory','procurement')
   OR (resource = 'products' AND action IN ('view','edit'))
   OR (resource = 'reports' AND action = 'view')
ON CONFLICT DO NOTHING;

-- Viewer: view only across all
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000006', id FROM permissions
WHERE action = 'view'
ON CONFLICT DO NOTHING;

-- ───────────────────────────────────────────────────────
-- CHART OF ACCOUNTS
-- ───────────────────────────────────────────────────────
INSERT INTO chart_of_accounts (code, name, name_ar, account_type, is_control, normal_balance) VALUES
  -- Assets
  ('1000', 'Cash',              'النقدية',         'asset', false, 'debit'),
  ('1100', 'Bank Accounts',     'حسابات بنكية',    'asset', false, 'debit'),
  ('1200', 'Accounts Receivable','ذمم مدينة',      'asset', true,  'debit'),
  ('1300', 'Inventory',         'المخزون',         'asset', true,  'debit'),
  ('1400', 'Prepaid Expenses',  'مصاريف مدفوعة مقدما','asset',false,'debit'),
  -- Liabilities
  ('2000', 'Accounts Payable',  'ذمم دائنة',       'liability', true,  'credit'),
  ('2100', 'Taxes Payable',     'ضرائب مستحقة',    'liability', false, 'credit'),
  ('2200', 'Accrued Expenses',  'مصاريف مستحقة',   'liability', false, 'credit'),
  -- Equity
  ('3000', 'Owner Capital',     'رأس مال المالك',  'equity', false, 'credit'),
  ('3100', 'Retained Earnings', 'الأرباح المحتجزة','equity', false, 'credit'),
  -- Revenue
  ('4000', 'Product Sales',     'مبيعات المنتجات', 'revenue', false, 'credit'),
  ('4100', 'Other Revenue',     'إيرادات أخرى',    'revenue', false, 'credit'),
  -- Expenses
  ('5000', 'Cost of Goods Sold','تكلفة البضاعة المباعة','expense',false,'debit'),
  ('5100', 'Administrative',    'مصاريف إدارية',   'expense', false, 'debit'),
  ('5200', 'Marketing',         'مصاريف تسويق',    'expense', false, 'debit'),
  ('5300', 'Logistics',         'مصاريف شحن ونقل', 'expense', false, 'debit'),
  ('5400', 'Technology',        'مصاريف تقنية',    'expense', false, 'debit')
ON CONFLICT (code) DO NOTHING;

-- ───────────────────────────────────────────────────────
-- EXPENSE CATEGORIES (mapped to CoA)
-- ───────────────────────────────────────────────────────
INSERT INTO expense_categories (name, name_ar, code)
VALUES
  ('Purchases',      'مشتريات',         'purchases'),
  ('Administrative', 'إدارية',          'admin'),
  ('Marketing',      'تسويق',           'marketing'),
  ('Technology',     'تقنية',           'technology'),
  ('Logistics',      'شحن ونقل',        'logistics'),
  ('Other',          'أخرى',            'other')
ON CONFLICT DO NOTHING;

-- ───────────────────────────────────────────────────────
-- DEFAULT WAREHOUSE
-- ───────────────────────────────────────────────────────
INSERT INTO warehouses (id, code, name, name_ar) VALUES
  ('00000000-0000-0000-0001-000000000001', 'MAIN', 'Main Warehouse', 'المستودع الرئيسي')
ON CONFLICT (code) DO NOTHING;

-- ───────────────────────────────────────────────────────
-- DEFAULT PRICE TIER
-- ───────────────────────────────────────────────────────
INSERT INTO price_tiers (id, name, name_ar, is_default) VALUES
  ('00000000-0000-0000-0002-000000000001', 'Standard', 'قياسي', true)
ON CONFLICT DO NOTHING;

-- ───────────────────────────────────────────────────────
-- COMPANY SETTINGS (singleton)
-- ───────────────────────────────────────────────────────
INSERT INTO company_settings (
  company_name, company_name_ar, website, base_currency,
  next_invoice_number, next_quotation_number,
  invoice_prefix, quotation_prefix
) VALUES (
  'CARZIX', 'كارزيكس', 'https://carzix.qa', 'QAR',
  2, 2,
  'INV', 'CZX-QTN'
) ON CONFLICT (singleton_guard) DO NOTHING;
