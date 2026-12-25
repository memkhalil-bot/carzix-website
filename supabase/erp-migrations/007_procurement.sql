-- Procurement: purchase orders, goods receipts, supplier payments

CREATE TABLE purchase_orders (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  po_number        text UNIQUE NOT NULL,
  supplier_id      uuid REFERENCES suppliers(id),
  supplier_name    text NOT NULL,
  status           approval_status NOT NULL DEFAULT 'draft',
  currency         currency_code NOT NULL DEFAULT 'USD',
  exchange_rate    numeric(10,4) NOT NULL DEFAULT 3.6400,
  subtotal         numeric(14,3) NOT NULL DEFAULT 0,
  freight_cost     numeric(14,3) NOT NULL DEFAULT 0,
  other_costs      numeric(14,3) NOT NULL DEFAULT 0,
  total_amount     numeric(14,3) NOT NULL DEFAULT 0,
  expected_date    date,
  notes            text,
  created_by       uuid REFERENCES employees(id),
  approved_by      uuid REFERENCES employees(id),
  approved_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE purchase_order_items (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  po_id            uuid NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  variant_id       uuid REFERENCES product_variants(id),
  description      text NOT NULL,
  quantity_ordered numeric(12,3) NOT NULL CHECK (quantity_ordered > 0),
  unit_cost        numeric(12,4) NOT NULL CHECK (unit_cost >= 0),
  currency         currency_code NOT NULL DEFAULT 'USD',
  line_total       numeric(14,3) NOT NULL,
  quantity_received numeric(12,3) NOT NULL DEFAULT 0,
  sort_order       integer NOT NULL DEFAULT 0
);

CREATE TABLE goods_receipts (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  grn_number       text UNIQUE NOT NULL,
  po_id            uuid REFERENCES purchase_orders(id),
  supplier_id      uuid REFERENCES suppliers(id),
  warehouse_id     uuid NOT NULL REFERENCES warehouses(id),
  receipt_date     date NOT NULL DEFAULT CURRENT_DATE,
  status           document_status NOT NULL DEFAULT 'draft',
  notes            text,
  received_by      uuid REFERENCES employees(id),
  confirmed_by     uuid REFERENCES employees(id),
  confirmed_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE goods_receipt_items (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  grn_id           uuid NOT NULL REFERENCES goods_receipts(id) ON DELETE CASCADE,
  po_item_id       uuid REFERENCES purchase_order_items(id),
  variant_id       uuid NOT NULL REFERENCES product_variants(id),
  quantity_received numeric(12,3) NOT NULL CHECK (quantity_received > 0),
  unit_cost_usd    numeric(12,4) NOT NULL,
  batch_number     text,
  expiry_date      date
);

-- Triggers
CREATE TRIGGER purchase_orders_updated_at
  BEFORE UPDATE ON purchase_orders FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER goods_receipts_updated_at
  BEFORE UPDATE ON goods_receipts FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER purchase_orders_audit
  AFTER INSERT OR UPDATE OR DELETE ON purchase_orders
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- RLS
ALTER TABLE purchase_orders       ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_items  ENABLE ROW LEVEL SECURITY;
ALTER TABLE goods_receipts        ENABLE ROW LEVEL SECURITY;
ALTER TABLE goods_receipt_items   ENABLE ROW LEVEL SECURITY;
