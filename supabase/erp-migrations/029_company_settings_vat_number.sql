-- Add vat_number to company_settings (production schema uses legal_name_en/ar).
-- This is additive only — existing rows are unaffected.
ALTER TABLE public.company_settings
  ADD COLUMN IF NOT EXISTS vat_number TEXT DEFAULT '';
