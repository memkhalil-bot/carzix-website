-- =============================================================================
-- Phase 2: Price List + Customer Codes + Warehouse Transfers
-- Applied: 2026-12-28
-- Note: approval_request_id is a plain UUID (approval_requests table does not exist yet)
-- Note: admin check uses erp_has_permission (carzix_is_active_admin does not exist)
-- Note: trigger uses public.set_updated_at() (update_updated_at_column does not exist)
-- =============================================================================

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. PRICE LIST ENHANCEMENTS
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE variant_prices
  ADD COLUMN IF NOT EXISTS cost_price  NUMERIC(12,4),
  ADD COLUMN IF NOT EXISTS min_price   NUMERIC(12,4);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. CUSTOMER SEQUENTIAL NUMBERING + WAREHOUSE TRANSFER COUNTER
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE company_settings
  ADD COLUMN IF NOT EXISTS next_customer_number INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS customer_prefix      TEXT    NOT NULL DEFAULT 'CUS',
  ADD COLUMN IF NOT EXISTS next_wt_number       INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS wt_prefix            TEXT    NOT NULL DEFAULT 'WT';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. WAREHOUSE TRANSFERS
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS warehouse_transfers (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_number     TEXT UNIQUE NOT NULL,
  from_warehouse_id   UUID NOT NULL REFERENCES warehouses(id),
  to_warehouse_id     UUID NOT NULL REFERENCES warehouses(id),
  status              TEXT NOT NULL DEFAULT 'draft'
                        CHECK (status IN ('draft','pending_approval','approved','in_transit','received','cancelled')),
  notes               TEXT,
  approval_request_id UUID,
  created_by          UUID NOT NULL REFERENCES auth.users(id),
  approved_by         UUID REFERENCES auth.users(id),
  approved_at         TIMESTAMPTZ,
  received_by         UUID REFERENCES auth.users(id),
  received_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT different_warehouses CHECK (from_warehouse_id <> to_warehouse_id)
);

CREATE INDEX IF NOT EXISTS idx_wt_status     ON warehouse_transfers(status);
CREATE INDEX IF NOT EXISTS idx_wt_created_by ON warehouse_transfers(created_by);
CREATE INDEX IF NOT EXISTS idx_wt_from_wh    ON warehouse_transfers(from_warehouse_id);
CREATE INDEX IF NOT EXISTS idx_wt_to_wh      ON warehouse_transfers(to_warehouse_id);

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

CREATE INDEX IF NOT EXISTS idx_wti_transfer ON warehouse_transfer_items(transfer_id);
CREATE INDEX IF NOT EXISTS idx_wti_variant  ON warehouse_transfer_items(variant_id);

CREATE TRIGGER warehouse_transfers_updated_at
  BEFORE UPDATE ON warehouse_transfers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. RLS POLICIES
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE warehouse_transfers       ENABLE ROW LEVEL SECURITY;
ALTER TABLE warehouse_transfer_items  ENABLE ROW LEVEL SECURITY;

CREATE POLICY "wt_read"      ON warehouse_transfers FOR SELECT TO authenticated USING (true);
CREATE POLICY "wt_insert"    ON warehouse_transfers FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY "wt_update"    ON warehouse_transfers FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR erp_has_permission('inventory', 'edit'::permission_action));
CREATE POLICY "wt_anon_deny" ON warehouse_transfers FOR ALL TO anon USING (false);

CREATE POLICY "wti_read"   ON warehouse_transfer_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "wti_insert" ON warehouse_transfer_items FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM warehouse_transfers wt WHERE wt.id = transfer_id AND wt.created_by = auth.uid() AND wt.status = 'draft'));
CREATE POLICY "wti_update" ON warehouse_transfer_items FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM warehouse_transfers wt WHERE wt.id = transfer_id
    AND (wt.created_by = auth.uid() OR erp_has_permission('inventory', 'edit'::permission_action))
    AND wt.status IN ('draft','approved')));
CREATE POLICY "wti_delete" ON warehouse_transfer_items FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM warehouse_transfers wt WHERE wt.id = transfer_id AND wt.created_by = auth.uid() AND wt.status = 'draft'));
CREATE POLICY "wti_anon_deny" ON warehouse_transfer_items FOR ALL TO anon USING (false);
