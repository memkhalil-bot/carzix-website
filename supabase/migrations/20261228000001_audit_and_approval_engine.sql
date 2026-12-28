-- ─────────────────────────────────────────────────────────────────────────────
-- CARZIX — Phase 1: Audit Log Enhancement + Approval Engine
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Enhance activity_log with before/after values
ALTER TABLE public.activity_log
  ADD COLUMN IF NOT EXISTS old_values JSONB,
  ADD COLUMN IF NOT EXISTS new_values JSONB;

-- 2. Approval rules table — defines which operations require approval
CREATE TABLE IF NOT EXISTS public.approval_rules (
  id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  module          TEXT          NOT NULL,
  action_type     TEXT          NOT NULL,
  label           TEXT          NOT NULL,
  label_ar        TEXT          NOT NULL,
  condition_key   TEXT,                             -- amount, percentage, quantity
  min_threshold   NUMERIC(15,4),                    -- minimum value that triggers approval
  max_threshold   NUMERIC(15,4),                    -- upper bound for this tier (NULL = unlimited)
  required_role   TEXT          NOT NULL DEFAULT 'admin',
  is_active       BOOLEAN       NOT NULL DEFAULT true,
  priority        INT           NOT NULL DEFAULT 1,
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
  created_by      UUID          REFERENCES auth.users(id)
);

-- 3. Approval requests table — individual approval instances
CREATE TABLE IF NOT EXISTS public.approval_requests (
  id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id         UUID          REFERENCES public.approval_rules(id) ON DELETE SET NULL,

  -- Context
  module          TEXT          NOT NULL,
  action_type     TEXT          NOT NULL,
  entity_type     TEXT          NOT NULL,
  entity_id       UUID          NOT NULL,
  entity_number   TEXT,

  -- Request
  requested_by    UUID          NOT NULL REFERENCES auth.users(id),
  requested_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  request_note    TEXT,
  metadata        JSONB         NOT NULL DEFAULT '{}',

  -- Decision
  status          TEXT          NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','approved','rejected','cancelled','expired')),
  decided_by      UUID          REFERENCES auth.users(id),
  decided_at      TIMESTAMPTZ,
  decision_note   TEXT,

  -- Audit
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- 4. Auto-update updated_at
CREATE TRIGGER approval_requests_updated_at
  BEFORE UPDATE ON public.approval_requests
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 5. Indexes
CREATE INDEX IF NOT EXISTS idx_approval_requests_status    ON public.approval_requests(status);
CREATE INDEX IF NOT EXISTS idx_approval_requests_entity    ON public.approval_requests(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_approval_requests_requested ON public.approval_requests(requested_by);
CREATE INDEX IF NOT EXISTS idx_approval_requests_decided   ON public.approval_requests(decided_by);
CREATE INDEX IF NOT EXISTS idx_approval_rules_module       ON public.approval_rules(module, action_type);

-- 6. RLS
ALTER TABLE public.approval_rules    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "approval_rules_read"   ON public.approval_rules;
DROP POLICY IF EXISTS "approval_rules_write"  ON public.approval_rules;
DROP POLICY IF EXISTS "approval_requests_read"   ON public.approval_requests;
DROP POLICY IF EXISTS "approval_requests_insert" ON public.approval_requests;
DROP POLICY IF EXISTS "approval_requests_decide" ON public.approval_requests;

CREATE POLICY "approval_rules_read"
  ON public.approval_rules FOR SELECT TO authenticated USING (true);

CREATE POLICY "approval_rules_write"
  ON public.approval_rules FOR ALL TO authenticated
  USING (public.carzix_is_active_admin())
  WITH CHECK (public.carzix_is_active_admin());

CREATE POLICY "approval_requests_read"
  ON public.approval_requests FOR SELECT TO authenticated USING (true);

CREATE POLICY "approval_requests_insert"
  ON public.approval_requests FOR INSERT TO authenticated
  WITH CHECK (requested_by = auth.uid());

CREATE POLICY "approval_requests_decide"
  ON public.approval_requests FOR UPDATE TO authenticated
  USING (public.is_admin_or_finance());

-- 7. Seed default approval rules
INSERT INTO public.approval_rules (module, action_type, label, label_ar, condition_key, min_threshold, required_role, priority)
VALUES
  ('discounts',    'apply',    'Discount > 10%',          'خصم أكثر من 10%',         'percentage', 10,    'admin',   1),
  ('discounts',    'apply',    'Discount > 5%',           'خصم أكثر من 5%',          'percentage',  5,    'finance', 2),
  ('expenses',     'create',   'Expense > QAR 500',       'مصروف أكثر من 500 ر.ق',   'amount',     500,   'admin',   1),
  ('expenses',     'create',   'Expense > QAR 2000',      'مصروف أكثر من 2000 ر.ق',  'amount',    2000,   'admin',   1),
  ('returns',      'create',   'Customer Return',         'مرتجع عميل',              NULL,         NULL,  'admin',   1),
  ('transfers',    'create',   'Stock Transfer',          'تحويل مخزون',             NULL,         NULL,  'finance', 1),
  ('credit_notes', 'create',   'Credit Note Issuance',    'إصدار إشعار دائن',        NULL,         NULL,  'admin',   1),
  ('price_override','apply',   'Below Minimum Price',     'أقل من السعر الأدنى',      NULL,         NULL,  'admin',   1),
  ('cancellations','cancel',   'Invoice Cancellation',    'إلغاء فاتورة',            NULL,         NULL,  'admin',   1),
  ('credit_limit', 'override', 'Credit Limit Override',   'تجاوز الحد الائتماني',    NULL,         NULL,  'admin',   1),
  ('inventory',    'writeoff', 'Inventory Write-off',     'شطب مخزون',               NULL,         NULL,  'admin',   1)
ON CONFLICT DO NOTHING;
