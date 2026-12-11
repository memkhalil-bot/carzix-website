-- Website-facing tables: product requests, contacts, analytics events

CREATE TABLE website_clients (
  id              uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  name            text NOT NULL,
  email           text,
  phone           text,
  company         text,
  city            text,
  country         text DEFAULT 'Qatar',
  source          text,  -- 'product_request','contact_form','quote'
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE product_requests (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  request_number   text UNIQUE NOT NULL,
  client_id        uuid REFERENCES website_clients(id),
  client_name      text NOT NULL,
  client_email     text,
  client_phone     text,
  client_company   text,
  products_summary text,
  message          text,
  status           request_status NOT NULL DEFAULT 'new',
  assigned_to      uuid REFERENCES employees(id),
  converted_to_quotation_id uuid REFERENCES quotations(id),
  source_lang      text DEFAULT 'en',
  is_test          boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE contact_messages (
  id          uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  name        text NOT NULL,
  email       text,
  phone       text,
  subject     text,
  message     text NOT NULL,
  is_read     boolean NOT NULL DEFAULT false,
  read_by     uuid REFERENCES employees(id),
  read_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Lightweight event tracking (replaces full analytics for now)
CREATE TABLE analytics_events (
  id          bigserial PRIMARY KEY,
  event_type  text NOT NULL,  -- 'page_view','product_view','request_submit'
  page        text,
  product_id  uuid,
  metadata    jsonb,
  visitor_id  text,  -- anonymous fingerprint
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON analytics_events (event_type, created_at DESC);
CREATE INDEX ON analytics_events (product_id, created_at DESC);

-- Triggers
CREATE TRIGGER product_requests_updated_at
  BEFORE UPDATE ON product_requests FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- RLS
ALTER TABLE website_clients    ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_requests   ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_messages   ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_events   ENABLE ROW LEVEL SECURITY;
