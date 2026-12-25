-- Customers and suppliers

CREATE TABLE customers (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_number  text UNIQUE NOT NULL,
  name             text NOT NULL,
  name_ar          text,
  type             text NOT NULL DEFAULT 'business' CHECK (type IN ('business','individual')),
  cr_number        text,
  vat_number       text,
  phone            text,
  email            text,
  address_line1    text,
  address_line2    text,
  city             text,
  country          text DEFAULT 'Qatar',
  credit_limit     numeric(14,2) NOT NULL DEFAULT 0,
  payment_terms    integer NOT NULL DEFAULT 30,  -- days
  price_tier_id    uuid REFERENCES price_tiers(id),
  is_active        boolean NOT NULL DEFAULT true,
  notes            text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE customer_contacts (
  id           uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_id  uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  full_name    text NOT NULL,
  job_title    text,
  phone        text,
  email        text,
  is_primary   boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE suppliers (
  id              uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  supplier_number text UNIQUE NOT NULL,
  name            text NOT NULL,
  name_ar         text,
  country         text,
  contact_name    text,
  phone           text,
  email           text,
  payment_terms   integer NOT NULL DEFAULT 30,
  currency        currency_code NOT NULL DEFAULT 'USD',
  is_active       boolean NOT NULL DEFAULT true,
  notes           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- Triggers
CREATE TRIGGER customers_updated_at
  BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER suppliers_updated_at
  BEFORE UPDATE ON suppliers FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER customers_audit
  AFTER INSERT OR UPDATE OR DELETE ON customers
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- RLS
ALTER TABLE customers        ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers        ENABLE ROW LEVEL SECURITY;
