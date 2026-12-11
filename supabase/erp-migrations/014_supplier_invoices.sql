-- Supplier invoices (AP) and supplier payments
-- Separated from purchase orders and goods receipts.
-- Flow: PO (commitment) → GRN (physical receipt) → Supplier Invoice (liability recognition) → Supplier Payment
-- A supplier invoice is an accounting document; a GRN is a warehouse document. They arrive separately.

CREATE TYPE supplier_inv_status AS ENUM (
  'draft','received','approved','partially_paid','paid','overdue','disputed','cancelled'
);

-- ───────────────────────────────────────────────────────
-- SUPPLIER INVOICES
-- ───────────────────────────────────────────────────────
CREATE TABLE supplier_invoices (
  id                   uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  si_number            text UNIQUE NOT NULL,  -- our internal reference (SI-2026-001)
  supplier_ref         text,                  -- supplier's own invoice number
  grn_id               uuid REFERENCES goods_receipts(id),
  po_id                uuid REFERENCES purchase_orders(id),
  supplier_id          uuid REFERENCES suppliers(id),
  supplier_name        text NOT NULL,
  status               supplier_inv_status NOT NULL DEFAULT 'draft',
  currency             currency_code NOT NULL DEFAULT 'USD',
  exchange_rate        numeric(10,4) NOT NULL DEFAULT 3.6400,
  subtotal             numeric(14,3) NOT NULL DEFAULT 0,
  freight_cost         numeric(14,3) NOT NULL DEFAULT 0,
  other_costs          numeric(14,3) NOT NULL DEFAULT 0,
  total_amount         numeric(14,3) NOT NULL DEFAULT 0,
  amount_paid          numeric(14,3) NOT NULL DEFAULT 0,
  amount_due           numeric(14,3) GENERATED ALWAYS AS (total_amount - amount_paid) STORED,
  invoice_date         date NOT NULL,
  due_date             date,
  received_date        date NOT NULL DEFAULT CURRENT_DATE,
  notes                text,
  approved_by          uuid REFERENCES employees(id),
  approved_at          timestamptz,
  journal_entry_id     uuid REFERENCES journal_entries(id),
  created_by           uuid REFERENCES employees(id),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT si_amounts_non_negative CHECK (
    subtotal >= 0 AND freight_cost >= 0 AND other_costs >= 0
    AND total_amount >= 0 AND amount_paid >= 0
  ),
  CONSTRAINT si_paid_le_total CHECK (amount_paid <= total_amount)
);

CREATE TABLE supplier_invoice_items (
  id                   uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  si_id                uuid NOT NULL REFERENCES supplier_invoices(id) ON DELETE CASCADE,
  po_item_id           uuid REFERENCES purchase_order_items(id),
  grn_item_id          uuid REFERENCES goods_receipt_items(id),
  variant_id           uuid REFERENCES product_variants(id),
  description          text NOT NULL,
  quantity             numeric(12,3) NOT NULL CHECK (quantity > 0),
  unit_cost            numeric(12,4) NOT NULL CHECK (unit_cost >= 0),
  currency             currency_code NOT NULL DEFAULT 'USD',
  line_total           numeric(14,3) NOT NULL,
  sort_order           integer NOT NULL DEFAULT 0
);

-- ───────────────────────────────────────────────────────
-- SUPPLIER PAYMENTS (cash out for AP)
-- ───────────────────────────────────────────────────────
CREATE TABLE supplier_payments (
  id                   uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  idempotency_key      text UNIQUE NOT NULL,
  sp_number            text UNIQUE NOT NULL,
  si_id                uuid NOT NULL REFERENCES supplier_invoices(id),
  amount               numeric(14,3) NOT NULL CHECK (amount > 0),
  currency             currency_code NOT NULL DEFAULT 'USD',
  exchange_rate        numeric(10,4) NOT NULL DEFAULT 3.6400,
  amount_qar           numeric(14,3) NOT NULL,
  method               payment_method NOT NULL,
  payment_date         date NOT NULL DEFAULT CURRENT_DATE,
  bank_reference       text,
  evidence_url         text,
  notes                text,
  posted_by            uuid REFERENCES employees(id),
  verified_by          uuid REFERENCES employees(id),
  verified_at          timestamptz,
  journal_entry_id     uuid REFERENCES journal_entries(id),
  created_at           timestamptz NOT NULL DEFAULT now()
);

-- ───────────────────────────────────────────────────────
-- GUARD: amount_paid on supplier invoices via RPC only
-- ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION supplier_invoice_financial_guard()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.amount_paid <> OLD.amount_paid
     AND current_setting('app.bypass_financial_guard', TRUE) IS DISTINCT FROM 'true'
  THEN
    RAISE EXCEPTION 'supplier_invoices.amount_paid is read-only. Use the record_supplier_payment RPC.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER supplier_invoice_financial_guard
  BEFORE UPDATE ON supplier_invoices
  FOR EACH ROW EXECUTE FUNCTION supplier_invoice_financial_guard();

-- ───────────────────────────────────────────────────────
-- TRIGGERS
-- ───────────────────────────────────────────────────────
CREATE TRIGGER supplier_invoices_updated_at
  BEFORE UPDATE ON supplier_invoices FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER supplier_invoices_audit
  AFTER INSERT OR UPDATE OR DELETE ON supplier_invoices
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();

CREATE TRIGGER supplier_payments_audit
  AFTER INSERT ON supplier_payments
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- ───────────────────────────────────────────────────────
-- RLS
-- ───────────────────────────────────────────────────────
ALTER TABLE supplier_invoices      ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_payments      ENABLE ROW LEVEL SECURITY;

-- Sequence for supplier payment numbers
CREATE SEQUENCE IF NOT EXISTS supplier_payment_seq START 1;
CREATE SEQUENCE IF NOT EXISTS supplier_invoice_seq START 1;
