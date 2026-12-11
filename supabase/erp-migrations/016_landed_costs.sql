-- Landed cost allocation: freight, customs, insurance, and other import costs
-- allocated to specific goods receipt items and reflected in moving weighted average cost.
-- Apply landed costs AFTER confirming the GRN to get accurate total unit costs.

-- ───────────────────────────────────────────────────────
-- ENUMS
-- ───────────────────────────────────────────────────────
CREATE TYPE landed_cost_method AS ENUM (
  'by_value',    -- proportional to line value
  'by_quantity', -- equal per unit
  'by_weight',   -- requires weight data on items
  'manual'       -- manually set per line
);

-- ───────────────────────────────────────────────────────
-- LANDED COSTS HEADER
-- ───────────────────────────────────────────────────────
CREATE TABLE landed_costs (
  id                   uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  lc_number            text UNIQUE NOT NULL,
  grn_id               uuid REFERENCES goods_receipts(id),
  si_id                uuid REFERENCES supplier_invoices(id),
  description          text NOT NULL,
  freight_amount_usd   numeric(14,3) NOT NULL DEFAULT 0 CHECK (freight_amount_usd >= 0),
  customs_amount_usd   numeric(14,3) NOT NULL DEFAULT 0 CHECK (customs_amount_usd >= 0),
  insurance_amount_usd numeric(14,3) NOT NULL DEFAULT 0 CHECK (insurance_amount_usd >= 0),
  other_amount_usd     numeric(14,3) NOT NULL DEFAULT 0 CHECK (other_amount_usd >= 0),
  total_amount_usd     numeric(14,3) GENERATED ALWAYS AS (
    freight_amount_usd + customs_amount_usd + insurance_amount_usd + other_amount_usd
  ) STORED,
  allocation_method    landed_cost_method NOT NULL DEFAULT 'by_value',
  status               document_status NOT NULL DEFAULT 'draft',
  applied_at           timestamptz,
  applied_by           uuid REFERENCES employees(id),
  created_by           uuid REFERENCES employees(id),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

-- ───────────────────────────────────────────────────────
-- LANDED COST ALLOCATION LINES
-- One row per GRN item; records how much landed cost was allocated
-- and the resulting total unit cost used to update weighted average.
-- ───────────────────────────────────────────────────────
CREATE TABLE landed_cost_lines (
  id                   uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  lc_id                uuid NOT NULL REFERENCES landed_costs(id) ON DELETE CASCADE,
  grn_item_id          uuid NOT NULL REFERENCES goods_receipt_items(id),
  variant_id           uuid NOT NULL REFERENCES product_variants(id),
  quantity_received    numeric(12,3) NOT NULL CHECK (quantity_received > 0),
  base_cost_usd        numeric(12,4) NOT NULL CHECK (base_cost_usd >= 0),
  allocated_amount_usd numeric(14,3) NOT NULL DEFAULT 0 CHECK (allocated_amount_usd >= 0),
  landed_cost_per_unit numeric(12,6) NOT NULL DEFAULT 0,
  total_unit_cost_usd  numeric(12,6) NOT NULL DEFAULT 0,  -- base + landed per unit
  sort_order           integer NOT NULL DEFAULT 0,
  UNIQUE (lc_id, grn_item_id)
);

-- ───────────────────────────────────────────────────────
-- TRIGGERS
-- ───────────────────────────────────────────────────────
CREATE TRIGGER landed_costs_updated_at
  BEFORE UPDATE ON landed_costs FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER landed_costs_audit
  AFTER INSERT OR UPDATE OR DELETE ON landed_costs
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- ───────────────────────────────────────────────────────
-- RLS
-- ───────────────────────────────────────────────────────
ALTER TABLE landed_costs      ENABLE ROW LEVEL SECURITY;
ALTER TABLE landed_cost_lines ENABLE ROW LEVEL SECURITY;

CREATE SEQUENCE IF NOT EXISTS landed_cost_seq START 1;
