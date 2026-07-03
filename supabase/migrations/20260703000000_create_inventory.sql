-- ────────────────────────────────────────────────────────────────────────────
-- CARZIX — Inventory table
-- Run this in the Supabase SQL Editor (Project → SQL Editor → New query)
-- ────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS inventory (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),

  product_name       TEXT        NOT NULL,
  product_name_ar    TEXT,
  sku                TEXT        UNIQUE,
  category           TEXT,
  unit               TEXT,                    -- e.g. pieces / liters / kg / boxes

  quantity_in_stock  INTEGER     NOT NULL DEFAULT 0,
  minimum_stock      INTEGER     NOT NULL DEFAULT 0,

  cost_price         NUMERIC(12, 2),
  selling_price      NUMERIC(12, 2),

  is_active          BOOLEAN     NOT NULL DEFAULT true,
  notes              TEXT,

  -- Optional link to price_list for future cross-reference
  price_list_id      UUID REFERENCES price_list(id) ON DELETE SET NULL
);

-- Auto-update updated_at on row change
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER inventory_updated_at
  BEFORE UPDATE ON inventory
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Index for fast search by name / sku / category
CREATE INDEX IF NOT EXISTS idx_inventory_product_name ON inventory (product_name);
CREATE INDEX IF NOT EXISTS idx_inventory_category      ON inventory (category);
CREATE INDEX IF NOT EXISTS idx_inventory_is_active     ON inventory (is_active);

-- ────────────────────────────────────────────────────────────────────────────
-- RLS (Row Level Security)
-- Authenticated admins can read/write; public cannot access inventory.
-- ────────────────────────────────────────────────────────────────────────────
ALTER TABLE inventory ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users (admins) full access
CREATE POLICY "Admin full access on inventory"
  ON inventory
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
