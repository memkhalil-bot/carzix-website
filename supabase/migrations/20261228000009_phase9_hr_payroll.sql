-- Phase 9: HR & Payroll Management
-- Adds salary structures, leave management, and payroll runs

-- 1. Add HR salary & compliance columns to employees
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS basic_salary        numeric(14,2),
  ADD COLUMN IF NOT EXISTS housing_allowance   numeric(14,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS transport_allowance numeric(14,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS phone_allowance     numeric(14,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS other_allowances    numeric(14,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS nationality         text,
  ADD COLUMN IF NOT EXISTS iqama_number        text,
  ADD COLUMN IF NOT EXISTS iqama_expiry        date,
  ADD COLUMN IF NOT EXISTS passport_number     text,
  ADD COLUMN IF NOT EXISTS passport_expiry     date,
  ADD COLUMN IF NOT EXISTS bank_name           text,
  ADD COLUMN IF NOT EXISTS bank_iban           text,
  ADD COLUMN IF NOT EXISTS contract_type       text DEFAULT 'full_time'
    CHECK (contract_type IN ('full_time','part_time','contract','temporary'));

-- 2. Leave types
CREATE TABLE IF NOT EXISTS public.leave_types (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  name_ar       text NOT NULL,
  days_per_year integer NOT NULL DEFAULT 30,
  is_paid       boolean NOT NULL DEFAULT true,
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.leave_types (name, name_ar, days_per_year, is_paid) VALUES
  ('Annual Leave',    'الإجازة السنوية',    30, true),
  ('Sick Leave',      'الإجازة المرضية',    15, true),
  ('Emergency Leave', 'الإجازة الطارئة',     3, true),
  ('Maternity Leave', 'إجازة الأمومة',      60, true),
  ('Paternity Leave', 'إجازة الأبوة',        3, true),
  ('Hajj Leave',      'إجازة الحج',          7, true),
  ('Unpaid Leave',    'إجازة بدون راتب',     0, false)
ON CONFLICT DO NOTHING;

-- 3. Leave requests
CREATE TABLE IF NOT EXISTS public.leave_requests (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id     uuid NOT NULL REFERENCES public.employees(id),
  leave_type_id   uuid NOT NULL REFERENCES public.leave_types(id),
  start_date      date NOT NULL,
  end_date        date NOT NULL,
  days_count      integer NOT NULL,
  status          public.approval_status NOT NULL DEFAULT 'pending',
  reason          text,
  approved_by     uuid REFERENCES public.employees(id),
  approved_at     timestamptz,
  notes           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_leave_requests_updated_at
  BEFORE UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Payroll status enum
DO $$ BEGIN
  CREATE TYPE public.payroll_status AS ENUM ('draft','approved','paid');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 5. Payroll runs
CREATE TABLE IF NOT EXISTS public.payroll_runs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period        text NOT NULL UNIQUE,   -- e.g. '2026-12'
  payment_date  date NOT NULL,
  status        public.payroll_status NOT NULL DEFAULT 'draft',
  total_gross   numeric(14,2) NOT NULL DEFAULT 0,
  total_net     numeric(14,2) NOT NULL DEFAULT 0,
  headcount     integer NOT NULL DEFAULT 0,
  notes         text,
  created_by    uuid REFERENCES public.employees(id),
  approved_by   uuid REFERENCES public.employees(id),
  approved_at   timestamptz,
  paid_at       timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_payroll_runs_updated_at
  BEFORE UPDATE ON public.payroll_runs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Payroll items (one per employee per run)
CREATE TABLE IF NOT EXISTS public.payroll_items (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id              uuid NOT NULL REFERENCES public.payroll_runs(id) ON DELETE CASCADE,
  employee_id         uuid NOT NULL REFERENCES public.employees(id),
  basic_salary        numeric(14,2) NOT NULL DEFAULT 0,
  housing_allowance   numeric(14,2) NOT NULL DEFAULT 0,
  transport_allowance numeric(14,2) NOT NULL DEFAULT 0,
  phone_allowance     numeric(14,2) NOT NULL DEFAULT 0,
  other_allowances    numeric(14,2) NOT NULL DEFAULT 0,
  gross_salary        numeric(14,2) NOT NULL DEFAULT 0,
  absent_deductions   numeric(14,2) NOT NULL DEFAULT 0,
  other_deductions    numeric(14,2) NOT NULL DEFAULT 0,
  net_salary          numeric(14,2) NOT NULL DEFAULT 0,
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, employee_id)
);

-- 7. RLS
ALTER TABLE public.leave_types    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_runs    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_items   ENABLE ROW LEVEL SECURITY;

-- leave_types: read-all, write admin
CREATE POLICY "leave_types_select" ON public.leave_types
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "leave_types_modify" ON public.leave_types
  FOR ALL TO authenticated USING (erp_has_permission('employees','create'));

-- leave_requests: employees see own + managers see all
CREATE POLICY "leave_requests_select" ON public.leave_requests
  FOR SELECT TO authenticated USING (
    erp_has_permission('employees','view')
    OR employee_id = (SELECT id FROM public.employees WHERE auth_user_id = auth.uid() LIMIT 1)
  );
CREATE POLICY "leave_requests_insert" ON public.leave_requests
  FOR INSERT TO authenticated WITH CHECK (erp_has_permission('employees','create'));
CREATE POLICY "leave_requests_update" ON public.leave_requests
  FOR UPDATE TO authenticated USING (erp_has_permission('employees','edit'));

-- payroll_runs & items: employees resource
CREATE POLICY "payroll_runs_select" ON public.payroll_runs
  FOR SELECT TO authenticated USING (erp_has_permission('employees','view'));
CREATE POLICY "payroll_runs_insert" ON public.payroll_runs
  FOR INSERT TO authenticated WITH CHECK (erp_has_permission('employees','create'));
CREATE POLICY "payroll_runs_update" ON public.payroll_runs
  FOR UPDATE TO authenticated USING (erp_has_permission('employees','edit'));

CREATE POLICY "payroll_items_select" ON public.payroll_items
  FOR SELECT TO authenticated USING (erp_has_permission('employees','view'));
CREATE POLICY "payroll_items_insert" ON public.payroll_items
  FOR INSERT TO authenticated WITH CHECK (erp_has_permission('employees','create'));
CREATE POLICY "payroll_items_update" ON public.payroll_items
  FOR UPDATE TO authenticated USING (erp_has_permission('employees','edit'));

-- 8. Function: create_payroll_run
CREATE OR REPLACE FUNCTION public.create_payroll_run(
  p_period       text,
  p_payment_date date,
  p_notes        text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_run_id  uuid;
  v_caller  uuid;
BEGIN
  SELECT id INTO v_caller FROM employees WHERE auth_user_id = auth.uid() LIMIT 1;
  IF NOT erp_has_permission('employees','create') THEN
    RAISE EXCEPTION 'permission denied';
  END IF;

  IF EXISTS (SELECT 1 FROM payroll_runs WHERE period = p_period) THEN
    RAISE EXCEPTION 'Payroll run for period % already exists', p_period;
  END IF;

  INSERT INTO payroll_runs (period, payment_date, notes, created_by)
  VALUES (p_period, p_payment_date, p_notes, v_caller)
  RETURNING id INTO v_run_id;

  -- Populate one item per active employee with a configured salary
  INSERT INTO payroll_items (
    run_id, employee_id,
    basic_salary, housing_allowance, transport_allowance, phone_allowance, other_allowances,
    gross_salary, net_salary
  )
  SELECT
    v_run_id, e.id,
    COALESCE(e.basic_salary, 0),
    COALESCE(e.housing_allowance, 0),
    COALESCE(e.transport_allowance, 0),
    COALESCE(e.phone_allowance, 0),
    COALESCE(e.other_allowances, 0),
    COALESCE(e.basic_salary,0) + COALESCE(e.housing_allowance,0) + COALESCE(e.transport_allowance,0) + COALESCE(e.phone_allowance,0) + COALESCE(e.other_allowances,0),
    COALESCE(e.basic_salary,0) + COALESCE(e.housing_allowance,0) + COALESCE(e.transport_allowance,0) + COALESCE(e.phone_allowance,0) + COALESCE(e.other_allowances,0)
  FROM employees e
  WHERE e.status = 'active'
    AND e.basic_salary IS NOT NULL
    AND e.basic_salary > 0;

  -- Update run totals
  UPDATE payroll_runs SET
    total_gross = (SELECT COALESCE(SUM(gross_salary), 0) FROM payroll_items WHERE run_id = v_run_id),
    total_net   = (SELECT COALESCE(SUM(net_salary),   0) FROM payroll_items WHERE run_id = v_run_id),
    headcount   = (SELECT COUNT(*)                       FROM payroll_items WHERE run_id = v_run_id)
  WHERE id = v_run_id;

  RETURN v_run_id;
END;
$$;

-- 9. Function: approve_payroll_run
CREATE OR REPLACE FUNCTION public.approve_payroll_run(
  p_run_id uuid
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_caller uuid;
BEGIN
  SELECT id INTO v_caller FROM employees WHERE auth_user_id = auth.uid() LIMIT 1;
  IF NOT erp_has_permission('employees','approve') THEN
    RAISE EXCEPTION 'permission denied';
  END IF;

  UPDATE payroll_runs
  SET status = 'approved', approved_by = v_caller, approved_at = now()
  WHERE id = p_run_id AND status = 'draft';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payroll run not found or not in draft status';
  END IF;
END;
$$;

-- 10. Function: calculate_gratuity (Qatar/GCC labor law)
-- < 1 year: 0
-- 1–5 years: 3 weeks basic pay per year
-- > 5 years: add 4 weeks basic pay per year beyond 5
CREATE OR REPLACE FUNCTION public.calculate_gratuity(
  p_employee_id uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_hire_date   date;
  v_basic       numeric;
  v_years       numeric;
  v_weekly_wage numeric;
  v_gratuity    numeric;
BEGIN
  SELECT hire_date, COALESCE(basic_salary, 0)
  INTO v_hire_date, v_basic
  FROM employees WHERE id = p_employee_id;

  IF v_hire_date IS NULL THEN
    RETURN jsonb_build_object('years_service', 0, 'gratuity_amount', 0);
  END IF;

  v_years       := EXTRACT(EPOCH FROM (CURRENT_DATE - v_hire_date)) / (365.25 * 24 * 3600);
  v_weekly_wage := v_basic * 12.0 / 52.0;

  IF v_years < 1 THEN
    v_gratuity := 0;
  ELSIF v_years <= 5 THEN
    v_gratuity := v_years * 3 * v_weekly_wage;
  ELSE
    v_gratuity := (5 * 3 + (v_years - 5) * 4) * v_weekly_wage;
  END IF;

  RETURN jsonb_build_object(
    'years_service',   ROUND(v_years::numeric, 2),
    'gratuity_amount', ROUND(v_gratuity::numeric, 2),
    'basic_salary',    v_basic,
    'hire_date',       v_hire_date
  );
END;
$$;
