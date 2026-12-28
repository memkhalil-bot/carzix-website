-- Migration: Price List Enhancements
-- Adds: updated_at tracking on variant_prices, price history table with auto-trigger

-- 1. Add tracking columns to variant_prices
ALTER TABLE variant_prices
  ADD COLUMN IF NOT EXISTS updated_at   TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_by   UUID REFERENCES auth.users(id);

-- Auto-update timestamp
DROP TRIGGER IF EXISTS variant_prices_set_updated_at ON variant_prices;
CREATE TRIGGER variant_prices_set_updated_at
  BEFORE UPDATE ON variant_prices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Price history table
CREATE TABLE IF NOT EXISTS product_price_history (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_price_id UUID        NOT NULL REFERENCES variant_prices(id) ON DELETE CASCADE,
  variant_id       UUID        NOT NULL REFERENCES product_variants(id),
  price_tier_id    UUID        NOT NULL REFERENCES price_tiers(id),
  old_unit_price   NUMERIC(12,4),
  new_unit_price   NUMERIC(12,4),
  old_cost_price   NUMERIC(12,4),
  new_cost_price   NUMERIC(12,4),
  changed_by       UUID        REFERENCES auth.users(id),
  changed_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  change_source    TEXT        DEFAULT 'manual',    -- manual | import | bulk_edit
  org_id           UUID        NOT NULL
);

ALTER TABLE product_price_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "price_history_org_select" ON product_price_history
  FOR SELECT USING (
    org_id = (SELECT org_id FROM user_profiles WHERE user_id = auth.uid() LIMIT 1)
  );

CREATE POLICY "price_history_org_insert" ON product_price_history
  FOR INSERT WITH CHECK (
    org_id = (SELECT org_id FROM user_profiles WHERE user_id = auth.uid() LIMIT 1)
  );

CREATE INDEX IF NOT EXISTS idx_price_history_variant_at
  ON product_price_history(variant_id, changed_at DESC);

CREATE INDEX IF NOT EXISTS idx_price_history_vp
  ON product_price_history(variant_price_id, changed_at DESC);

-- 3. Trigger: auto-record history on price change
CREATE OR REPLACE FUNCTION record_price_history()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_org_id UUID;
BEGIN
  -- Only record if price actually changed
  IF OLD.unit_price IS NOT DISTINCT FROM NEW.unit_price
     AND OLD.cost_price IS NOT DISTINCT FROM NEW.cost_price THEN
    RETURN NEW;
  END IF;

  SELECT org_id INTO v_org_id
  FROM user_profiles
  WHERE user_id = auth.uid()
  LIMIT 1;

  IF v_org_id IS NULL THEN
    RETURN NEW;  -- skip if no org context (e.g. service_role triggers)
  END IF;

  INSERT INTO product_price_history (
    variant_price_id,
    variant_id,
    price_tier_id,
    old_unit_price,
    new_unit_price,
    old_cost_price,
    new_cost_price,
    changed_by,
    org_id
  ) VALUES (
    NEW.id,
    NEW.variant_id,
    NEW.price_tier_id,
    OLD.unit_price,
    NEW.unit_price,
    OLD.cost_price,
    NEW.cost_price,
    auth.uid(),
    v_org_id
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS variant_prices_history ON variant_prices;
CREATE TRIGGER variant_prices_history
  AFTER UPDATE ON variant_prices
  FOR EACH ROW EXECUTE FUNCTION record_price_history();
