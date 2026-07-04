-- ────────────────────────────────────────────────────────────────────────────
-- CARZIX — Inventory stock deduction flags on sales_invoices
-- Run in Supabase SQL Editor → New query
--
-- Adds two idempotency flags to prevent double-deduction / double-return:
--   stock_deducted  — true once inventory quantities have been decremented
--   stock_returned  — true once inventory quantities have been restored
--                     (only applicable if invoice is later cancelled)
-- ────────────────────────────────────────────────────────────────────────────

ALTER TABLE sales_invoices
  ADD COLUMN IF NOT EXISTS stock_deducted BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS stock_returned BOOLEAN NOT NULL DEFAULT false;

-- Index helps the summary queries that filter by deduction state (optional but cheap)
CREATE INDEX IF NOT EXISTS idx_sales_invoices_stock_deducted ON sales_invoices (stock_deducted);
