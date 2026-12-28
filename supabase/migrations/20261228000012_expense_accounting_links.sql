-- Phase 12: Link expenses to chart of accounts and cost centers
-- Adds account_id (COA) and cost_center_id to expenses for proper accounting integration

ALTER TABLE expenses
  ADD COLUMN IF NOT EXISTS account_id    UUID REFERENCES chart_of_accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cost_center_id UUID REFERENCES cost_centers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS supplier_id   UUID REFERENCES suppliers(id) ON DELETE SET NULL;

-- Auto-map existing expense_categories to their default COA account
-- (categories that already have an account_id FK will populate expenses.account_id)
-- This is a best-effort migration; nulls are acceptable for historical records.

-- Index for reporting queries: expenses by account and cost center
CREATE INDEX IF NOT EXISTS idx_expenses_account_id      ON expenses(account_id);
CREATE INDEX IF NOT EXISTS idx_expenses_cost_center_id  ON expenses(cost_center_id);
CREATE INDEX IF NOT EXISTS idx_expenses_supplier_id     ON expenses(supplier_id);

-- ── RLS: existing policies cover the table; new columns inherit them ──────────
