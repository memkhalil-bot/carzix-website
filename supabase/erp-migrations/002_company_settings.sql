-- Company settings: singleton row enforced by primary key boolean constraint.
-- Column names match the production schema (legal_name_en/ar, commercial_registration).
-- Uses CREATE TABLE IF NOT EXISTS so this migration is safe to run after the
-- admin-panel migration (20261210000000_company_settings.sql) has already created
-- the table.  ADD COLUMN IF NOT EXISTS blocks below extend existing tables with
-- ERP-specific columns.

CREATE TABLE IF NOT EXISTS public.company_settings (
  id                    boolean PRIMARY KEY DEFAULT true CHECK (id),
  legal_name_en         text NOT NULL DEFAULT 'CARZIX',
  legal_name_ar         text NOT NULL DEFAULT 'كارزيكس',
  commercial_registration text,
  vat_number            text,
  address               text,
  phone                 text,
  email                 text,
  website               text DEFAULT 'https://carzix.qa',
  bank_name             text,
  iban                  text,
  logo_url              text,
  base_currency         text NOT NULL DEFAULT 'QAR',
  usd_to_qar_rate       numeric(10,4) NOT NULL DEFAULT 3.6400,
  fiscal_year_start     integer NOT NULL DEFAULT 1 CHECK (fiscal_year_start BETWEEN 1 AND 12),
  next_invoice_number   integer NOT NULL DEFAULT 2,
  next_quotation_number integer NOT NULL DEFAULT 2,
  invoice_prefix        text NOT NULL DEFAULT 'INV',
  quotation_prefix      text NOT NULL DEFAULT 'CZX-QTN',
  default_vat_rate      numeric(5,2) NOT NULL DEFAULT 0.00,
  default_payment_terms integer NOT NULL DEFAULT 30,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

-- If the table was already created by the admin-panel migration, add ERP columns.
-- website, logo_url cover columns the admin-panel schema omitted.
-- updated_at and created_at are already in production so IF NOT EXISTS is safe.
ALTER TABLE public.company_settings
  ADD COLUMN IF NOT EXISTS website             text DEFAULT 'https://carzix.qa',
  ADD COLUMN IF NOT EXISTS logo_url            text,
  ADD COLUMN IF NOT EXISTS base_currency       text NOT NULL DEFAULT 'QAR',
  ADD COLUMN IF NOT EXISTS usd_to_qar_rate     numeric(10,4) NOT NULL DEFAULT 3.6400,
  ADD COLUMN IF NOT EXISTS fiscal_year_start   integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS next_invoice_number integer NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS next_quotation_number integer NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS invoice_prefix      text NOT NULL DEFAULT 'INV',
  ADD COLUMN IF NOT EXISTS quotation_prefix    text NOT NULL DEFAULT 'CZX-QTN',
  ADD COLUMN IF NOT EXISTS default_vat_rate    numeric(5,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS default_payment_terms integer NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS vat_number          text,
  ADD COLUMN IF NOT EXISTS created_at          timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;

-- Document number sequence helper (called inside RPCs)
CREATE OR REPLACE FUNCTION public.next_document_number(p_type text)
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
    UPDATE public.company_settings
    SET next_invoice_number = next_invoice_number + 1
    RETURNING invoice_prefix, next_invoice_number - 1
    INTO v_prefix, v_num;
    v_result := v_prefix || '-' || extract(year FROM now())::text || '-' || lpad(v_num::text, 4, '0');
  ELSIF p_type = 'quotation' THEN
    UPDATE public.company_settings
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
