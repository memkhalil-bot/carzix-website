-- Migration: Add Supplier Invoice (SI) document numbering support
-- Fixes: next_document_number('SI') raising "Unknown document type: SI"

-- Add SI numbering columns to company_settings
ALTER TABLE company_settings
  ADD COLUMN IF NOT EXISTS next_si_number INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS si_prefix TEXT NOT NULL DEFAULT 'SI';

-- Update next_document_number to handle 'SI' type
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
  IF p_type = 'invoice' OR p_type = 'INV' THEN
    UPDATE company_settings
    SET next_invoice_number = next_invoice_number + 1
    WHERE id IS NOT NULL
    RETURNING invoice_prefix, next_invoice_number - 1
    INTO v_prefix, v_num;
    v_result := v_prefix || '-' || extract(year FROM now())::text || '-' || lpad(v_num::text, 4, '0');

  ELSIF p_type = 'quotation' THEN
    UPDATE company_settings
    SET next_quotation_number = next_quotation_number + 1
    WHERE id IS NOT NULL
    RETURNING quotation_prefix, next_quotation_number - 1
    INTO v_prefix, v_num;
    v_result := v_prefix || '-' || extract(year FROM now())::text || '-' || lpad(v_num::text, 4, '0');

  ELSIF p_type = 'SO' THEN
    UPDATE company_settings
    SET next_sales_order_number = next_sales_order_number + 1
    WHERE id IS NOT NULL
    RETURNING sales_order_prefix, next_sales_order_number - 1
    INTO v_prefix, v_num;
    v_result := v_prefix || '-' || extract(year FROM now())::text || '-' || lpad(v_num::text, 4, '0');

  ELSIF p_type = 'PO' THEN
    UPDATE company_settings
    SET next_po_number = next_po_number + 1
    WHERE id IS NOT NULL
    RETURNING po_prefix, next_po_number - 1
    INTO v_prefix, v_num;
    v_result := v_prefix || '-' || extract(year FROM now())::text || '-' || lpad(v_num::text, 4, '0');

  ELSIF p_type = 'SI' THEN
    UPDATE company_settings
    SET next_si_number = next_si_number + 1
    WHERE id IS NOT NULL
    RETURNING si_prefix, next_si_number - 1
    INTO v_prefix, v_num;
    v_result := v_prefix || '-' || extract(year FROM now())::text || '-' || lpad(v_num::text, 4, '0');

  ELSE
    RAISE EXCEPTION 'Unknown document type: %', p_type;
  END IF;
  RETURN v_result;
END;
$$;
