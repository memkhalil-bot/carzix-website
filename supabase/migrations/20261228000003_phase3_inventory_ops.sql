-- ════════════════════════════════════════════════════════════════════════════
-- Phase 3 — Inventory Operations
-- 1. Extend inventory_txn_type enum: write_off, purchase_return
-- 2. cycle_counts + cycle_count_items tables (physical stocktake)
-- 3. next_document_number() — add 'CC' (cycle count) case
-- ════════════════════════════════════════════════════════════════════════════

-- ─── 1. Extend inventory_txn_type enum ──────────────────────────────────────
-- ALTER TYPE ... ADD VALUE is non-transactional in PG; must run outside a
-- transaction block. Supabase applies each migration in its own tx, but
-- ADD VALUE with IF NOT EXISTS is safe to re-run.
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'write_off'
      AND enumtypid = 'public.inventory_txn_type'::regtype
  ) THEN
    ALTER TYPE public.inventory_txn_type ADD VALUE 'write_off';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'purchase_return'
      AND enumtypid = 'public.inventory_txn_type'::regtype
  ) THEN
    ALTER TYPE public.inventory_txn_type ADD VALUE 'purchase_return';
  END IF;
END $$;

-- ─── 2. cycle_counts ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.cycle_counts (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  count_number    TEXT        UNIQUE NOT NULL,
  warehouse_id    UUID        NOT NULL REFERENCES public.warehouses(id),
  status          TEXT        NOT NULL DEFAULT 'draft'
                              CHECK (status IN ('draft','in_progress','completed','cancelled')),
  notes           TEXT,
  initiated_by    UUID        REFERENCES auth.users(id),
  completed_by    UUID        REFERENCES auth.users(id),
  completed_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER cycle_counts_updated_at
  BEFORE UPDATE ON public.cycle_counts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.cycle_counts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anon_no_cycle_counts"      ON public.cycle_counts FOR ALL TO anon USING (false);
CREATE POLICY "auth_read_cycle_counts"    ON public.cycle_counts FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_cycle_counts"  ON public.cycle_counts FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "auth_update_cycle_counts"  ON public.cycle_counts FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL);

-- ─── 3. cycle_count_items ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.cycle_count_items (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  count_id        UUID        NOT NULL REFERENCES public.cycle_counts(id) ON DELETE CASCADE,
  variant_id      UUID        NOT NULL REFERENCES public.product_variants(id),
  system_qty      INTEGER     NOT NULL DEFAULT 0,
  counted_qty     INTEGER,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.cycle_count_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anon_no_cc_items"      ON public.cycle_count_items FOR ALL TO anon USING (false);
CREATE POLICY "auth_read_cc_items"    ON public.cycle_count_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth_insert_cc_items"  ON public.cycle_count_items FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "auth_update_cc_items"  ON public.cycle_count_items FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL);

-- ─── 4. next_document_number — add CC case ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.next_document_number(p_type text)
  RETURNS text
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public, auth
AS $$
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
      UPDATE company_settings
         SET next_invoice_number = next_invoice_number + 1
       RETURNING next_invoice_number - 1 INTO v_number;
      v_prefix := 'INV-';
    WHEN 'QUO' THEN
      UPDATE company_settings
         SET next_quotation_number = next_quotation_number + 1
       RETURNING next_quotation_number - 1 INTO v_number;
      v_prefix := 'QUO-';
    WHEN 'SO' THEN
      UPDATE company_settings
         SET next_sales_order_number = next_sales_order_number + 1
       RETURNING next_sales_order_number - 1 INTO v_number;
      v_prefix := 'SO-';
    WHEN 'PO' THEN
      UPDATE company_settings
         SET next_po_number = next_po_number + 1
       RETURNING next_po_number - 1 INTO v_number;
      v_prefix := 'PO-';
    WHEN 'CUS' THEN
      UPDATE company_settings
         SET next_customer_number = next_customer_number + 1
       RETURNING next_customer_number - 1 INTO v_number;
      v_prefix := 'CUS-';
    WHEN 'WT' THEN
      UPDATE company_settings
         SET next_wt_number = COALESCE(next_wt_number, 1) + 1
       RETURNING COALESCE(next_wt_number, 1) - 1 INTO v_number;
      v_prefix := 'WT-';
    WHEN 'CC' THEN
      UPDATE company_settings
         SET next_cc_number = COALESCE(next_cc_number, 1) + 1
       RETURNING COALESCE(next_cc_number, 1) - 1 INTO v_number;
      v_prefix := 'CC-';
    ELSE
      RAISE EXCEPTION 'UNKNOWN_DOCUMENT_TYPE: %', p_type;
  END CASE;

  IF v_number IS NULL THEN
    RAISE EXCEPTION 'SEQUENCE_FAILED: company_settings row missing';
  END IF;

  v_result := v_prefix || lpad(v_number::text, 5, '0');
  RETURN v_result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.next_document_number(text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.next_document_number(text) TO authenticated;

-- Add next_cc_number column to company_settings if it doesn't exist
ALTER TABLE public.company_settings
  ADD COLUMN IF NOT EXISTS next_cc_number INTEGER DEFAULT 1;
