-- Credit notes, returns and refunds
-- Credit notes reduce what a customer owes without being "negative payments".
-- The positive payment constraint on sales_payments is preserved — credit notes
-- are a separate document type applied via credit_note_applications.
-- Stock returns that restock inventory use the adjust_inventory RPC separately.

-- ───────────────────────────────────────────────────────
-- CREDIT NOTES
-- ───────────────────────────────────────────────────────
CREATE TABLE credit_notes (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  cn_number        text UNIQUE NOT NULL,
  invoice_id       uuid REFERENCES sales_invoices(id),
  customer_id      uuid REFERENCES customers(id),
  customer_name    text NOT NULL,
  status           document_status NOT NULL DEFAULT 'draft',
  reason_code      text NOT NULL CHECK (reason_code IN (
    'return', 'price_correction', 'damaged_goods', 'billing_error', 'discount_adjustment', 'other'
  )),
  reason_detail    text,
  currency         currency_code NOT NULL DEFAULT 'QAR',
  exchange_rate    numeric(10,4) NOT NULL DEFAULT 1.0,
  subtotal         numeric(14,3) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  vat_amount       numeric(14,3) NOT NULL DEFAULT 0 CHECK (vat_amount >= 0),
  total_amount     numeric(14,3) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  amount_applied   numeric(14,3) NOT NULL DEFAULT 0,
  amount_remaining numeric(14,3) GENERATED ALWAYS AS (total_amount - amount_applied) STORED,
  issue_date       date NOT NULL DEFAULT CURRENT_DATE,
  notes            text,
  stock_returned   boolean NOT NULL DEFAULT false,  -- whether goods were physically returned
  created_by       uuid REFERENCES employees(id),
  approved_by      uuid REFERENCES employees(id),
  approved_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cn_applied_le_total CHECK (amount_applied <= total_amount)
);

CREATE TABLE credit_note_items (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  cn_id            uuid NOT NULL REFERENCES credit_notes(id) ON DELETE CASCADE,
  variant_id       uuid REFERENCES product_variants(id),
  description      text NOT NULL,
  description_ar   text,
  quantity         numeric(12,3) NOT NULL CHECK (quantity > 0),
  unit_price       numeric(12,3) NOT NULL CHECK (unit_price >= 0),
  line_total       numeric(14,3) NOT NULL CHECK (line_total >= 0),
  restock          boolean NOT NULL DEFAULT false,
  sort_order       integer NOT NULL DEFAULT 0
);

-- ───────────────────────────────────────────────────────
-- CREDIT NOTE APPLICATIONS
-- Applies a credit note against a specific sales invoice.
-- Reduces the invoice's effective outstanding balance without creating a cash payment.
-- ───────────────────────────────────────────────────────
CREATE TABLE credit_note_applications (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  cn_id            uuid NOT NULL REFERENCES credit_notes(id),
  invoice_id       uuid NOT NULL REFERENCES sales_invoices(id),
  amount_applied   numeric(14,3) NOT NULL CHECK (amount_applied > 0),
  applied_by       uuid NOT NULL REFERENCES employees(id),
  applied_at       timestamptz NOT NULL DEFAULT now(),
  note             text,
  UNIQUE (cn_id, invoice_id)
);

-- ───────────────────────────────────────────────────────
-- GUARD: amount_applied on credit notes via RPC only
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION credit_note_applied_guard()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.amount_applied <> OLD.amount_applied
     AND current_setting('app.bypass_financial_guard', TRUE) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION 'credit_notes.amount_applied is read-only. Use the apply_credit_note RPC.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER credit_note_applied_guard
  BEFORE UPDATE ON credit_notes
  FOR EACH ROW EXECUTE FUNCTION credit_note_applied_guard();

-- ───────────────────────────────────────────────────────
-- TRIGGERS
-- ───────────────────────────────────────────────────────
CREATE TRIGGER credit_notes_updated_at
  BEFORE UPDATE ON credit_notes FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER credit_notes_audit
  AFTER INSERT OR UPDATE OR DELETE ON credit_notes
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- ───────────────────────────────────────────────────────
-- RLS
-- ───────────────────────────────────────────────────────
ALTER TABLE credit_notes              ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_note_items         ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_note_applications  ENABLE ROW LEVEL SECURITY;

CREATE SEQUENCE IF NOT EXISTS credit_note_seq START 1;
