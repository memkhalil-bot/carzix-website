-- Pricing tiers, inventory, and transaction ledger

CREATE TABLE price_tiers (
  id          uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  name        text NOT NULL,
  name_ar     text,
  description text,
  is_default  boolean NOT NULL DEFAULT false,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE variant_prices (
  id              uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  variant_id      uuid NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  price_tier_id   uuid NOT NULL REFERENCES price_tiers(id) ON DELETE CASCADE,
  unit_price      numeric(12,3) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  currency        currency_code NOT NULL DEFAULT 'QAR',
  is_approved     boolean NOT NULL DEFAULT false,  -- zero prices stay unapproved
  approved_by     uuid REFERENCES employees(id),
  approved_at     timestamptz,
  effective_from  date NOT NULL DEFAULT CURRENT_DATE,
  effective_to    date,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (variant_id, price_tier_id, effective_from)
);

-- Warehouses (extendable; starts with one default warehouse)
CREATE TABLE warehouses (
  id          uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  code        text UNIQUE NOT NULL,
  name        text NOT NULL,
  name_ar     text,
  address     text,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Current stock levels (materialized from inventory_transactions)
CREATE TABLE inventory (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  variant_id       uuid NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  warehouse_id     uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
  quantity_on_hand numeric(12,3) NOT NULL DEFAULT 0,
  quantity_reserved numeric(12,3) NOT NULL DEFAULT 0,
  minimum_stock    numeric(12,3) NOT NULL DEFAULT 0,
  average_cost_usd numeric(12,4) NOT NULL DEFAULT 0,  -- weighted average cost in USD
  last_counted_at  timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (variant_id, warehouse_id),
  CONSTRAINT qty_non_negative CHECK (quantity_on_hand >= 0)
);

-- Every stock movement is a journal entry here
CREATE TABLE inventory_transactions (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  txn_number       text UNIQUE NOT NULL,
  txn_type         inventory_txn_type NOT NULL,
  variant_id       uuid NOT NULL REFERENCES product_variants(id),
  warehouse_id     uuid NOT NULL REFERENCES warehouses(id),
  quantity         numeric(12,3) NOT NULL,  -- positive = in, negative = out
  unit_cost_usd    numeric(12,4),
  reference_type   text,   -- 'purchase_receipt','sale_invoice','adjustment'
  reference_id     uuid,
  note             text,
  performed_by     uuid REFERENCES employees(id),
  performed_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON inventory_transactions (variant_id, warehouse_id, performed_at DESC);
CREATE INDEX ON inventory_transactions (reference_type, reference_id);

-- Triggers
CREATE TRIGGER variant_prices_updated_at
  BEFORE UPDATE ON variant_prices
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER inventory_updated_at
  BEFORE UPDATE ON inventory
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Guard: prevent direct edits to quantity_on_hand (must go via RPC)
CREATE OR REPLACE FUNCTION inventory_guard()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.quantity_on_hand <> OLD.quantity_on_hand
     AND current_setting('app.bypass_inventory_guard', TRUE) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION 'inventory.quantity_on_hand is read-only. Use the adjust_inventory RPC.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER inventory_quantity_guard
  BEFORE UPDATE ON inventory
  FOR EACH ROW EXECUTE FUNCTION inventory_guard();

-- RLS
ALTER TABLE price_tiers           ENABLE ROW LEVEL SECURITY;
ALTER TABLE variant_prices        ENABLE ROW LEVEL SECURITY;
ALTER TABLE warehouses            ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory             ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_transactions ENABLE ROW LEVEL SECURITY;
