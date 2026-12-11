-- ============================================================
-- 023 — Sales Targets & Commissions
-- ============================================================

-- ── Enums ───────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE target_period AS ENUM ('monthly','quarterly','annual');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE commission_basis AS ENUM ('revenue','gross_profit','units_sold');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── Sales targets ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS sales_targets (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id     uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  period          target_period NOT NULL DEFAULT 'monthly',
  period_start    date NOT NULL,
  period_end      date NOT NULL,
  target_qar      numeric(14,2) NOT NULL CHECK (target_qar > 0),
  achieved_qar    numeric(14,2) NOT NULL DEFAULT 0 CHECK (achieved_qar >= 0),
  notes           text,
  created_by      uuid REFERENCES employees(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT valid_period CHECK (period_end > period_start),
  CONSTRAINT unique_employee_period UNIQUE (employee_id, period_start, period_end)
);

CREATE TRIGGER sales_targets_updated_at
  BEFORE UPDATE ON sales_targets
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE sales_targets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "targets_read" ON sales_targets
  FOR SELECT USING (erp_has_permission('sales', 'view'));
CREATE POLICY "targets_write" ON sales_targets
  FOR INSERT WITH CHECK (erp_has_permission('sales', 'approve'));
CREATE POLICY "targets_update" ON sales_targets
  FOR UPDATE USING (erp_has_permission('sales', 'approve'));
CREATE POLICY "targets_delete" ON sales_targets
  FOR DELETE USING (erp_has_permission('sales', 'approve'));

-- ── Commission tiers (rate brackets per employee or global) ──
CREATE TABLE IF NOT EXISTS commission_tiers (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id     uuid REFERENCES employees(id) ON DELETE CASCADE,  -- NULL = applies to all
  basis           commission_basis NOT NULL DEFAULT 'revenue',
  min_achievement_pct numeric(5,2) NOT NULL DEFAULT 0   CHECK (min_achievement_pct >= 0),
  max_achievement_pct numeric(5,2)                      CHECK (max_achievement_pct IS NULL OR max_achievement_pct > min_achievement_pct),
  rate_pct        numeric(5,2) NOT NULL CHECK (rate_pct >= 0 AND rate_pct <= 100),
  effective_from  date NOT NULL DEFAULT CURRENT_DATE,
  effective_to    date,
  created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE commission_tiers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "tiers_read" ON commission_tiers
  FOR SELECT USING (erp_has_permission('finance', 'view'));
CREATE POLICY "tiers_write" ON commission_tiers
  FOR ALL USING (erp_has_permission('finance', 'approve'));

-- ── Commission records ───────────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS commission_seq START 1;

CREATE TABLE IF NOT EXISTS commissions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  commission_number text NOT NULL UNIQUE DEFAULT ('COMM-' || lpad(nextval('commission_seq')::text, 6, '0')),
  employee_id     uuid NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  target_id       uuid REFERENCES sales_targets(id) ON DELETE SET NULL,
  period_start    date NOT NULL,
  period_end      date NOT NULL,
  basis           commission_basis NOT NULL DEFAULT 'revenue',
  base_amount_qar numeric(14,2) NOT NULL CHECK (base_amount_qar >= 0),
  rate_pct        numeric(5,2)  NOT NULL CHECK (rate_pct >= 0),
  commission_qar  numeric(14,2) NOT NULL GENERATED ALWAYS AS
                    (ROUND(base_amount_qar * rate_pct / 100, 2)) STORED,
  status          approval_status NOT NULL DEFAULT 'pending',
  approved_by     uuid REFERENCES employees(id),
  approved_at     timestamptz,
  paid_at         timestamptz,
  notes           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER commissions_updated_at
  BEFORE UPDATE ON commissions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE commissions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "commissions_read" ON commissions
  FOR SELECT USING (erp_has_permission('finance', 'view'));
CREATE POLICY "commissions_write" ON commissions
  FOR INSERT WITH CHECK (erp_has_permission('finance', 'create'));
CREATE POLICY "commissions_approve" ON commissions
  FOR UPDATE USING (erp_has_permission('finance', 'approve'));

-- ── RPC: refresh achieved_qar on a target from confirmed invoices ──
CREATE OR REPLACE FUNCTION refresh_target_achievement(p_target_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_emp_id      uuid;
  v_start       date;
  v_end         date;
  v_achieved    numeric;
BEGIN
  IF NOT erp_has_permission('sales', 'approve') THEN
    RAISE EXCEPTION 'Permission denied: sales.approve required';
  END IF;

  SELECT employee_id, period_start, period_end
  INTO v_emp_id, v_start, v_end
  FROM sales_targets WHERE id = p_target_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sales target % not found', p_target_id;
  END IF;

  -- sum confirmed invoice totals for invoices created by this employee in period
  SELECT COALESCE(SUM(si.total_amount), 0)
  INTO v_achieved
  FROM sales_invoices si
  WHERE si.created_by = v_emp_id
    AND si.status IN ('confirmed', 'partially_paid', 'paid')
    AND si.issue_date BETWEEN v_start AND v_end;

  UPDATE sales_targets
  SET achieved_qar = v_achieved, updated_at = now()
  WHERE id = p_target_id;
END;
$$;

-- ── RPC: calculate commission for a target ───────────────────
CREATE OR REPLACE FUNCTION calculate_commission(
  p_target_id  uuid,
  p_basis      commission_basis DEFAULT 'revenue'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_target     sales_targets%ROWTYPE;
  v_tier       commission_tiers%ROWTYPE;
  v_pct_achieved numeric;
  v_comm_id    uuid;
BEGIN
  IF NOT erp_has_permission('finance', 'create') THEN
    RAISE EXCEPTION 'Permission denied: finance.create required';
  END IF;

  SELECT * INTO v_target FROM sales_targets WHERE id = p_target_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Target not found'; END IF;

  v_pct_achieved := CASE WHEN v_target.target_qar > 0
    THEN v_target.achieved_qar / v_target.target_qar * 100
    ELSE 0 END;

  -- find the best-matching commission tier for this employee
  SELECT * INTO v_tier
  FROM commission_tiers
  WHERE basis = p_basis
    AND (employee_id = v_target.employee_id OR employee_id IS NULL)
    AND v_pct_achieved >= min_achievement_pct
    AND (max_achievement_pct IS NULL OR v_pct_achieved <= max_achievement_pct)
    AND effective_from <= v_target.period_end
    AND (effective_to IS NULL OR effective_to >= v_target.period_start)
  ORDER BY employee_id NULLS LAST, min_achievement_pct DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No matching commission tier found for %.% achievement', ROUND(v_pct_achieved, 1), '%';
  END IF;

  INSERT INTO commissions (
    employee_id, target_id, period_start, period_end,
    basis, base_amount_qar, rate_pct, status
  ) VALUES (
    v_target.employee_id, p_target_id,
    v_target.period_start, v_target.period_end,
    p_basis, v_target.achieved_qar, v_tier.rate_pct, 'pending'
  ) RETURNING id INTO v_comm_id;

  RETURN v_comm_id;
END;
$$;
