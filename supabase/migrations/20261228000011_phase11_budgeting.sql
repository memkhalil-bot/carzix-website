-- Phase 11: Budgeting & Cost Control

-- 1. Cost Centers
CREATE TABLE IF NOT EXISTS public.cost_centers (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code       text NOT NULL UNIQUE,
  name       text NOT NULL,
  name_ar    text,
  parent_id  uuid REFERENCES public.cost_centers(id),
  is_active  boolean NOT NULL DEFAULT true,
  notes      text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_cost_centers_updated_at
  BEFORE UPDATE ON public.cost_centers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.cost_centers (code, name, name_ar) VALUES
  ('ADM', 'Administration',  'الإدارة'),
  ('SAL', 'Sales',           'المبيعات'),
  ('WHS', 'Warehouse',       'المستودع'),
  ('TEC', 'Technical',       'الفني'),
  ('FIN', 'Finance',         'المالية')
ON CONFLICT DO NOTHING;

-- 2. Add cost_center_id to journal_entry_lines (optional tag)
ALTER TABLE public.journal_entry_lines
  ADD COLUMN IF NOT EXISTS cost_center_id uuid REFERENCES public.cost_centers(id);

-- 3. Budget periods (fiscal year containers)
CREATE TABLE IF NOT EXISTS public.budget_periods (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  name_ar     text,
  fiscal_year integer NOT NULL,
  start_date  date NOT NULL,
  end_date    date NOT NULL,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.budget_periods (name, name_ar, fiscal_year, start_date, end_date, is_active) VALUES
  ('FY 2026', 'السنة المالية 2026', 2026, '2026-01-01', '2026-12-31', true),
  ('FY 2027', 'السنة المالية 2027', 2027, '2027-01-01', '2027-12-31', false)
ON CONFLICT DO NOTHING;

-- 4. Budget sequence
CREATE SEQUENCE IF NOT EXISTS public.budget_number_seq START 1;
CREATE OR REPLACE FUNCTION public.next_budget_number() RETURNS text
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT 'BDG-' || LPAD(nextval('budget_number_seq')::text, 4, '0');
$$;

-- 5. Budgets
CREATE TABLE IF NOT EXISTS public.budgets (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  budget_number   text NOT NULL UNIQUE,
  name            text NOT NULL,
  name_ar         text,
  period_id       uuid NOT NULL REFERENCES public.budget_periods(id),
  cost_center_id  uuid REFERENCES public.cost_centers(id),
  status          text NOT NULL DEFAULT 'draft'
                  CHECK (status IN ('draft','approved','closed')),
  total_amount    numeric(14,2) NOT NULL DEFAULT 0,
  notes           text,
  approved_by     uuid REFERENCES public.employees(id),
  approved_at     timestamptz,
  created_by      uuid REFERENCES public.employees(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_budgets_updated_at
  BEFORE UPDATE ON public.budgets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Budget lines (one per GL account per budget, with 12 monthly amounts)
CREATE TABLE IF NOT EXISTS public.budget_lines (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  budget_id    uuid NOT NULL REFERENCES public.budgets(id) ON DELETE CASCADE,
  account_id   uuid NOT NULL REFERENCES public.chart_of_accounts(id),
  account_code text NOT NULL,
  account_name text NOT NULL,
  jan  numeric(14,2) NOT NULL DEFAULT 0,
  feb  numeric(14,2) NOT NULL DEFAULT 0,
  mar  numeric(14,2) NOT NULL DEFAULT 0,
  apr  numeric(14,2) NOT NULL DEFAULT 0,
  may  numeric(14,2) NOT NULL DEFAULT 0,
  jun  numeric(14,2) NOT NULL DEFAULT 0,
  jul  numeric(14,2) NOT NULL DEFAULT 0,
  aug  numeric(14,2) NOT NULL DEFAULT 0,
  sep  numeric(14,2) NOT NULL DEFAULT 0,
  oct  numeric(14,2) NOT NULL DEFAULT 0,
  nov  numeric(14,2) NOT NULL DEFAULT 0,
  "dec"  numeric(14,2) NOT NULL DEFAULT 0,
  annual_amount numeric(14,2) GENERATED ALWAYS AS
    (jan+feb+mar+apr+may+jun+jul+aug+sep+oct+nov+"dec") STORED,
  notes        text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (budget_id, account_id)
);

-- 7. RLS
ALTER TABLE public.cost_centers    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_periods  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budgets         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_lines    ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cost_centers_select" ON public.cost_centers
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "cost_centers_modify" ON public.cost_centers
  FOR ALL TO authenticated USING (erp_has_permission('finance','create'));

CREATE POLICY "budget_periods_select" ON public.budget_periods
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "budget_periods_modify" ON public.budget_periods
  FOR ALL TO authenticated USING (erp_has_permission('finance','create'));

CREATE POLICY "budgets_select" ON public.budgets
  FOR SELECT TO authenticated USING (erp_has_permission('finance','view'));
CREATE POLICY "budgets_insert" ON public.budgets
  FOR INSERT TO authenticated WITH CHECK (erp_has_permission('finance','create'));
CREATE POLICY "budgets_update" ON public.budgets
  FOR UPDATE TO authenticated USING (erp_has_permission('finance','edit'));

CREATE POLICY "budget_lines_select" ON public.budget_lines
  FOR SELECT TO authenticated USING (erp_has_permission('finance','view'));
CREATE POLICY "budget_lines_insert" ON public.budget_lines
  FOR INSERT TO authenticated WITH CHECK (erp_has_permission('finance','create'));
CREATE POLICY "budget_lines_update" ON public.budget_lines
  FOR UPDATE TO authenticated USING (erp_has_permission('finance','edit'));
CREATE POLICY "budget_lines_delete" ON public.budget_lines
  FOR DELETE TO authenticated USING (erp_has_permission('finance','edit'));

-- 8. Budget vs Actual view
CREATE OR REPLACE VIEW public.vw_budget_vs_actual AS
SELECT
  bl.id            AS line_id,
  bl.budget_id,
  b.budget_number,
  b.name           AS budget_name,
  b.status         AS budget_status,
  bp.fiscal_year,
  bp.start_date,
  bp.end_date,
  b.cost_center_id,
  cc.name          AS cost_center_name,
  bl.account_id,
  bl.account_code,
  bl.account_name,
  bl.annual_amount AS budgeted,
  COALESCE((
    SELECT SUM(jel.debit_amount - jel.credit_amount)
    FROM   journal_entry_lines jel
    JOIN   journal_entries je ON je.id = jel.entry_id
    WHERE  jel.account_id = bl.account_id
      AND  je.entry_date  BETWEEN bp.start_date AND bp.end_date
      AND  je.status      = 'posted'
      AND  (b.cost_center_id IS NULL OR jel.cost_center_id = b.cost_center_id)
  ), 0)            AS actual,
  bl.annual_amount - COALESCE((
    SELECT SUM(jel.debit_amount - jel.credit_amount)
    FROM   journal_entry_lines jel
    JOIN   journal_entries je ON je.id = jel.entry_id
    WHERE  jel.account_id = bl.account_id
      AND  je.entry_date  BETWEEN bp.start_date AND bp.end_date
      AND  je.status      = 'posted'
      AND  (b.cost_center_id IS NULL OR jel.cost_center_id = b.cost_center_id)
  ), 0)            AS remaining
FROM  budget_lines   bl
JOIN  budgets         b  ON bl.budget_id  = b.id
JOIN  budget_periods  bp ON b.period_id   = bp.id
LEFT JOIN cost_centers cc ON b.cost_center_id = cc.id;

-- 9. Function: approve_budget
CREATE OR REPLACE FUNCTION public.approve_budget(p_budget_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_caller uuid;
BEGIN
  SELECT id INTO v_caller FROM employees WHERE auth_user_id = auth.uid() LIMIT 1;
  IF NOT erp_has_permission('finance','approve') THEN
    RAISE EXCEPTION 'permission denied';
  END IF;
  UPDATE budgets
  SET status = 'approved', approved_by = v_caller, approved_at = now()
  WHERE id = p_budget_id AND status = 'draft';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Budget not found or not in draft status';
  END IF;
END;
$$;

-- 10. Function: sync_budget_total (called after line inserts/updates)
CREATE OR REPLACE FUNCTION public.sync_budget_total(p_budget_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE budgets
  SET total_amount = COALESCE((SELECT SUM(annual_amount) FROM budget_lines WHERE budget_id = p_budget_id), 0)
  WHERE id = p_budget_id;
$$;
