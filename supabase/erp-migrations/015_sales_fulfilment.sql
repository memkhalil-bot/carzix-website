-- Sales orders, delivery notes, stock reservations, partial fulfilment
-- Flow: Quotation → Sales Order (customer commitment) → Stock Reservation
--       → Delivery Note (physical dispatch) → Sales Invoice (accounting)
-- A sales order triggers stock reservation; a delivery note releases reserved stock and creates inventory transactions.

-- ───────────────────────────────────────────────────────
-- ENUMS
-- ───────────────────────────────────────────────────────
CREATE TYPE delivery_status AS ENUM (
  'draft','picking','packed','dispatched','delivered','partial_return','cancelled'
);

-- ───────────────────────────────────────────────────────
-- SALES ORDERS
-- ───────────────────────────────────────────────────────
CREATE TABLE sales_orders (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_number     text UNIQUE NOT NULL,
  quotation_id     uuid REFERENCES quotations(id),
  customer_id      uuid REFERENCES customers(id),
  customer_name    text NOT NULL,
  status           document_status NOT NULL DEFAULT 'draft',
  currency         currency_code NOT NULL DEFAULT 'QAR',
  exchange_rate    numeric(10,4) NOT NULL DEFAULT 1.0,
  subtotal         numeric(14,3) NOT NULL DEFAULT 0,
  discount_amount  numeric(14,3) NOT NULL DEFAULT 0,
  vat_amount       numeric(14,3) NOT NULL DEFAULT 0,
  total_amount     numeric(14,3) NOT NULL DEFAULT 0,
  expected_delivery date,
  notes            text,
  notes_ar         text,
  created_by       uuid REFERENCES employees(id),
  confirmed_by     uuid REFERENCES employees(id),
  confirmed_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sales_order_items (
  id                 uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id           uuid NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  variant_id         uuid REFERENCES product_variants(id),
  warehouse_id       uuid REFERENCES warehouses(id),
  description        text NOT NULL,
  description_ar     text,
  quantity_ordered   numeric(12,3) NOT NULL CHECK (quantity_ordered > 0),
  quantity_reserved  numeric(12,3) NOT NULL DEFAULT 0 CHECK (quantity_reserved >= 0),
  quantity_delivered numeric(12,3) NOT NULL DEFAULT 0 CHECK (quantity_delivered >= 0),
  unit_price         numeric(12,3) NOT NULL CHECK (unit_price >= 0),
  discount_pct       numeric(5,2) NOT NULL DEFAULT 0,
  line_total         numeric(14,3) NOT NULL,
  sort_order         integer NOT NULL DEFAULT 0,
  CONSTRAINT reserved_le_ordered  CHECK (quantity_reserved  <= quantity_ordered),
  CONSTRAINT delivered_le_ordered CHECK (quantity_delivered <= quantity_ordered)
);

-- ───────────────────────────────────────────────────────
-- DELIVERY NOTES
-- ───────────────────────────────────────────────────────
CREATE TABLE delivery_notes (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  dn_number        text UNIQUE NOT NULL,
  order_id         uuid REFERENCES sales_orders(id),
  customer_id      uuid REFERENCES customers(id),
  customer_name    text NOT NULL,
  warehouse_id     uuid NOT NULL REFERENCES warehouses(id),
  status           delivery_status NOT NULL DEFAULT 'draft',
  dispatch_date    date,
  delivery_date    date,
  carrier          text,
  tracking_number  text,
  notes            text,
  prepared_by      uuid REFERENCES employees(id),
  dispatched_by    uuid REFERENCES employees(id),
  dispatched_at    timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE delivery_note_items (
  id                  uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  dn_id               uuid NOT NULL REFERENCES delivery_notes(id) ON DELETE CASCADE,
  order_item_id       uuid REFERENCES sales_order_items(id),
  variant_id          uuid NOT NULL REFERENCES product_variants(id),
  description         text NOT NULL,
  quantity_ordered    numeric(12,3) NOT NULL CHECK (quantity_ordered > 0),
  quantity_dispatched numeric(12,3) NOT NULL CHECK (quantity_dispatched > 0),
  sort_order          integer NOT NULL DEFAULT 0,
  CONSTRAINT dispatched_le_ordered CHECK (quantity_dispatched <= quantity_ordered)
);

-- ───────────────────────────────────────────────────────
-- ADD FULFILLMENT COLUMNS TO SALES INVOICES
-- Link invoices back to orders and delivery notes
-- ───────────────────────────────────────────────────────
ALTER TABLE sales_invoices
  ADD COLUMN order_id uuid REFERENCES sales_orders(id),
  ADD COLUMN dn_id    uuid REFERENCES delivery_notes(id);

-- ───────────────────────────────────────────────────────
-- SEQUENCES
-- ───────────────────────────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS sales_order_seq START 1;
CREATE SEQUENCE IF NOT EXISTS delivery_note_seq START 1;

-- ───────────────────────────────────────────────────────
-- TRIGGERS
-- ───────────────────────────────────────────────────────
CREATE TRIGGER sales_orders_updated_at
  BEFORE UPDATE ON sales_orders FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER delivery_notes_updated_at
  BEFORE UPDATE ON delivery_notes FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER sales_orders_audit
  AFTER INSERT OR UPDATE OR DELETE ON sales_orders
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();

CREATE TRIGGER delivery_notes_audit
  AFTER INSERT OR UPDATE OR DELETE ON delivery_notes
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- ───────────────────────────────────────────────────────
-- RLS
-- ───────────────────────────────────────────────────────
ALTER TABLE sales_orders          ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_order_items     ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_notes        ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_note_items   ENABLE ROW LEVEL SECURITY;
