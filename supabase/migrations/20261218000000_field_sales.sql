-- Field Sales Module: territories, rep_territories, customer_visits,
-- visit_photos, competitor_records, daily_closings, rep_work_sessions,
-- commission_records, rep_stock_custody, rep_sales_targets
-- Migration: 20261218000000_field_sales

-- ─── Territories ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS territories (
  id          uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  name        text NOT NULL,
  name_ar     text,
  code        text NOT NULL UNIQUE,
  description text,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS territories_is_active_idx ON territories (is_active);

ALTER TABLE territories ENABLE ROW LEVEL SECURITY;
CREATE POLICY territories_auth ON territories FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ─── Rep→Territory assignments ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rep_territories (
  id           uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id  uuid NOT NULL REFERENCES employees (id) ON DELETE CASCADE,
  territory_id uuid NOT NULL REFERENCES territories (id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee_id, territory_id)
);

ALTER TABLE rep_territories ENABLE ROW LEVEL SECURITY;
CREATE POLICY rep_territories_auth ON rep_territories FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ─── Customer Visits ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS customer_visits (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  visit_number     text NOT NULL UNIQUE,
  employee_id      uuid REFERENCES employees (id) ON DELETE SET NULL,
  customer_id      uuid REFERENCES customers (id) ON DELETE SET NULL,
  customer_name    text NOT NULL DEFAULT '',
  visit_date       date NOT NULL DEFAULT CURRENT_DATE,
  visit_time       timestamptz NOT NULL DEFAULT now(),
  purpose          text NOT NULL DEFAULT 'sales',
  outcome          text,
  notes            text,
  lat              numeric(9,6),
  lng              numeric(9,6),
  address_snapshot text,
  next_visit_date  date,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS customer_visits_employee_idx    ON customer_visits (employee_id);
CREATE INDEX IF NOT EXISTS customer_visits_customer_idx    ON customer_visits (customer_id);
CREATE INDEX IF NOT EXISTS customer_visits_visit_date_idx  ON customer_visits (visit_date DESC);
CREATE INDEX IF NOT EXISTS customer_visits_visit_time_idx  ON customer_visits (visit_time DESC);

ALTER TABLE customer_visits ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_visits_auth ON customer_visits FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ─── Visit Photos ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS visit_photos (
  id           uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  visit_id     uuid NOT NULL REFERENCES customer_visits (id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  caption      text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS visit_photos_visit_idx ON visit_photos (visit_id);

ALTER TABLE visit_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY visit_photos_auth ON visit_photos FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ─── Competitor Records ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS competitor_records (
  id              uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  visit_id        uuid REFERENCES customer_visits (id) ON DELETE SET NULL,
  employee_id     uuid REFERENCES employees (id) ON DELETE SET NULL,
  competitor_name text NOT NULL,
  notes           text,
  observed_date   date NOT NULL DEFAULT CURRENT_DATE,
  created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE competitor_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY competitor_records_auth ON competitor_records FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ─── Daily Closings ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS daily_closings (
  id                uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id       uuid REFERENCES employees (id) ON DELETE SET NULL,
  closing_date      date NOT NULL DEFAULT CURRENT_DATE,
  status            text NOT NULL DEFAULT 'draft',
  total_sales       numeric(12,2) NOT NULL DEFAULT 0,
  total_collections numeric(12,2) NOT NULL DEFAULT 0,
  notes             text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS daily_closings_employee_date_idx ON daily_closings (employee_id, closing_date DESC);
CREATE INDEX IF NOT EXISTS daily_closings_date_idx          ON daily_closings (closing_date DESC);

ALTER TABLE daily_closings ENABLE ROW LEVEL SECURITY;
CREATE POLICY daily_closings_auth ON daily_closings FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ─── Rep Work Sessions ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rep_work_sessions (
  id             uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_number text NOT NULL UNIQUE,
  employee_id    uuid REFERENCES employees (id) ON DELETE SET NULL,
  start_time     timestamptz NOT NULL DEFAULT now(),
  start_lat      numeric(9,6),
  start_lng      numeric(9,6),
  end_time       timestamptz,
  status         text NOT NULL DEFAULT 'active',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rep_work_sessions_employee_idx ON rep_work_sessions (employee_id);
CREATE INDEX IF NOT EXISTS rep_work_sessions_status_idx   ON rep_work_sessions (status);

ALTER TABLE rep_work_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY rep_work_sessions_auth ON rep_work_sessions FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ─── Commission Records ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS commission_records (
  id                uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id       uuid REFERENCES employees (id) ON DELETE SET NULL,
  period_month      date NOT NULL,
  commission_amount numeric(12,2) NOT NULL DEFAULT 0,
  source            text,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS commission_records_employee_period_idx ON commission_records (employee_id, period_month DESC);

ALTER TABLE commission_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY commission_records_auth ON commission_records FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ─── Rep Stock Custody ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rep_stock_custody (
  id           uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id  uuid REFERENCES employees (id) ON DELETE CASCADE,
  variant_id   uuid REFERENCES product_variants (id) ON DELETE CASCADE,
  quantity_held numeric(10,3) NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee_id, variant_id)
);

CREATE INDEX IF NOT EXISTS rep_stock_custody_employee_idx ON rep_stock_custody (employee_id);

ALTER TABLE rep_stock_custody ENABLE ROW LEVEL SECURITY;
CREATE POLICY rep_stock_custody_auth ON rep_stock_custody FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ─── Rep Sales Targets ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rep_sales_targets (
  id            uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id   uuid REFERENCES employees (id) ON DELETE CASCADE,
  target_amount numeric(12,2) NOT NULL DEFAULT 0,
  period_start  date NOT NULL,
  period_end    date NOT NULL,
  currency      text NOT NULL DEFAULT 'QAR',
  notes         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rep_sales_targets_employee_period_idx ON rep_sales_targets (employee_id, period_start DESC);

ALTER TABLE rep_sales_targets ENABLE ROW LEVEL SECURITY;
CREATE POLICY rep_sales_targets_auth ON rep_sales_targets FOR ALL TO authenticated USING (true) WITH CHECK (true);
