-- ────────────────────────────────────────────────────────────────────────────
-- CARZIX — Quotation items enrichment (Phase 5 — Quotation Workflow)
-- Run in Supabase SQL Editor → New query
--
-- Adds four nullable columns to quotation_items so that items round-trip
-- correctly through the Convert-to-Invoice flow.
-- ────────────────────────────────────────────────────────────────────────────

ALTER TABLE quotation_items
  ADD COLUMN IF NOT EXISTS product_name_ar TEXT,
  ADD COLUMN IF NOT EXISTS description      TEXT,
  ADD COLUMN IF NOT EXISTS unit             TEXT,
  ADD COLUMN IF NOT EXISTS inventory_id     UUID REFERENCES inventory(id);
