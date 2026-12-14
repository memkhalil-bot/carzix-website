-- =============================================================================
-- Migration 033: Supabase Storage — visit photos private bucket + RLS policies
-- Apply to staging/test only. Never apply to production without owner approval.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Create the private bucket (idempotent)
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'erp-visit-photos',
  'erp-visit-photos',
  FALSE,                                        -- Private: no public URLs
  5242880,                                      -- 5 MB per file
  ARRAY[
    'image/jpeg', 'image/jpg', 'image/png',
    'image/webp', 'image/gif', 'image/heic'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public             = EXCLUDED.public,
  file_size_limit    = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- 2. Enable RLS on storage.objects (already enabled in Supabase by default,
--    but we explicitly ensure it)
-- ---------------------------------------------------------------------------
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 3. Helper: resolve authenticated user to their active employee record
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION storage.erp_visit_photo_employee_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, storage
AS $$
  SELECT id
  FROM   public.employees
  WHERE  auth_user_id = auth.uid()
  AND    status = 'active'
  LIMIT  1;
$$;

-- ---------------------------------------------------------------------------
-- 4. Helper: check if the authenticated employee is owner/admin/manager
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION storage.erp_is_elevated()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, storage
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM   public.employees e
    JOIN   public.employee_roles er ON er.employee_id = e.id
    JOIN   public.roles r            ON r.id = er.role_id
    WHERE  e.auth_user_id = auth.uid()
    AND    e.status = 'active'
    AND    r.name IN ('owner', 'admin', 'manager')
  );
$$;

-- ---------------------------------------------------------------------------
-- 5. Helper: given a storage object name (path), extract the visit_id UUID
--    Path format: visits/{visit_uuid}/{filename}
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION storage.erp_visit_id_from_path(p_name text)
RETURNS uuid
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT (split_part(p_name, '/', 2))::uuid;
$$;

-- ---------------------------------------------------------------------------
-- 6. RLS: INSERT — reps can upload only to their own visits; elevated users
--         can upload to any visit
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "erp_visit_photos_insert" ON storage.objects;
CREATE POLICY "erp_visit_photos_insert"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'erp-visit-photos'
  AND (
    storage.erp_is_elevated()
    OR EXISTS (
      SELECT 1
      FROM   public.customer_visits cv
      WHERE  cv.id = storage.erp_visit_id_from_path(name)
      AND    cv.employee_id = storage.erp_visit_photo_employee_id()
    )
  )
);

-- ---------------------------------------------------------------------------
-- 7. RLS: SELECT — reps can read photos from their own visits;
--         elevated users can read all visit photos in this bucket
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "erp_visit_photos_select" ON storage.objects;
CREATE POLICY "erp_visit_photos_select"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'erp-visit-photos'
  AND (
    storage.erp_is_elevated()
    OR EXISTS (
      SELECT 1
      FROM   public.customer_visits cv
      WHERE  cv.id = storage.erp_visit_id_from_path(name)
      AND    cv.employee_id = storage.erp_visit_photo_employee_id()
    )
  )
);

-- ---------------------------------------------------------------------------
-- 8. RLS: DELETE — reps can delete only their own visit photos;
--         elevated users can delete any visit photo
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "erp_visit_photos_delete" ON storage.objects;
CREATE POLICY "erp_visit_photos_delete"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'erp-visit-photos'
  AND (
    storage.erp_is_elevated()
    OR EXISTS (
      SELECT 1
      FROM   public.customer_visits cv
      WHERE  cv.id = storage.erp_visit_id_from_path(name)
      AND    cv.employee_id = storage.erp_visit_photo_employee_id()
    )
  )
);

-- ---------------------------------------------------------------------------
-- 9. No UPDATE policy — photos are immutable after upload (replace = delete + re-upload)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "erp_visit_photos_update" ON storage.objects;

-- No SELECT for anon:
-- The bucket is private (public=FALSE) and anon has no SELECT policy on
-- erp-visit-photos, so direct URL access returns 400/403 — signed URLs
-- (createSignedUrl) are required for all photo viewing.
