-- Sales: quotations, invoices, payments, installments

CREATE TABLE quotations (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  quotation_number text UNIQUE NOT NULL,
  customer_id      uuid REFERENCES customers(id),
  customer_name    text NOT NULL,  -- denormalised snapshot
  status           approval_status NOT NULL DEFAULT 'draft',
  currency         currency_code NOT NULL DEFAULT 'QAR',
  exchange_rate    numeric(10,4) NOT NULL DEFAULT 1.0,
  subtotal         numeric(14,3) NOT NULL DEFAULT 0,
  discount_amount  numeric(14,3) NOT NULL DEFAULT 0,
  vat_amount       numeric(14,3) NOT NULL DEFAULT 0,
  total_amount     numeric(14,3) NOT NULL DEFAULT 0,
  validity_days    integer NOT NULL DEFAULT 30,
  valid_until      date,
  notes            text,
  notes_ar         text,
  created_by       uuid REFERENCES employees(id),
  approved_by      uuid REFERENCES employees(id),
  approved_at      timestamptz,
  converted_to_invoice_id uuid,
  is_test          boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE quotation_items (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  quotation_id     uuid NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  variant_id       uuid REFERENCES product_variants(id),
  description      text NOT NULL,
  description_ar   text,
  quantity         numeric(12,3) NOT NULL CHECK (quantity > 0),
  unit_price       numeric(12,3) NOT NULL CHECK (unit_price >= 0),
  discount_pct     numeric(5,2) NOT NULL DEFAULT 0,
  line_total       numeric(14,3) NOT NULL,
  sort_order       integer NOT NULL DEFAULT 0
);

CREATE TABLE sales_invoices (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  invoice_number   text UNIQUE NOT NULL,
  quotation_id     uuid REFERENCES quotations(id),
  customer_id      uuid REFERENCES customers(id),
  customer_name    text NOT NULL,
  status           document_status NOT NULL DEFAULT 'draft',
  currency         currency_code NOT NULL DEFAULT 'QAR',
  exchange_rate    numeric(10,4) NOT NULL DEFAULT 1.0,
  subtotal         numeric(14,3) NOT NULL DEFAULT 0,
  discount_amount  numeric(14,3) NOT NULL DEFAULT 0,
  vat_amount       numeric(14,3) NOT NULL DEFAULT 0,
  total_amount     numeric(14,3) NOT NULL DEFAULT 0,
  amount_paid      numeric(14,3) NOT NULL DEFAULT 0,
  amount_due       numeric(14,3) GENERATED ALWAYS AS (total_amount - amount_paid) STORED,
  issue_date       date NOT NULL DEFAULT CURRENT_DATE,
  due_date         date,
  notes            text,
  created_by       uuid REFERENCES employees(id),
  confirmed_by     uuid REFERENCES employees(id),
  confirmed_at     timestamptz,
  is_test          boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sales_invoice_items (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  invoice_id       uuid NOT NULL REFERENCES sales_invoices(id) ON DELETE CASCADE,
  variant_id       uuid REFERENCES product_variants(id),
  description      text NOT NULL,
  description_ar   text,
  quantity         numeric(12,3) NOT NULL CHECK (quantity > 0),
  unit_price       numeric(12,3) NOT NULL CHECK (unit_price >= 0),
  discount_pct     numeric(5,2) NOT NULL DEFAULT 0,
  line_total       numeric(14,3) NOT NULL,
  sort_order       integer NOT NULL DEFAULT 0
);

CREATE TABLE sales_payments (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  idempotency_key  text UNIQUE NOT NULL,
  invoice_id       uuid NOT NULL REFERENCES sales_invoices(id),
  amount           numeric(14,3) NOT NULL CHECK (amount > 0),
  currency         currency_code NOT NULL DEFAULT 'QAR',
  method           payment_method NOT NULL,
  payment_date     date NOT NULL DEFAULT CURRENT_DATE,
  reference        text,
  evidence_url     text,
  notes            text,
  posted_by        uuid REFERENCES employees(id),
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE payment_installments (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  invoice_id       uuid NOT NULL REFERENCES sales_invoices(id) ON DELETE CASCADE,
  installment_number integer NOT NULL,
  amount_due       numeric(14,3) NOT NULL CHECK (amount_due > 0),
  due_date         date NOT NULL,
  amount_paid      numeric(14,3) NOT NULL DEFAULT 0,
  paid_date        date,
  status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','partial','paid','overdue')),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

-- Financial column guard: amount_paid on invoices may only increase via sales_payments RPC
CREATE OR REPLACE FUNCTION sales_invoice_financial_guard()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.amount_paid <> OLD.amount_paid
     AND current_setting('app.bypass_financial_guard', TRUE) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION 'sales_invoices.amount_paid is read-only. Use the record_payment RPC.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER sales_invoice_financial_guard
  BEFORE UPDATE ON sales_invoices
  FOR EACH ROW EXECUTE FUNCTION sales_invoice_financial_guard();

-- Triggers
CREATE TRIGGER quotations_updated_at
  BEFORE UPDATE ON quotations FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER sales_invoices_updated_at
  BEFORE UPDATE ON sales_invoices FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER payment_installments_updated_at
  BEFORE UPDATE ON payment_installments FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER sales_invoices_audit
  AFTER INSERT OR UPDATE OR DELETE ON sales_invoices
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();
CREATE TRIGGER sales_payments_audit
  AFTER INSERT ON sales_payments
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- RLS
ALTER TABLE quotations            ENABLE ROW LEVEL SECURITY;
ALTER TABLE quotation_items       ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_invoices        ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_invoice_items   ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_payments        ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_installments  ENABLE ROW LEVEL SECURITY;
