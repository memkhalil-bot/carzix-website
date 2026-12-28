-- =============================================================================
-- Phase 2: Price List + Customer Codes + Warehouse Transfers
-- Apply via Supabase SQL Editor:
-- https://supabase.com/dashboard/project/bmhzbdmnjmukldfxjkkq/sql
-- =============================================================================

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. PRICE LIST ENHANCEMENTS
--    Add cost_price and min_price to variant_prices
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE variant_prices
  ADD COLUMN IF NOT EXISTS cost_price  NUMERIC(12,4),
  ADD COLUMN IF NOT EXISTS min_price   NUMERIC(12,4);

COMMENT ON COLUMN variant_prices.cost_price IS 'Cost of goods (used to calculate GP%)';
COMMENT ON COLUMN variant_prices.min_price  IS 'Minimum allowed selling price (floor)';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. CUSTOMER SEQUENTIAL NUMBERING
--    Add counter to company_settings and CUS case to next_document_number()
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE company_settings
  ADD COLUMN IF NOT EXISTS next_customer_number INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS customer_prefix      TEXT    NOT NULL DEFAULT 'CUS';

-- Extend the existing next_document_number function with 'CUS' support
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

  ELSIF p_type = 'CUS' THEN
    UPDATE company_settings
    SET next_customer_number = next_customer_number + 1
    WHERE id IS NOT NULL
    RETURNING customer_prefix, next_customer_number - 1
    INTO v_prefix, v_num;
    v_result := v_prefix || '-' || lpad(v_num::text, 5, '0');

  ELSIF p_type = 'WT' THEN
    UPDATE company_settings
    SET next_wt_number = next_wt_number + 1
    WHERE id IS NOT NULL
    RETURNING wt_prefix, next_wt_number - 1
    INTO v_prefix, v_num;
    v_result := v_prefix || '-' || extract(year FROM now())::text || '-' || lpad(v_num::text, 4, '0');

  ELSE
    RAISE EXCEPTION 'Unknown document type: %', p_type;
  END IF;
  RETURN v_result;
END;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. WAREHOUSE TRANSFERS
--    Add WT number counter, then create the two tables
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE company_settings
  ADD COLUMN IF NOT EXISTS next_wt_number INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS wt_prefix      TEXT    NOT NULL DEFAULT 'WT';

-- 3a. warehouse_transfers (header)
CREATE TABLE IF NOT EXISTS warehouse_transfers (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_number     TEXT UNIQUE NOT NULL,
  from_warehouse_id   UUID NOT NULL REFERENCES warehouses(id),
  to_warehouse_id     UUID NOT NULL REFERENCES warehouses(id),
  status              TEXT NOT NULL DEFAULT 'draft'
                        CHECK (status IN ('draft','pending_approval','approved','in_transit','received','cancelled')),
  notes               TEXT,
  approval_request_id UUID REFERENCES approval_requests(id),
  created_by          UUID NOT NULL REFERENCES auth.users(id),
  approved_by         UUID REFERENCES auth.users(id),
  approved_at         TIMESTAMPTZ,
  received_by         UUID REFERENCES auth.users(id),
  received_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT different_warehouses CHECK (from_warehouse_id <> to_warehouse_id)
);

CREATE INDEX IF NOT EXISTS idx_wt_status       ON warehouse_transfers(status);
CREATE INDEX IF NOT EXISTS idx_wt_created_by   ON warehouse_transfers(created_by);
CREATE INDEX IF NOT EXISTS idx_wt_from_wh      ON warehouse_transfers(from_warehouse_id);
CREATE INDEX IF NOT EXISTS idx_wt_to_wh        ON warehouse_transfers(to_warehouse_id);

-- 3b. warehouse_transfer_items (lines)
CREATE TABLE IF NOT EXISTS warehouse_transfer_items (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id         UUID NOT NULL REFERENCES warehouse_transfers(id) ON DELETE CASCADE,
  variant_id          UUID NOT NULL REFERENCES product_variants(id),
  quantity_requested  INTEGER NOT NULL CHECK (quantity_requested > 0),
  quantity_received   INTEGER          CHECK (quantity_received >= 0),
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (transfer_id, variant_id)
);

CREATE INDEX IF NOT EXISTS idx_wti_transfer  ON warehouse_transfer_items(transfer_id);
CREATE INDEX IF NOT EXISTS idx_wti_variant   ON warehouse_transfer_items(variant_id);

-- Auto-update updated_at
CREATE TRIGGER warehouse_transfers_updated_at
  BEFORE UPDATE ON warehouse_transfers
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. RLS POLICIES
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE warehouse_transfers       ENABLE ROW LEVEL SECURITY;
ALTER TABLE warehouse_transfer_items  ENABLE ROW LEVEL SECURITY;

-- warehouse_transfers: authenticated read all, insert own, update own (or admin)
CREATE POLICY "wt_read"   ON warehouse_transfers
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "wt_insert" ON warehouse_transfers
  FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());

CREATE POLICY "wt_update" ON warehouse_transfers
  FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR carzix_is_active_admin());

-- warehouse_transfer_items: follow parent transfer access
CREATE POLICY "wti_read"   ON warehouse_transfer_items
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "wti_insert" ON warehouse_transfer_items
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM warehouse_transfers wt
      WHERE wt.id = transfer_id
        AND wt.created_by = auth.uid()
        AND wt.status = 'draft'
    )
  );

CREATE POLICY "wti_update" ON warehouse_transfer_items
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM warehouse_transfers wt
      WHERE wt.id = transfer_id
        AND (wt.created_by = auth.uid() OR carzix_is_active_admin())
        AND wt.status IN ('draft','approved')
    )
  );

CREATE POLICY "wti_delete" ON warehouse_transfer_items
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM warehouse_transfers wt
      WHERE wt.id = transfer_id
        AND wt.created_by = auth.uid()
        AND wt.status = 'draft'
    )
  );

-- anon gets nothing
CREATE POLICY "wt_anon_deny"  ON warehouse_transfers        FOR ALL TO anon USING (false);
CREATE POLICY "wti_anon_deny" ON warehouse_transfer_items   FOR ALL TO anon USING (false);
