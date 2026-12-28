-- Phase 10: Fixed Assets & Depreciation Management

-- 1. Enums
DO $$ BEGIN
  CREATE TYPE public.asset_status AS ENUM ('active','disposed','fully_depreciated','under_maintenance');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.depreciation_method AS ENUM ('straight_line','declining_balance');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. Asset categories
CREATE TABLE IF NOT EXISTS public.asset_categories (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                 text NOT NULL,
  name_ar              text NOT NULL,
  depreciation_method  public.depreciation_method NOT NULL DEFAULT 'straight_line',
  useful_life_years    integer NOT NULL DEFAULT 5,
  salvage_rate         numeric(5,4) NOT NULL DEFAULT 0.1,  -- fraction of cost
  gl_asset_account     text,
  gl_depreciation_account text,
  is_active            boolean NOT NULL DEFAULT true,
  created_at           timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.asset_categories (name, name_ar, depreciation_method, useful_life_years, salvage_rate) VALUES
  ('Vehicles',              'مركبات',              'straight_line',    5,  0.10),
  ('Machinery & Equipment', 'آلات ومعدات',          'straight_line',    10, 0.05),
  ('Computers & IT',        'أجهزة وتقنية معلومات', 'declining_balance', 3,  0.05),
  ('Furniture & Fixtures',  'أثاث وتجهيزات',        'straight_line',    7,  0.10),
  ('Buildings',             'مباني',               'straight_line',    40, 0.00),
  ('Tools & Workshop',      'أدوات وورشة',           'straight_line',    5,  0.05)
ON CONFLICT DO NOTHING;

-- 3. Assets
CREATE TABLE IF NOT EXISTS public.assets (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_number            text NOT NULL UNIQUE,
  name                    text NOT NULL,
  name_ar                 text,
  category_id             uuid NOT NULL REFERENCES public.asset_categories(id),
  purchase_date           date NOT NULL,
  placed_in_service_date  date NOT NULL,
  cost                    numeric(14,2) NOT NULL,
  salvage_value           numeric(14,2) NOT NULL DEFAULT 0,
  useful_life_months      integer NOT NULL,
  depreciation_method     public.depreciation_method NOT NULL DEFAULT 'straight_line',
  accumulated_depreciation numeric(14,2) NOT NULL DEFAULT 0,
  book_value              numeric(14,2) GENERATED ALWAYS AS (cost - accumulated_depreciation) STORED,
  status                  public.asset_status NOT NULL DEFAULT 'active',
  location                text,
  serial_number           text,
  supplier_id             uuid REFERENCES public.suppliers(id),
  purchase_invoice_ref    text,
  notes                   text,
  created_by              uuid REFERENCES public.employees(id),
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_assets_updated_at
  BEFORE UPDATE ON public.assets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-increment asset number
CREATE SEQUENCE IF NOT EXISTS public.asset_number_seq START 1001;
CREATE OR REPLACE FUNCTION public.next_asset_number() RETURNS text
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT 'AST-' || LPAD(nextval('asset_number_seq')::text, 5, '0');
$$;

-- 4. Asset depreciation entries (one row per asset per period)
CREATE TABLE IF NOT EXISTS public.asset_depreciation_entries (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id          uuid NOT NULL REFERENCES public.assets(id) ON DELETE CASCADE,
  period            text NOT NULL,          -- 'YYYY-MM'
  depreciation_amt  numeric(14,2) NOT NULL,
  cumulative_amt    numeric(14,2) NOT NULL,
  book_value_after  numeric(14,2) NOT NULL,
  posted_by         uuid REFERENCES public.employees(id),
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (asset_id, period)
);

-- 5. Asset disposals
CREATE TABLE IF NOT EXISTS public.asset_disposals (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id        uuid NOT NULL REFERENCES public.assets(id),
  disposal_date   date NOT NULL,
  disposal_method text NOT NULL DEFAULT 'sale', -- sale, scrap, donation, write_off
  proceeds        numeric(14,2) NOT NULL DEFAULT 0,
  book_value_at_disposal numeric(14,2) NOT NULL,
  gain_loss       numeric(14,2) GENERATED ALWAYS AS (proceeds - book_value_at_disposal) STORED,
  notes           text,
  disposed_by     uuid REFERENCES public.employees(id),
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- 6. RLS
ALTER TABLE public.asset_categories         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assets                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asset_depreciation_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asset_disposals          ENABLE ROW LEVEL SECURITY;

CREATE POLICY "asset_categories_select" ON public.asset_categories
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "asset_categories_modify" ON public.asset_categories
  FOR ALL TO authenticated USING (erp_has_permission('finance','create'));

CREATE POLICY "assets_select" ON public.assets
  FOR SELECT TO authenticated USING (erp_has_permission('finance','view'));
CREATE POLICY "assets_insert" ON public.assets
  FOR INSERT TO authenticated WITH CHECK (erp_has_permission('finance','create'));
CREATE POLICY "assets_update" ON public.assets
  FOR UPDATE TO authenticated USING (erp_has_permission('finance','edit'));

CREATE POLICY "depreciation_entries_select" ON public.asset_depreciation_entries
  FOR SELECT TO authenticated USING (erp_has_permission('finance','view'));
CREATE POLICY "depreciation_entries_insert" ON public.asset_depreciation_entries
  FOR INSERT TO authenticated WITH CHECK (erp_has_permission('finance','create'));

CREATE POLICY "asset_disposals_select" ON public.asset_disposals
  FOR SELECT TO authenticated USING (erp_has_permission('finance','view'));
CREATE POLICY "asset_disposals_insert" ON public.asset_disposals
  FOR INSERT TO authenticated WITH CHECK (erp_has_permission('finance','create'));

-- 7. Function: run_depreciation_period
-- Calculates and posts one month of depreciation for all active assets not yet posted for the period.
CREATE OR REPLACE FUNCTION public.run_depreciation_period(
  p_period text   -- 'YYYY-MM'
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_caller     uuid;
  v_posted     integer := 0;
  v_skipped    integer := 0;
  rec          RECORD;
  v_monthly    numeric;
  v_rate       numeric;
  v_cum        numeric;
  v_bv_after   numeric;
BEGIN
  SELECT id INTO v_caller FROM employees WHERE auth_user_id = auth.uid() LIMIT 1;
  IF NOT erp_has_permission('finance','create') THEN
    RAISE EXCEPTION 'permission denied';
  END IF;

  FOR rec IN
    SELECT a.id, a.cost, a.salvage_value, a.useful_life_months,
           a.depreciation_method, a.accumulated_depreciation
    FROM assets a
    WHERE a.status = 'active'
      AND NOT EXISTS (
        SELECT 1 FROM asset_depreciation_entries
        WHERE asset_id = a.id AND period = p_period
      )
  LOOP
    -- Compute monthly depreciation
    IF rec.depreciation_method = 'straight_line' THEN
      v_monthly := GREATEST(0,
        (rec.cost - rec.salvage_value) / NULLIF(rec.useful_life_months, 0)
      );
    ELSE
      -- Declining balance: annual rate = 2 / useful_life_years, applied monthly
      v_rate    := 2.0 / NULLIF(rec.useful_life_months / 12.0, 0);
      v_monthly := GREATEST(0, (rec.cost - rec.accumulated_depreciation) * v_rate / 12.0);
    END IF;

    -- Cap at remaining depreciable amount
    v_monthly := LEAST(v_monthly, GREATEST(0, rec.cost - rec.salvage_value - rec.accumulated_depreciation));

    IF v_monthly <= 0 THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    v_cum      := rec.accumulated_depreciation + v_monthly;
    v_bv_after := rec.cost - v_cum;

    INSERT INTO asset_depreciation_entries
      (asset_id, period, depreciation_amt, cumulative_amt, book_value_after, posted_by)
    VALUES
      (rec.id, p_period, ROUND(v_monthly,2), ROUND(v_cum,2), ROUND(v_bv_after,2), v_caller);

    -- Update accumulated depreciation on asset
    UPDATE assets SET
      accumulated_depreciation = ROUND(v_cum, 2),
      status = CASE WHEN ROUND(v_bv_after,2) <= rec.salvage_value THEN 'fully_depreciated'::asset_status ELSE status END
    WHERE id = rec.id;

    v_posted := v_posted + 1;
  END LOOP;

  RETURN jsonb_build_object('period', p_period, 'posted', v_posted, 'skipped', v_skipped);
END;
$$;

-- 8. Function: dispose_asset
CREATE OR REPLACE FUNCTION public.dispose_asset(
  p_asset_id      uuid,
  p_disposal_date date,
  p_proceeds      numeric DEFAULT 0,
  p_method        text    DEFAULT 'sale',
  p_notes         text    DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_caller     uuid;
  v_disposal_id uuid;
  v_book_value  numeric;
BEGIN
  SELECT id INTO v_caller FROM employees WHERE auth_user_id = auth.uid() LIMIT 1;
  IF NOT erp_has_permission('finance','create') THEN
    RAISE EXCEPTION 'permission denied';
  END IF;

  SELECT cost - accumulated_depreciation INTO v_book_value
  FROM assets WHERE id = p_asset_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Asset not found';
  END IF;

  INSERT INTO asset_disposals
    (asset_id, disposal_date, disposal_method, proceeds, book_value_at_disposal, notes, disposed_by)
  VALUES
    (p_asset_id, p_disposal_date, p_method, COALESCE(p_proceeds,0), v_book_value, p_notes, v_caller)
  RETURNING id INTO v_disposal_id;

  UPDATE assets SET status = 'disposed' WHERE id = p_asset_id;

  RETURN v_disposal_id;
END;
$$;
