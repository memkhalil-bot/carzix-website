-- ────────────────────────────────────────────────────────────────────────────
-- CARZIX — Finance tables (Phase 2 — Finance Core)
-- Run in Supabase SQL Editor → New query
--
-- Tables:
--   1. factory_payables          — supplier / factory invoices owed by CARZIX
--   2. factory_payable_payments  — individual payments against a payable
--   3. expenses                  — operational expenses (marketing, admin, etc.)
--   4. sales_invoices            — sales invoices issued to customers
--   5. sales_invoice_items       — line items for each sales invoice
-- ────────────────────────────────────────────────────────────────────────────

-- ── 1. factory_payables ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS factory_payables (
  id               UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),

  supplier_name    TEXT          NOT NULL,
  supplier_name_ar TEXT,

  invoice_ref      TEXT,         -- supplier's own invoice number/reference
  invoice_date     DATE,
  due_date         DATE,

  currency         TEXT          NOT NULL DEFAULT 'QAR',
  total_amount     NUMERIC(14,2) NOT NULL DEFAULT 0,
  amount_paid      NUMERIC(14,2) NOT NULL DEFAULT 0,
  -- remaining = total_amount - amount_paid (computed in app)

  -- unpaid / partially_paid / paid / cancelled
  status           TEXT          NOT NULL DEFAULT 'unpaid',

  -- purchase / shipping / customs / samples / other
  category         TEXT,
  description      TEXT,
  notes            TEXT
);

-- ── 2. factory_payable_payments ───────────────────────────────────────────────
-- Individual payment transactions against a factory_payable.
-- When a payment is recorded, the app updates factory_payables.amount_paid
-- and recalculates the payable status (unpaid → partially_paid → paid).
CREATE TABLE IF NOT EXISTS factory_payable_payments (
  id             UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),

  payable_id     UUID          NOT NULL REFERENCES factory_payables(id) ON DELETE CASCADE,

  payment_date   DATE          NOT NULL DEFAULT CURRENT_DATE,
  amount         NUMERIC(14,2) NOT NULL,
  currency       TEXT          NOT NULL DEFAULT 'QAR',

  -- cash / bank / cheque / other
  method         TEXT          NOT NULL DEFAULT 'bank',
  reference      TEXT,         -- cheque number, bank transfer reference, etc.
  notes          TEXT
);

-- ── 3. expenses ───────────────────────────────────────────────────────────────
-- Operational expenses tracked against 8 categories.
CREATE TABLE IF NOT EXISTS expenses (
  id             UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),

  expense_date   DATE          NOT NULL DEFAULT CURRENT_DATE,

  -- marketing / admin / purchases / shipping / customs / samples / commission / other
  category       TEXT          NOT NULL DEFAULT 'other',
  description    TEXT          NOT NULL,
  amount         NUMERIC(14,2) NOT NULL,
  currency       TEXT          NOT NULL DEFAULT 'QAR',

  -- cash / bank / cheque / other
  method         TEXT,
  reference      TEXT,
  notes          TEXT
);

-- ── 4. sales_invoices ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS sales_invoices (
  id               UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),

  invoice_number   TEXT          NOT NULL UNIQUE,  -- e.g. INV-2026-001

  invoice_date     DATE          NOT NULL DEFAULT CURRENT_DATE,
  due_date         DATE,

  customer_name    TEXT          NOT NULL,
  company_name     TEXT,
  email            TEXT,
  phone            TEXT,
  city             TEXT,

  -- Reserved for future quotation-to-invoice linking PR (nullable, not used in Finance Core)
  quotation_id     UUID          REFERENCES quotations(id) ON DELETE SET NULL,

  language         TEXT          NOT NULL DEFAULT 'ar',   -- ar / en (for print)

  -- draft / issued / paid / partially_paid / cancelled
  status           TEXT          NOT NULL DEFAULT 'draft',

  currency         TEXT          NOT NULL DEFAULT 'QAR',
  subtotal         NUMERIC(14,2) NOT NULL DEFAULT 0,
  discount_amount  NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_amount     NUMERIC(14,2) NOT NULL DEFAULT 0,
  amount_paid      NUMERIC(14,2) NOT NULL DEFAULT 0,
  -- remaining = total_amount - amount_paid (computed in app)

  payment_terms    TEXT,
  delivery_terms   TEXT,
  notes            TEXT
);

-- ── 5. sales_invoice_items ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS sales_invoice_items (
  id               UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),

  invoice_id       UUID          NOT NULL REFERENCES sales_invoices(id) ON DELETE CASCADE,

  -- Reserved for future product/inventory linking PR (nullable, not used in Finance Core)
  product_id       UUID          REFERENCES products(id) ON DELETE SET NULL,
  inventory_id     UUID          REFERENCES inventory(id) ON DELETE SET NULL,

  product_name     TEXT          NOT NULL,
  product_name_ar  TEXT,
  description      TEXT,

  quantity         NUMERIC(12,3) NOT NULL DEFAULT 1,
  unit             TEXT,
  unit_price       NUMERIC(14,2) NOT NULL DEFAULT 0,
  discount_percent NUMERIC(5,2)  NOT NULL DEFAULT 0,
  discount_amount  NUMERIC(14,2) NOT NULL DEFAULT 0,
  line_total       NUMERIC(14,2) NOT NULL DEFAULT 0
);

-- ── Triggers: auto-update updated_at ─────────────────────────────────────────
-- Note: update_updated_at_column() function was created in 20260703000000_create_inventory.sql
CREATE TRIGGER factory_payables_updated_at
  BEFORE UPDATE ON factory_payables
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER sales_invoices_updated_at
  BEFORE UPDATE ON sales_invoices
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ── Indexes ───────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_factory_payables_supplier  ON factory_payables (supplier_name);
CREATE INDEX IF NOT EXISTS idx_factory_payables_status    ON factory_payables (status);
CREATE INDEX IF NOT EXISTS idx_factory_payables_due_date  ON factory_payables (due_date);
CREATE INDEX IF NOT EXISTS idx_fp_payments_payable        ON factory_payable_payments (payable_id);
CREATE INDEX IF NOT EXISTS idx_expenses_date              ON expenses (expense_date);
CREATE INDEX IF NOT EXISTS idx_expenses_category          ON expenses (category);
CREATE INDEX IF NOT EXISTS idx_sales_invoices_status      ON sales_invoices (status);
CREATE INDEX IF NOT EXISTS idx_sales_invoices_number      ON sales_invoices (invoice_number);
CREATE INDEX IF NOT EXISTS idx_sales_invoice_items_inv    ON sales_invoice_items (invoice_id);

-- ── Row Level Security ────────────────────────────────────────────────────────
ALTER TABLE factory_payables         ENABLE ROW LEVEL SECURITY;
ALTER TABLE factory_payable_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_invoices           ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_invoice_items      ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin full access on factory_payables"
  ON factory_payables FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Admin full access on factory_payable_payments"
  ON factory_payable_payments FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Admin full access on expenses"
  ON expenses FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Admin full access on sales_invoices"
  ON sales_invoices FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Admin full access on sales_invoice_items"
  ON sales_invoice_items FOR ALL TO authenticated USING (true) WITH CHECK (true);
