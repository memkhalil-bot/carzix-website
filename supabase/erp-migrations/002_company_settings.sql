-- Company settings: singleton row enforced by check constraint

CREATE TABLE company_settings (
  id                  uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  singleton_guard     boolean NOT NULL DEFAULT true UNIQUE CHECK (singleton_guard = true),
  company_name        text NOT NULL DEFAULT 'CARZIX',
  company_name_ar     text NOT NULL DEFAULT 'كارزيكس',
  cr_number           text,
  vat_number          text,
  address_line1       text,
  address_line1_ar    text,
  address_line2       text,
  address_line2_ar    text,
  city                text DEFAULT 'Doha',
  city_ar             text DEFAULT 'الدوحة',
  country             text DEFAULT 'Qatar',
  country_ar          text DEFAULT 'قطر',
  phone               text,
  email               text,
  website             text DEFAULT 'https://carzix.qa',
  logo_url            text,
  base_currency       currency_code NOT NULL DEFAULT 'QAR',
  usd_to_qar_rate     numeric(10,4) NOT NULL DEFAULT 3.6400,
  fiscal_year_start   integer NOT NULL DEFAULT 1  CHECK (fiscal_year_start BETWEEN 1 AND 12),
  next_invoice_number integer NOT NULL DEFAULT 2,
  next_quotation_number integer NOT NULL DEFAULT 2,
  invoice_prefix      text NOT NULL DEFAULT 'INV',
  quotation_prefix    text NOT NULL DEFAULT 'CZX-QTN',
  default_vat_rate    numeric(5,2) NOT NULL DEFAULT 0.00,
  default_payment_terms integer NOT NULL DEFAULT 30,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER company_settings_updated_at
  BEFORE UPDATE ON company_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;

-- Document number sequence helper (called inside RPCs)
CREATE OR REPLACE FUNCTION next_document_number(p_type text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_prefix text;
  v_num    integer;
  v_result text;
BEGIN
  IF p_type = 'invoice' THEN
    UPDATE company_settings
    SET next_invoice_number = next_invoice_number + 1
    RETURNING invoice_prefix, next_invoice_number - 1
    INTO v_prefix, v_num;
    v_result := v_prefix || '-' || extract(year FROM now())::text || '-' || lpad(v_num::text, 4, '0');
  ELSIF p_type = 'quotation' THEN
    UPDATE company_settings
    SET next_quotation_number = next_quotation_number + 1
    RETURNING quotation_prefix, next_quotation_number - 1
    INTO v_prefix, v_num;
    v_result := v_prefix || '-' || extract(year FROM now())::text || '-' || lpad(v_num::text, 4, '0');
  ELSE
    RAISE EXCEPTION 'Unknown document type: %', p_type;
  END IF;
  RETURN v_result;
END;
$$;
