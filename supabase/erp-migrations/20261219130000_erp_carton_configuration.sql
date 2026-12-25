-- Additive SKU packaging configuration. No guessed defaults; existing quantities remain units.
ALTER TABLE public.product_variants ADD COLUMN units_per_carton integer;
ALTER TABLE public.product_variants ADD CONSTRAINT product_variants_units_per_carton_valid CHECK (units_per_carton IS NULL OR units_per_carton BETWEEN 1 AND 10000);
COMMENT ON COLUMN public.product_variants.units_per_carton IS 'Owner-maintained count of stock units per full carton; NULL means not configured.';
