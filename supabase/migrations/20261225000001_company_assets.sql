-- Migration: 20261225000001_company_assets
-- Purpose: Add letterhead/stamp/signature image URLs to company_settings
--          and create company-assets storage bucket for official documents.

-- Step 1: Add document image columns to company_settings
ALTER TABLE public.company_settings
  ADD COLUMN IF NOT EXISTS letterhead_url text,
  ADD COLUMN IF NOT EXISTS stamp_url       text,
  ADD COLUMN IF NOT EXISTS signature_url   text;

-- Step 2: Create company-assets bucket (public — letterheads appear on printed docs, not secret)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'company-assets',
  'company-assets',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO NOTHING;

-- Step 3: RLS for storage.objects in company-assets
-- Public read (bucket is public, but add explicit policy for clarity)
CREATE POLICY company_assets_read ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'company-assets');

-- Only owner/admin employees may upload
CREATE POLICY company_assets_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'company-assets'
    AND EXISTS (
      SELECT 1 FROM public.employees
      WHERE auth_user_id = auth.uid()
        AND status = 'active'
        AND (roles @> ARRAY['owner']::text[] OR roles @> ARRAY['admin']::text[])
    )
  );

CREATE POLICY company_assets_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'company-assets'
    AND EXISTS (
      SELECT 1 FROM public.employees
      WHERE auth_user_id = auth.uid()
        AND status = 'active'
        AND (roles @> ARRAY['owner']::text[] OR roles @> ARRAY['admin']::text[])
    )
  );

CREATE POLICY company_assets_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'company-assets'
    AND EXISTS (
      SELECT 1 FROM public.employees
      WHERE auth_user_id = auth.uid()
        AND status = 'active'
        AND (roles @> ARRAY['owner']::text[] OR roles @> ARRAY['admin']::text[])
    )
  );
