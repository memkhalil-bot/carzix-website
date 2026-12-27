-- Create carton_discount_tiers table (replaces hardcoded cartonTiers constant)
-- Apply this in Supabase SQL Editor: https://supabase.com/dashboard/project/bmhzbdmnjmukldfxjkkq/sql

CREATE TABLE IF NOT EXISTS public.carton_discount_tiers (
  id          uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  min_cartons integer NOT NULL CHECK (min_cartons >= 1),
  max_cartons integer CHECK (max_cartons IS NULL OR max_cartons >= min_cartons),
  discount    numeric(5,2) NOT NULL CHECK (discount >= 0 AND discount < 100),
  label_en    text NOT NULL DEFAULT '',
  label_ar    text NOT NULL DEFAULT '',
  sort_order  integer NOT NULL DEFAULT 0,
  created_at  timestamptz DEFAULT now(),
  updated_at  timestamptz DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.carton_discount_tiers ENABLE ROW LEVEL SECURITY;

-- Policy: authenticated users can read
CREATE POLICY "carton_tiers_read" ON public.carton_discount_tiers
  FOR SELECT TO authenticated USING (true);

-- Policy: owner/admin can write (via service role or direct check)
CREATE POLICY "carton_tiers_write" ON public.carton_discount_tiers
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.user_id = auth.uid()
        AND e.is_active = true
        AND e.roles && ARRAY['owner','admin']
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.user_id = auth.uid()
        AND e.is_active = true
        AND e.roles && ARRAY['owner','admin']
    )
  );

-- Seed with current hardcoded tiers
INSERT INTO public.carton_discount_tiers (min_cartons, max_cartons, discount, label_en, label_ar, sort_order) VALUES
  (1,   5,    0,  'Individuals / small retail',               'أفراد / تجزئة صغيرة',          10),
  (6,   10,   5,  'Retail shops',                             'محلات تجارية / تجزئة',         20),
  (11,  20,   8,  'Small distributors / workshops',           'موزعون صغار / ورش',             30),
  (21,  50,   12, 'Contract terms',                           'شروط تعاقدية',                  40),
  (51,  100,  15, '50% deposit',                              'مقدم 50%',                      50),
  (101, NULL, 18, 'Management approval and special terms',    'موافقة الإدارة وشروط خاصة',    60);
