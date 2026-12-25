-- Finance: chart of accounts, journal entries, expenses

CREATE TABLE chart_of_accounts (
  id              uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  code            text UNIQUE NOT NULL,
  name            text NOT NULL,
  name_ar         text,
  account_type    account_type NOT NULL,
  parent_id       uuid REFERENCES chart_of_accounts(id),
  is_control      boolean NOT NULL DEFAULT false,  -- system-managed, no manual postings
  is_active       boolean NOT NULL DEFAULT true,
  normal_balance  text NOT NULL CHECK (normal_balance IN ('debit','credit')),
  description     text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON chart_of_accounts (code);
CREATE INDEX ON chart_of_accounts (account_type);

CREATE TABLE journal_entries (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  entry_number     text UNIQUE NOT NULL,
  status           journal_entry_status NOT NULL DEFAULT 'draft',
  entry_date       date NOT NULL DEFAULT CURRENT_DATE,
  description      text NOT NULL,
  reference_type   text,   -- 'sales_invoice','purchase_receipt','expense','manual'
  reference_id     uuid,
  total_debit      numeric(14,3) NOT NULL DEFAULT 0,
  total_credit     numeric(14,3) NOT NULL DEFAULT 0,
  posted_by        uuid REFERENCES employees(id),
  posted_at        timestamptz,
  reversed_by      uuid REFERENCES journal_entries(id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT balanced_entry CHECK (
    status = 'draft' OR total_debit = total_credit
  )
);

CREATE TABLE journal_entry_lines (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  entry_id         uuid NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account_id       uuid NOT NULL REFERENCES chart_of_accounts(id),
  debit_amount     numeric(14,3) NOT NULL DEFAULT 0 CHECK (debit_amount >= 0),
  credit_amount    numeric(14,3) NOT NULL DEFAULT 0 CHECK (credit_amount >= 0),
  description      text,
  sort_order       integer NOT NULL DEFAULT 0,
  CONSTRAINT one_side_only CHECK (
    NOT (debit_amount > 0 AND credit_amount > 0)
  )
);

CREATE TABLE expense_categories (
  id          uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  name        text NOT NULL,
  name_ar     text,
  code        text,
  account_id  uuid REFERENCES chart_of_accounts(id),
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE expenses (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  expense_number   text UNIQUE NOT NULL,
  category_id      uuid REFERENCES expense_categories(id),
  description      text NOT NULL,
  amount           numeric(14,3) NOT NULL CHECK (amount > 0),
  currency         currency_code NOT NULL DEFAULT 'QAR',
  exchange_rate    numeric(10,4) NOT NULL DEFAULT 1.0,
  amount_qar       numeric(14,3) NOT NULL,
  method           payment_method NOT NULL DEFAULT 'bank_transfer',
  expense_date     date NOT NULL,
  receipt_url      text,
  reference        text,
  status           approval_status NOT NULL DEFAULT 'approved',
  approved_by      uuid REFERENCES employees(id),
  approved_at      timestamptz,
  journal_entry_id uuid REFERENCES journal_entries(id),
  created_by       uuid REFERENCES employees(id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

-- Journal balance enforcement on post
CREATE OR REPLACE FUNCTION enforce_journal_balance()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_debit  numeric;
  v_credit numeric;
BEGIN
  IF NEW.status = 'posted' AND OLD.status <> 'posted' THEN
    SELECT SUM(debit_amount), SUM(credit_amount)
    INTO v_debit, v_credit
    FROM journal_entry_lines WHERE entry_id = NEW.id;
    IF COALESCE(v_debit,0) <> COALESCE(v_credit,0) THEN
      RAISE EXCEPTION 'Journal entry % does not balance: debit=% credit=%',
        NEW.entry_number, v_debit, v_credit;
    END IF;
    NEW.total_debit  := COALESCE(v_debit,0);
    NEW.total_credit := COALESCE(v_credit,0);
    NEW.posted_at    := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER journal_entries_balance_check
  BEFORE UPDATE ON journal_entries
  FOR EACH ROW EXECUTE FUNCTION enforce_journal_balance();

CREATE TRIGGER journal_entries_updated_at
  BEFORE UPDATE ON journal_entries FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER expenses_updated_at
  BEFORE UPDATE ON expenses FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER expenses_audit
  AFTER INSERT OR UPDATE OR DELETE ON expenses
  FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- RLS
ALTER TABLE chart_of_accounts    ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_entries      ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_entry_lines  ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_categories   ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses             ENABLE ROW LEVEL SECURITY;
