-- Payment submission, verification and approval workflow
-- Separates evidence submission from financial posting.
-- Flow: Submit (with bank slip / evidence) → Finance verifies → Owner/Finance approves → Post to ledger
-- This applies to both AR (sales) and AP (supplier) payments.

-- ───────────────────────────────────────────────────────
-- ENUM
-- ───────────────────────────────────────────────────────
CREATE TYPE payment_sub_status AS ENUM (
  'pending',    -- submitted, awaiting verification
  'verified',   -- finance confirmed the evidence
  'approved',   -- approved for posting
  'rejected',   -- rejected with reason
  'voided'      -- cancelled before approval
);

-- ───────────────────────────────────────────────────────
-- PAYMENT SUBMISSIONS
-- A pending record created when a payment is claimed to have been made.
-- Only becomes a real payment (sales_payments / supplier_payments) after approval.
-- ───────────────────────────────────────────────────────
CREATE TABLE payment_submissions (
  id                          uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  reference_number            text UNIQUE NOT NULL,
  -- exactly one of invoice_id or si_id must be set
  invoice_id                  uuid REFERENCES sales_invoices(id),
  si_id                       uuid REFERENCES supplier_invoices(id),
  amount                      numeric(14,3) NOT NULL CHECK (amount > 0),
  currency                    currency_code NOT NULL DEFAULT 'QAR',
  exchange_rate               numeric(10,4) NOT NULL DEFAULT 1.0,
  method                      payment_method NOT NULL,
  payment_date                date NOT NULL DEFAULT CURRENT_DATE,
  bank_reference              text,
  evidence_url                text,
  notes                       text,
  status                      payment_sub_status NOT NULL DEFAULT 'pending',
  submitted_by                uuid NOT NULL REFERENCES employees(id),
  verified_by                 uuid REFERENCES employees(id),
  verified_at                 timestamptz,
  verification_note           text,
  approved_by                 uuid REFERENCES employees(id),
  approved_at                 timestamptz,
  rejection_reason            text,
  -- set when approved and posted
  posted_payment_id           uuid REFERENCES sales_payments(id),
  posted_supplier_payment_id  uuid REFERENCES supplier_payments(id),
  created_at                  timestamptz NOT NULL DEFAULT now(),
  updated_at                  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT one_reference_only CHECK (
    (invoice_id IS NOT NULL AND si_id IS NULL) OR
    (invoice_id IS NULL AND si_id IS NOT NULL)
  ),
  CONSTRAINT not_both_posted CHECK (
    NOT (posted_payment_id IS NOT NULL AND posted_supplier_payment_id IS NOT NULL)
  )
);

CREATE INDEX ON payment_submissions (invoice_id) WHERE invoice_id IS NOT NULL;
CREATE INDEX ON payment_submissions (si_id)      WHERE si_id IS NOT NULL;
CREATE INDEX ON payment_submissions (status);

-- ───────────────────────────────────────────────────────
-- TRIGGERS
-- ───────────────────────────────────────────────────────
CREATE TRIGGER payment_submissions_updated_at
  BEFORE UPDATE ON payment_submissions FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER payment_submissions_audit
  AFTER INSERT OR UPDATE ON payment_submissions
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- ───────────────────────────────────────────────────────
-- RLS
-- ───────────────────────────────────────────────────────
ALTER TABLE payment_submissions ENABLE ROW LEVEL SECURITY;

CREATE SEQUENCE IF NOT EXISTS payment_submission_seq START 1;
