-- Fix next_document_number: add WHERE clauses to satisfy safeupdate extension.
-- The authenticator role has safeupdate loaded as a session preload library,
-- which blocks UPDATE statements without a WHERE clause. Since company_settings
-- always has exactly one row, WHERE id IS NOT NULL is equivalent to a full-table
-- update and correctly satisfies safeupdate.
CREATE OR REPLACE FUNCTION public.next_document_number(p_type text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_prefix text;
  v_num    integer;
  v_result text;
BEGIN
  IF p_type = 'invoice' THEN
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
  ELSE
    RAISE EXCEPTION 'Unknown document type: %', p_type;
  END IF;
  RETURN v_result;
END;
$function$;
