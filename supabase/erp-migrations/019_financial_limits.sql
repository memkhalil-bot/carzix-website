-- Employee-specific permission overrides and financial approval limits
-- Supplements role-based access with individual grants, denials and amount thresholds.

-- ───────────────────────────────────────────────────────
-- EMPLOYEE PERMISSION OVERRIDES
-- Explicit per-employee grant or deny that takes precedence over role permissions.
-- A deny override blocks access even if the employee's role grants it.
-- ───────────────────────────────────────────────────────
CREATE TABLE employee_permission_overrides (
  id            uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id   uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  resource      text NOT NULL,
  action        permission_action NOT NULL,
  granted       boolean NOT NULL,  -- true = explicit grant, false = explicit deny
  reason        text,
  granted_by    uuid NOT NULL REFERENCES employees(id),
  granted_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz,
  UNIQUE (employee_id, resource, action)
);

CREATE INDEX ON employee_permission_overrides (employee_id);
CREATE INDEX ON employee_permission_overrides (expires_at) WHERE expires_at IS NOT NULL;

-- ───────────────────────────────────────────────────────
-- EMPLOYEE FINANCIAL LIMITS
-- Maximum amount an employee may approve without escalation.
-- If a document amount exceeds their limit it must be escalated per approval_escalations.
-- ───────────────────────────────────────────────────────
CREATE TABLE employee_financial_limits (
  id              uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id     uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  category        text NOT NULL CHECK (category IN (
    'expense', 'purchase_order', 'supplier_payment', 'credit_note',
    'discount', 'write_off', 'sales_approval'
  )),
  max_amount_qar  numeric(14,3) NOT NULL CHECK (max_amount_qar >= 0),
  notes           text,
  set_by          uuid NOT NULL REFERENCES employees(id),
  set_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee_id, category)
);

-- ───────────────────────────────────────────────────────
-- APPROVAL ESCALATION RULES
-- Defines which role must approve based on amount brackets.
-- Applied when an employee's financial limit is exceeded.
-- ───────────────────────────────────────────────────────
CREATE TABLE approval_escalations (
  id              uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  category        text NOT NULL CHECK (category IN (
    'expense', 'purchase_order', 'supplier_payment', 'credit_note',
    'discount', 'write_off', 'sales_approval'
  )),
  min_amount_qar  numeric(14,3) NOT NULL DEFAULT 0 CHECK (min_amount_qar >= 0),
  max_amount_qar  numeric(14,3),  -- NULL = no upper limit (applies to all amounts above min)
  required_role   text NOT NULL,
  description     text,
  sort_order      integer NOT NULL DEFAULT 0,
  UNIQUE (category, min_amount_qar),
  CONSTRAINT max_gt_min CHECK (max_amount_qar IS NULL OR max_amount_qar > min_amount_qar)
);

-- Default escalation rules: anything above 5,000 QAR requires owner
INSERT INTO approval_escalations (category, min_amount_qar, max_amount_qar, required_role, description, sort_order)
VALUES
  ('expense',           0,      1000,  'finance', 'Expenses up to QAR 1,000: finance role',      1),
  ('expense',        1001,      5000,  'admin',   'Expenses QAR 1,001–5,000: admin role',         2),
  ('expense',        5001,      NULL,  'owner',   'Expenses above QAR 5,000: owner approval',    3),
  ('purchase_order',    0,     10000,  'finance', 'POs up to QAR 10,000: finance role',           1),
  ('purchase_order', 10001,     NULL,  'owner',   'POs above QAR 10,000: owner approval',         2),
  ('supplier_payment',  0,     10000,  'finance', 'AP payments up to QAR 10,000: finance',        1),
  ('supplier_payment',10001,    NULL,  'owner',   'AP payments above QAR 10,000: owner',          2),
  ('credit_note',       0,      5000,  'finance', 'Credit notes up to QAR 5,000: finance',        1),
  ('credit_note',    5001,      NULL,  'owner',   'Credit notes above QAR 5,000: owner',          2),
  ('discount',          0,      2000,  'sales',   'Discounts up to QAR 2,000: sales manager',     1),
  ('discount',       2001,      NULL,  'admin',   'Discounts above QAR 2,000: admin',             2)
ON CONFLICT DO NOTHING;

-- ───────────────────────────────────────────────────────
-- RLS
-- ───────────────────────────────────────────────────────
ALTER TABLE employee_permission_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_financial_limits     ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval_escalations          ENABLE ROW LEVEL SECURITY;
