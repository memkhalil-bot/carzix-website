-- Add PO number sequence columns to company_settings
ALTER TABLE company_settings
  ADD COLUMN IF NOT EXISTS next_po_number integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS po_prefix text NOT NULL DEFAULT 'PO';

-- Update next_document_number to support 'PO' type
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

  ELSE
    RAISE EXCEPTION 'Unknown document type: %', p_type;
  END IF;
  RETURN v_result;
END;
$$;
