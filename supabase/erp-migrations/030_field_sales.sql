-- =============================================================
-- Migration 030: Field Sales Management
-- Creates all tables for the Sales Representatives module.
-- Reuses: employees, customers, sales_invoices, sales_payments,
--         inventory (via adjust_inventory RPC), warehouses,
--         journal_entries, chart_of_accounts
-- =============================================================

-- ─────────────────────────────────────────────
-- Territories
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.territories (
  id          uuid NOT NULL DEFAULT uuid_generate_v4() PRIMARY KEY,
  name        text NOT NULL,
  name_ar     text,
  code        text NOT NULL UNIQUE,
  parent_id   uuid REFERENCES public.territories(id) ON DELETE SET NULL,
  description text,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.territories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "territories_select" ON public.territories FOR SELECT
  USING (erp_has_permission('field_sales', 'view'));
CREATE POLICY "territories_staff" ON public.territories
  USING (erp_has_permission('field_sales', 'edit'));

-- ─────────────────────────────────────────────
-- Rep → Territory assignments
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.rep_territories (
  employee_id  uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  territory_id uuid NOT NULL REFERENCES public.territories(id) ON DELETE CASCADE,
  assigned_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (employee_id, territory_id)
);

ALTER TABLE public.rep_territories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rep_territories_select" ON public.rep_territories FOR SELECT
  USING (erp_has_permission('field_sales', 'view'));
CREATE POLICY "rep_territories_staff" ON public.rep_territories
  USING (erp_has_permission('field_sales', 'edit'));

-- ─────────────────────────────────────────────
-- Rep work sessions (clock-in / clock-out)
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.rep_work_sessions (
  id              uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_number  text NOT NULL UNIQUE,
  employee_id     uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  start_time      timestamptz NOT NULL DEFAULT now(),
  end_time        timestamptz,
  start_lat       numeric(9,6),
  start_lng       numeric(9,6),
  end_lat         numeric(9,6),
  end_lng         numeric(9,6),
  status          text NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active','closed','abandoned')),
  notes           text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.rep_work_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rep_sessions_select" ON public.rep_work_sessions FOR SELECT
  USING (erp_has_permission('field_sales', 'view')
    OR employee_id = erp_my_employee());
CREATE POLICY "rep_sessions_staff" ON public.rep_work_sessions
  USING (erp_has_permission('field_sales', 'edit')
    OR employee_id = erp_my_employee());

-- ─────────────────────────────────────────────
-- Customer visits
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.customer_visits (
  id              uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  visit_number    text NOT NULL UNIQUE,
  session_id      uuid REFERENCES public.rep_work_sessions(id) ON DELETE SET NULL,
  employee_id     uuid NOT NULL REFERENCES public.employees(id),
  customer_id     uuid NOT NULL REFERENCES public.customers(id),
  customer_name   text NOT NULL,
  visit_date      date NOT NULL DEFAULT CURRENT_DATE,
  visit_time      timestamptz NOT NULL DEFAULT now(),
  checkout_time   timestamptz,
  lat             numeric(9,6),
  lng             numeric(9,6),
  address_snapshot text,
  purpose         text NOT NULL DEFAULT 'sales'
                    CHECK (purpose IN ('sales','collection','delivery','prospecting','service','other')),
  outcome         text
                    CHECK (outcome IS NULL OR outcome IN ('order_placed','payment_collected','follow_up','not_interested','not_available','other')),
  notes           text,
  next_visit_date date,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.customer_visits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "visits_select" ON public.customer_visits FOR SELECT
  USING (erp_has_permission('field_sales', 'view')
    OR employee_id = erp_my_employee());
CREATE POLICY "visits_staff" ON public.customer_visits
  USING (erp_has_permission('field_sales', 'edit')
    OR employee_id = erp_my_employee());

-- ─────────────────────────────────────────────
-- Visit photos (references Supabase Storage paths)
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.visit_photos (
  id           uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  visit_id     uuid NOT NULL REFERENCES public.customer_visits(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  caption      text,
  taken_at     timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.visit_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "visit_photos_select" ON public.visit_photos FOR SELECT
  USING (erp_has_permission('field_sales', 'view')
    OR EXISTS (SELECT 1 FROM customer_visits v WHERE v.id=visit_id AND v.employee_id=erp_my_employee()));
CREATE POLICY "visit_photos_staff" ON public.visit_photos
  USING (erp_has_permission('field_sales', 'edit')
    OR EXISTS (SELECT 1 FROM customer_visits v WHERE v.id=visit_id AND v.employee_id=erp_my_employee()));

-- ─────────────────────────────────────────────
-- Rep stock custody (stock held by a sales rep)
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.rep_stock_custody (
  id               uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  employee_id      uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  variant_id       uuid NOT NULL REFERENCES public.product_variants(id),
  quantity_held    numeric(12,3) NOT NULL DEFAULT 0,
  quantity_reserved numeric(12,3) NOT NULL DEFAULT 0,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee_id, variant_id),
  CONSTRAINT rep_custody_held_non_neg CHECK (quantity_held >= 0),
  CONSTRAINT rep_custody_reserved_non_neg CHECK (quantity_reserved >= 0)
);

ALTER TABLE public.rep_stock_custody ENABLE ROW LEVEL SECURITY;
CREATE POLICY "custody_select" ON public.rep_stock_custody FOR SELECT
  USING (erp_has_permission('field_sales', 'view')
    OR employee_id = erp_my_employee());
CREATE POLICY "custody_staff" ON public.rep_stock_custody
  USING (erp_has_permission('field_sales', 'edit')
    OR employee_id = erp_my_employee());

-- ─────────────────────────────────────────────
-- Rep ↔ Warehouse stock transfers
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.rep_stock_transfers (
  id              uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  transfer_number text NOT NULL UNIQUE,
  employee_id     uuid NOT NULL REFERENCES public.employees(id),
  warehouse_id    uuid NOT NULL REFERENCES public.warehouses(id),
  direction       text NOT NULL CHECK (direction IN ('to_rep','from_rep')),
  status          text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','confirmed','cancelled')),
  notes           text,
  confirmed_by    uuid REFERENCES public.employees(id),
  confirmed_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.rep_stock_transfer_items (
  id           uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  transfer_id  uuid NOT NULL REFERENCES public.rep_stock_transfers(id) ON DELETE CASCADE,
  variant_id   uuid NOT NULL REFERENCES public.product_variants(id),
  quantity     numeric(12,3) NOT NULL,
  unit_cost_usd numeric(12,4),
  CONSTRAINT transfer_item_qty_pos CHECK (quantity > 0)
);

ALTER TABLE public.rep_stock_transfers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rep_transfers_select" ON public.rep_stock_transfers FOR SELECT
  USING (erp_has_permission('field_sales', 'view')
    OR employee_id = erp_my_employee());
CREATE POLICY "rep_transfers_staff" ON public.rep_stock_transfers
  USING (erp_has_permission('field_sales', 'edit')
    OR employee_id = erp_my_employee());

ALTER TABLE public.rep_stock_transfer_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rep_transfer_items_select" ON public.rep_stock_transfer_items FOR SELECT
  USING (erp_has_permission('field_sales', 'view')
    OR EXISTS (SELECT 1 FROM rep_stock_transfers t WHERE t.id=transfer_id AND t.employee_id=erp_my_employee()));
CREATE POLICY "rep_transfer_items_staff" ON public.rep_stock_transfer_items
  USING (erp_has_permission('field_sales', 'edit')
    OR EXISTS (SELECT 1 FROM rep_stock_transfers t WHERE t.id=transfer_id AND t.employee_id=erp_my_employee()));

-- ─────────────────────────────────────────────
-- Commission policies (configurable, not hardcoded)
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.commission_policies (
  id          uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name        text NOT NULL,
  name_ar     text,
  calc_type   text NOT NULL DEFAULT 'percentage'
                CHECK (calc_type IN ('percentage','fixed_per_unit','tiered')),
  base_rate   numeric(5,4) NOT NULL DEFAULT 0
                CHECK (base_rate >= 0 AND base_rate <= 1),
  applies_to  text NOT NULL DEFAULT 'net_sales'
                CHECK (applies_to IN ('net_sales','gross_profit','units_sold')),
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.commission_tiers (
  id          uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  policy_id   uuid NOT NULL REFERENCES public.commission_policies(id) ON DELETE CASCADE,
  min_amount  numeric(14,3) NOT NULL DEFAULT 0,
  max_amount  numeric(14,3),
  rate        numeric(5,4) NOT NULL CHECK (rate >= 0 AND rate <= 1),
  sort_order  int NOT NULL DEFAULT 0,
  CONSTRAINT tier_range_valid CHECK (max_amount IS NULL OR max_amount > min_amount)
);

ALTER TABLE public.commission_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "commission_policies_select" ON public.commission_policies FOR SELECT
  USING (erp_has_permission('field_sales', 'view'));
CREATE POLICY "commission_policies_staff" ON public.commission_policies
  USING (erp_has_permission('field_sales', 'edit'));

ALTER TABLE public.commission_tiers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "commission_tiers_select" ON public.commission_tiers FOR SELECT
  USING (erp_has_permission('field_sales', 'view'));
CREATE POLICY "commission_tiers_staff" ON public.commission_tiers
  USING (erp_has_permission('field_sales', 'edit'));

-- ─────────────────────────────────────────────
-- Sales targets (per rep, per period)
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.rep_sales_targets (
  id                   uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  employee_id          uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  period_start         date NOT NULL,
  period_end           date NOT NULL,
  target_amount        numeric(14,3) NOT NULL CHECK (target_amount > 0),
  currency             text NOT NULL DEFAULT 'QAR',
  commission_policy_id uuid REFERENCES public.commission_policies(id) ON DELETE SET NULL,
  notes                text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT target_period_valid CHECK (period_end > period_start)
);

ALTER TABLE public.rep_sales_targets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "targets_select" ON public.rep_sales_targets FOR SELECT
  USING (erp_has_permission('field_sales', 'view')
    OR employee_id = erp_my_employee());
CREATE POLICY "targets_staff" ON public.rep_sales_targets
  USING (erp_has_permission('field_sales', 'edit'));

-- ─────────────────────────────────────────────
-- Samples and product demonstrations
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.sample_records (
  id          uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  visit_id    uuid REFERENCES public.customer_visits(id) ON DELETE SET NULL,
  variant_id  uuid NOT NULL REFERENCES public.product_variants(id),
  quantity    numeric(12,3) NOT NULL CHECK (quantity > 0),
  purpose     text NOT NULL DEFAULT 'demo'
                CHECK (purpose IN ('demo','gift','trial','other')),
  notes       text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.sample_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "samples_select" ON public.sample_records FOR SELECT
  USING (erp_has_permission('field_sales', 'view')
    OR employee_id = erp_my_employee());
CREATE POLICY "samples_staff" ON public.sample_records
  USING (erp_has_permission('field_sales', 'edit')
    OR employee_id = erp_my_employee());

-- ─────────────────────────────────────────────
-- Competitor intelligence
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.competitor_records (
  id              uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  employee_id     uuid NOT NULL REFERENCES public.employees(id),
  visit_id        uuid REFERENCES public.customer_visits(id) ON DELETE SET NULL,
  competitor_name text NOT NULL,
  product_name    text,
  price_observed  numeric(12,3),
  currency        text NOT NULL DEFAULT 'QAR',
  notes           text,
  observed_date   date NOT NULL DEFAULT CURRENT_DATE,
  created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.competitor_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "competitor_select" ON public.competitor_records FOR SELECT
  USING (erp_has_permission('field_sales', 'view')
    OR employee_id = erp_my_employee());
CREATE POLICY "competitor_staff" ON public.competitor_records
  USING (erp_has_permission('field_sales', 'edit')
    OR employee_id = erp_my_employee());

-- ─────────────────────────────────────────────
-- Field expenses
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.field_expenses (
  id           uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id   uuid REFERENCES public.rep_work_sessions(id) ON DELETE SET NULL,
  employee_id  uuid NOT NULL REFERENCES public.employees(id),
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  category     text NOT NULL
                 CHECK (category IN ('fuel','parking','meals','accommodation','other')),
  amount       numeric(10,3) NOT NULL CHECK (amount > 0),
  currency     text NOT NULL DEFAULT 'QAR',
  description  text,
  receipt_path text,
  status       text NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','approved','rejected')),
  approved_by  uuid REFERENCES public.employees(id),
  approved_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.field_expenses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "expenses_select" ON public.field_expenses FOR SELECT
  USING (erp_has_permission('field_sales', 'view')
    OR employee_id = erp_my_employee());
CREATE POLICY "expenses_staff" ON public.field_expenses
  USING (erp_has_permission('field_sales', 'edit')
    OR employee_id = erp_my_employee());

-- ─────────────────────────────────────────────
-- Daily closings (stock + cash reconciliation)
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.daily_closings (
  id                    uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  closing_number        text NOT NULL UNIQUE,
  employee_id           uuid NOT NULL REFERENCES public.employees(id),
  closing_date          date NOT NULL DEFAULT CURRENT_DATE,
  session_id            uuid REFERENCES public.rep_work_sessions(id) ON DELETE SET NULL,
  total_invoices        int NOT NULL DEFAULT 0,
  total_sales           numeric(14,3) NOT NULL DEFAULT 0,
  total_cash_collected  numeric(14,3) NOT NULL DEFAULT 0,
  total_card_collected  numeric(14,3) NOT NULL DEFAULT 0,
  total_expenses        numeric(14,3) NOT NULL DEFAULT 0,
  opening_stock_value   numeric(14,3),
  closing_stock_value   numeric(14,3),
  discrepancy           numeric(14,3) GENERATED ALWAYS AS
                          (closing_stock_value - opening_stock_value) STORED,
  status                text NOT NULL DEFAULT 'draft'
                          CHECK (status IN ('draft','submitted','approved','rejected')),
  notes                 text,
  approved_by           uuid REFERENCES public.employees(id),
  approved_at           timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT closing_non_neg_sales CHECK (total_sales >= 0),
  CONSTRAINT closing_non_neg_cash  CHECK (total_cash_collected >= 0),
  CONSTRAINT closing_non_neg_card  CHECK (total_card_collected >= 0)
);

ALTER TABLE public.daily_closings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "closings_select" ON public.daily_closings FOR SELECT
  USING (erp_has_permission('field_sales', 'view')
    OR employee_id = erp_my_employee());
CREATE POLICY "closings_staff" ON public.daily_closings
  USING (erp_has_permission('field_sales', 'edit')
    OR employee_id = erp_my_employee());

-- ─────────────────────────────────────────────
-- Closing stock items (snapshot of rep custody at close)
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.daily_closing_items (
  id           uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  closing_id   uuid NOT NULL REFERENCES public.daily_closings(id) ON DELETE CASCADE,
  variant_id   uuid NOT NULL REFERENCES public.product_variants(id),
  opening_qty  numeric(12,3) NOT NULL DEFAULT 0,
  sold_qty     numeric(12,3) NOT NULL DEFAULT 0,
  returned_qty numeric(12,3) NOT NULL DEFAULT 0,
  sample_qty   numeric(12,3) NOT NULL DEFAULT 0,
  closing_qty  numeric(12,3) NOT NULL DEFAULT 0,
  unit_cost_usd numeric(12,4)
);

ALTER TABLE public.daily_closing_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "closing_items_select" ON public.daily_closing_items FOR SELECT
  USING (erp_has_permission('field_sales', 'view')
    OR EXISTS (SELECT 1 FROM daily_closings c WHERE c.id=closing_id AND c.employee_id=erp_my_employee()));
CREATE POLICY "closing_items_staff" ON public.daily_closing_items
  USING (erp_has_permission('field_sales', 'edit')
    OR EXISTS (SELECT 1 FROM daily_closings c WHERE c.id=closing_id AND c.employee_id=erp_my_employee()));

-- ─────────────────────────────────────────────
-- Add field_sales columns to existing tables (non-destructive)
-- ─────────────────────────────────────────────

-- Link customers to their assigned rep and territory
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS assigned_rep_id  uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS territory_id     uuid REFERENCES public.territories(id) ON DELETE SET NULL;

-- Link invoices created by a field rep to their work session and visit
ALTER TABLE public.sales_invoices
  ADD COLUMN IF NOT EXISTS rep_session_id  uuid REFERENCES public.rep_work_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS visit_id        uuid REFERENCES public.customer_visits(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approval_limit  numeric(14,3);

-- ─────────────────────────────────────────────
-- Indexes for common query patterns
-- ─────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_customer_visits_employee   ON public.customer_visits(employee_id, visit_date DESC);
CREATE INDEX IF NOT EXISTS idx_customer_visits_customer   ON public.customer_visits(customer_id);
CREATE INDEX IF NOT EXISTS idx_rep_sessions_employee      ON public.rep_work_sessions(employee_id, start_time DESC);
CREATE INDEX IF NOT EXISTS idx_rep_custody_employee       ON public.rep_stock_custody(employee_id);
CREATE INDEX IF NOT EXISTS idx_rep_transfers_employee     ON public.rep_stock_transfers(employee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_daily_closings_employee    ON public.daily_closings(employee_id, closing_date DESC);
CREATE INDEX IF NOT EXISTS idx_field_expenses_employee    ON public.field_expenses(employee_id, expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_rep_targets_employee       ON public.rep_sales_targets(employee_id, period_start);

-- ─────────────────────────────────────────────
-- Helper: generate closing number
-- ─────────────────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS closing_number_seq START 1;

CREATE OR REPLACE FUNCTION public.next_closing_number()
RETURNS text LANGUAGE sql VOLATILE SECURITY DEFINER AS $$
  SELECT 'CLO-' || to_char(CURRENT_DATE, 'YYYY') || '-' || lpad(nextval('closing_number_seq')::text, 5, '0')
$$;

-- ─────────────────────────────────────────────
-- Seed: default "Percentage" commission policy
-- ─────────────────────────────────────────────
INSERT INTO public.commission_policies (name, name_ar, calc_type, base_rate, applies_to)
VALUES ('Standard 3%', '3٪ قياسي', 'percentage', 0.03, 'net_sales')
ON CONFLICT DO NOTHING;
