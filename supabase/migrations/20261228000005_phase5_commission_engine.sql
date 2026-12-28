-- Phase 5: Commission Engine
-- Formula: commission = base_amount × rate_pct / 100 (for 'percentage' type)
--          commission = Σ tiers [ bracket_amount × tier_rate / 100 ] (for 'tiered' type, progressive stacked)
-- Status flow: draft → pending_approval → approved → paid

-- ─────────────────────────────────────────────
-- commission_rules
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.commission_rules (
  id            UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name          TEXT        NOT NULL,
  name_ar       TEXT,
  type          TEXT        NOT NULL CHECK (type IN ('percentage', 'tiered')),
  base          TEXT        NOT NULL CHECK (base IN ('gross_revenue', 'net_revenue')),
  -- For 'percentage' type: flat rate on total base
  rate_pct      NUMERIC(10,4) NOT NULL DEFAULT 0 CHECK (rate_pct >= 0 AND rate_pct <= 100),
  -- For 'tiered' type: JSON array [{min_threshold, max_threshold, rate_pct}]
  -- max_threshold NULL = unbounded top tier
  tiers         JSONB,
  period_type   TEXT        NOT NULL DEFAULT 'monthly' CHECK (period_type IN ('monthly', 'quarterly', 'annual')),
  is_active     BOOLEAN     NOT NULL DEFAULT true,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.commission_rules ENABLE ROW LEVEL SECURITY;

CREATE POLICY commission_rules_select ON public.commission_rules
  FOR SELECT USING (erp_has_permission('sales'::text, 'view'::permission_action));

CREATE POLICY commission_rules_staff ON public.commission_rules
  FOR ALL USING (erp_has_permission('sales'::text, 'edit'::permission_action));

CREATE TRIGGER set_updated_at_commission_rules
  BEFORE UPDATE ON public.commission_rules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─────────────────────────────────────────────
-- commission_periods
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.commission_periods (
  id                   UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  label                TEXT        NOT NULL,  -- e.g. "December 2026"
  start_date           DATE        NOT NULL,
  end_date             DATE        NOT NULL,
  status               TEXT        NOT NULL DEFAULT 'open'
                                   CHECK (status IN ('open', 'calculating', 'pending_approval', 'approved', 'paid')),
  total_base_qar       NUMERIC(14,3),
  total_commission_qar NUMERIC(14,3),
  calculated_at        TIMESTAMPTZ,
  approved_by          UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  approved_at          TIMESTAMPTZ,
  notes                TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT commission_periods_dates_check CHECK (end_date >= start_date)
);

ALTER TABLE public.commission_periods ENABLE ROW LEVEL SECURITY;

CREATE POLICY commission_periods_select ON public.commission_periods
  FOR SELECT USING (erp_has_permission('sales'::text, 'view'::permission_action));

CREATE POLICY commission_periods_staff ON public.commission_periods
  FOR ALL USING (erp_has_permission('sales'::text, 'edit'::permission_action));

CREATE TRIGGER set_updated_at_commission_periods
  BEFORE UPDATE ON public.commission_periods
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─────────────────────────────────────────────
-- commission_earnings
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.commission_earnings (
  id                UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  rep_id            UUID        NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  period_id         UUID        NOT NULL REFERENCES public.commission_periods(id) ON DELETE CASCADE,
  rule_id           UUID        REFERENCES public.commission_rules(id) ON DELETE SET NULL,
  base_amount       NUMERIC(14,3) NOT NULL DEFAULT 0,
  commission_amount NUMERIC(14,3) NOT NULL DEFAULT 0,
  status            TEXT        NOT NULL DEFAULT 'draft'
                                CHECK (status IN ('draft', 'pending_approval', 'approved', 'paid')),
  approved_by       UUID        REFERENCES public.employees(id) ON DELETE SET NULL,
  approved_at       TIMESTAMPTZ,
  paid_at           TIMESTAMPTZ,
  notes             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (rep_id, period_id, rule_id)
);

CREATE INDEX idx_commission_earnings_period ON public.commission_earnings(period_id);
CREATE INDEX idx_commission_earnings_rep    ON public.commission_earnings(rep_id);

ALTER TABLE public.commission_earnings ENABLE ROW LEVEL SECURITY;

CREATE POLICY commission_earnings_select ON public.commission_earnings
  FOR SELECT USING (erp_has_permission('sales'::text, 'view'::permission_action));

CREATE POLICY commission_earnings_staff ON public.commission_earnings
  FOR ALL USING (erp_has_permission('sales'::text, 'edit'::permission_action));

CREATE TRIGGER set_updated_at_commission_earnings
  BEFORE UPDATE ON public.commission_earnings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─────────────────────────────────────────────
-- commission_line_items (auditability per invoice)
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.commission_line_items (
  id                UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  earning_id        UUID        NOT NULL REFERENCES public.commission_earnings(id) ON DELETE CASCADE,
  invoice_id        UUID        REFERENCES public.sales_invoices(id) ON DELETE SET NULL,
  invoice_amount    NUMERIC(14,3) NOT NULL DEFAULT 0,
  commission_amount NUMERIC(14,3) NOT NULL DEFAULT 0,
  is_reversal       BOOLEAN     NOT NULL DEFAULT false,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_commission_line_items_earning  ON public.commission_line_items(earning_id);
CREATE INDEX idx_commission_line_items_invoice  ON public.commission_line_items(invoice_id);

ALTER TABLE public.commission_line_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY commission_line_items_select ON public.commission_line_items
  FOR SELECT USING (erp_has_permission('sales'::text, 'view'::permission_action));

CREATE POLICY commission_line_items_staff ON public.commission_line_items
  FOR ALL USING (erp_has_permission('sales'::text, 'edit'::permission_action));

-- ─────────────────────────────────────────────
-- RPC: calculate_period_commissions
-- Calculates commission_earnings for all active reps in a period.
-- Formula (percentage): commission = base_amount × rate_pct / 100
-- Formula (tiered/progressive): Σ tiers [ bracket_portion × tier_rate / 100 ]
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.calculate_period_commissions(p_period_id UUID, p_rule_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
  v_period        public.commission_periods%ROWTYPE;
  v_rule          public.commission_rules%ROWTYPE;
  v_rep_id        UUID;
  v_base          NUMERIC(14,3);
  v_commission    NUMERIC(14,3);
  v_earning_id    UUID;
  v_count         INTEGER := 0;
  v_tier          JSONB;
  v_tier_min      NUMERIC;
  v_tier_max      NUMERIC;
  v_tier_rate     NUMERIC;
  v_bracket       NUMERIC;
BEGIN
  -- Validate period and rule
  SELECT * INTO v_period FROM public.commission_periods WHERE id = p_period_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Period not found'; END IF;
  IF v_period.status NOT IN ('open', 'calculating') THEN
    RAISE EXCEPTION 'Period is not open for calculation';
  END IF;

  SELECT * INTO v_rule FROM public.commission_rules WHERE id = p_rule_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Commission rule not found'; END IF;
  IF NOT v_rule.is_active THEN RAISE EXCEPTION 'Commission rule is not active'; END IF;

  -- Mark period as calculating
  UPDATE public.commission_periods
  SET status = 'calculating', updated_at = now()
  WHERE id = p_period_id;

  -- Loop over all active sales reps
  FOR v_rep_id IN
    SELECT DISTINCT si.sales_rep_id
    FROM public.sales_invoices si
    WHERE si.sales_rep_id IS NOT NULL
      AND si.invoice_date BETWEEN v_period.start_date AND v_period.end_date
      AND si.status = 'posted'
  LOOP
    -- Calculate base amount for this rep in this period
    IF v_rule.base = 'gross_revenue' THEN
      SELECT COALESCE(SUM(total_amount), 0) INTO v_base
      FROM public.sales_invoices
      WHERE sales_rep_id = v_rep_id
        AND invoice_date BETWEEN v_period.start_date AND v_period.end_date
        AND status = 'posted';
    ELSE -- net_revenue: total_amount - discount_amount
      SELECT COALESCE(SUM(total_amount - COALESCE(discount_amount, 0)), 0) INTO v_base
      FROM public.sales_invoices
      WHERE sales_rep_id = v_rep_id
        AND invoice_date BETWEEN v_period.start_date AND v_period.end_date
        AND status = 'posted';
    END IF;

    -- Calculate commission based on rule type
    IF v_rule.type = 'percentage' THEN
      v_commission := ROUND(v_base * v_rule.rate_pct / 100.0, 3);

    ELSIF v_rule.type = 'tiered' THEN
      -- Progressive stacked tiers: each bracket applies to only its portion
      v_commission := 0;
      FOR v_tier IN SELECT * FROM jsonb_array_elements(v_rule.tiers)
      LOOP
        v_tier_min  := (v_tier->>'min_threshold')::NUMERIC;
        v_tier_max  := CASE WHEN v_tier->>'max_threshold' IS NULL THEN NULL
                             ELSE (v_tier->>'max_threshold')::NUMERIC END;
        v_tier_rate := (v_tier->>'rate_pct')::NUMERIC;

        -- Amount falling in this bracket
        IF v_tier_max IS NULL THEN
          v_bracket := GREATEST(0, v_base - v_tier_min);
        ELSE
          v_bracket := GREATEST(0, LEAST(v_base, v_tier_max) - v_tier_min);
        END IF;

        v_commission := v_commission + ROUND(v_bracket * v_tier_rate / 100.0, 3);
      END LOOP;
    END IF;

    -- Upsert commission_earnings
    INSERT INTO public.commission_earnings
      (rep_id, period_id, rule_id, base_amount, commission_amount, status)
    VALUES
      (v_rep_id, p_period_id, p_rule_id, v_base, v_commission, 'draft')
    ON CONFLICT (rep_id, period_id, rule_id) DO UPDATE
      SET base_amount       = EXCLUDED.base_amount,
          commission_amount = EXCLUDED.commission_amount,
          updated_at        = now();

    -- Refresh line items (delete + re-insert for this earning)
    SELECT id INTO v_earning_id
    FROM public.commission_earnings
    WHERE rep_id = v_rep_id AND period_id = p_period_id AND rule_id = p_rule_id;

    DELETE FROM public.commission_line_items WHERE earning_id = v_earning_id;

    INSERT INTO public.commission_line_items
      (earning_id, invoice_id, invoice_amount, commission_amount)
    SELECT
      v_earning_id,
      si.id,
      CASE WHEN v_rule.base = 'gross_revenue' THEN si.total_amount
           ELSE si.total_amount - COALESCE(si.discount_amount, 0) END,
      CASE WHEN v_rule.type = 'percentage'
           THEN ROUND((CASE WHEN v_rule.base = 'gross_revenue' THEN si.total_amount
                            ELSE si.total_amount - COALESCE(si.discount_amount, 0) END)
                      * v_rule.rate_pct / 100.0, 3)
           ELSE 0 -- tiered: proportional allocation not trivially per-invoice
      END
    FROM public.sales_invoices si
    WHERE si.sales_rep_id = v_rep_id
      AND si.invoice_date BETWEEN v_period.start_date AND v_period.end_date
      AND si.status = 'posted';

    v_count := v_count + 1;
  END LOOP;

  -- Update period totals and status
  UPDATE public.commission_periods
  SET status               = 'pending_approval',
      calculated_at        = now(),
      total_base_qar       = (SELECT COALESCE(SUM(base_amount), 0)
                               FROM public.commission_earnings
                               WHERE period_id = p_period_id AND rule_id = p_rule_id),
      total_commission_qar = (SELECT COALESCE(SUM(commission_amount), 0)
                               FROM public.commission_earnings
                               WHERE period_id = p_period_id AND rule_id = p_rule_id),
      updated_at           = now()
  WHERE id = p_period_id;

  RETURN v_count;
END;
$$;

-- ─────────────────────────────────────────────
-- RPC: approve_commission_period
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.approve_commission_period(p_period_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE v_approver UUID;
BEGIN
  SELECT id INTO v_approver FROM public.employees
  WHERE user_id = auth.uid() AND status = 'active'
  LIMIT 1;

  IF v_approver IS NULL THEN
    RAISE EXCEPTION 'Approver not found';
  END IF;

  UPDATE public.commission_periods
  SET status      = 'approved',
      approved_by = v_approver,
      approved_at = now(),
      updated_at  = now()
  WHERE id = p_period_id AND status = 'pending_approval';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Period is not in pending_approval status';
  END IF;

  -- Approve all draft/pending earnings in this period
  UPDATE public.commission_earnings
  SET status      = 'approved',
      approved_by = v_approver,
      approved_at = now(),
      updated_at  = now()
  WHERE period_id = p_period_id
    AND status IN ('draft', 'pending_approval');
END;
$$;
