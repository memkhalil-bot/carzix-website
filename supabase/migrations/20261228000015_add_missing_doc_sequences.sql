-- Add missing document number counters to company_settings
ALTER TABLE public.company_settings
  ADD COLUMN IF NOT EXISTS next_dn_number  integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS dn_prefix       text    NOT NULL DEFAULT 'DN-',
  ADD COLUMN IF NOT EXISTS next_exp_number integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS exp_prefix      text    NOT NULL DEFAULT 'EXP-',
  ADD COLUMN IF NOT EXISTS next_cn_number  integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS cn_prefix       text    NOT NULL DEFAULT 'CN-',
  ADD COLUMN IF NOT EXISTS next_lc_number  integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS lc_prefix       text    NOT NULL DEFAULT 'LC-';

-- Update next_document_number to include DN, EXP, CN, LC
CREATE OR REPLACE FUNCTION public.next_document_number(p_type text)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_number integer;
  v_prefix text;
  v_result text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  CASE p_type
    WHEN 'INV' THEN
      UPDATE company_settings SET next_invoice_number = next_invoice_number + 1
        WHERE singleton_guard = true RETURNING next_invoice_number - 1 INTO v_number;
      v_prefix := 'INV-';
    WHEN 'QUO' THEN
      UPDATE company_settings SET next_quotation_number = next_quotation_number + 1
        WHERE singleton_guard = true RETURNING next_quotation_number - 1 INTO v_number;
      v_prefix := 'QUO-';
    WHEN 'SO' THEN
      UPDATE company_settings SET next_sales_order_number = next_sales_order_number + 1
        WHERE singleton_guard = true RETURNING next_sales_order_number - 1 INTO v_number;
      v_prefix := 'SO-';
    WHEN 'PO' THEN
      UPDATE company_settings SET next_po_number = next_po_number + 1
        WHERE singleton_guard = true RETURNING next_po_number - 1 INTO v_number;
      v_prefix := 'PO-';
    WHEN 'CUS' THEN
      UPDATE company_settings SET next_customer_number = next_customer_number + 1
        WHERE singleton_guard = true RETURNING next_customer_number - 1 INTO v_number;
      v_prefix := 'CUS-';
    WHEN 'WT' THEN
      UPDATE company_settings SET next_wt_number = COALESCE(next_wt_number, 1) + 1
        WHERE singleton_guard = true RETURNING COALESCE(next_wt_number, 1) - 1 INTO v_number;
      v_prefix := 'WT-';
    WHEN 'CC' THEN
      UPDATE company_settings SET next_cc_number = COALESCE(next_cc_number, 1) + 1
        WHERE singleton_guard = true RETURNING COALESCE(next_cc_number, 1) - 1 INTO v_number;
      v_prefix := 'CC-';
    WHEN 'GRN' THEN
      UPDATE company_settings SET next_grn_number = next_grn_number + 1
        WHERE singleton_guard = true RETURNING next_grn_number - 1 INTO v_number;
      v_prefix := 'GRN-';
    WHEN 'SI' THEN
      UPDATE company_settings SET next_si_number = next_si_number + 1
        WHERE singleton_guard = true RETURNING next_si_number - 1 INTO v_number;
      v_prefix := 'SI-';
    WHEN 'DN' THEN
      UPDATE company_settings SET next_dn_number = next_dn_number + 1
        WHERE singleton_guard = true RETURNING next_dn_number - 1 INTO v_number;
      v_prefix := 'DN-';
    WHEN 'EXP' THEN
      UPDATE company_settings SET next_exp_number = next_exp_number + 1
        WHERE singleton_guard = true RETURNING next_exp_number - 1 INTO v_number;
      v_prefix := 'EXP-';
    WHEN 'CN' THEN
      UPDATE company_settings SET next_cn_number = next_cn_number + 1
        WHERE singleton_guard = true RETURNING next_cn_number - 1 INTO v_number;
      v_prefix := 'CN-';
    WHEN 'LC' THEN
      UPDATE company_settings SET next_lc_number = next_lc_number + 1
        WHERE singleton_guard = true RETURNING next_lc_number - 1 INTO v_number;
      v_prefix := 'LC-';
    ELSE
      RAISE EXCEPTION 'UNKNOWN_DOCUMENT_TYPE: %', p_type;
  END CASE;

  IF v_number IS NULL THEN
    RAISE EXCEPTION 'SEQUENCE_FAILED: company_settings row missing';
  END IF;

  v_result := v_prefix || lpad(v_number::text, 5, '0');
  RETURN v_result;
END;
$function$;
