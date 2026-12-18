-- Fixture extensions matching actual schema, plus simulated storage metadata.
ALTER TABLE public.customers ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.customers ADD COLUMN customer_number text UNIQUE DEFAULT 'FIXTURE-CUST',ADD COLUMN name_ar text,ADD COLUMN phone text,ADD COLUMN city text,ADD COLUMN address_line1 text,ADD COLUMN notes text;
ALTER TABLE public.company_settings ADD COLUMN company_name text DEFAULT 'Fixture CARZIX',ADD COLUMN company_name_ar text DEFAULT 'Fixture';
CREATE TABLE public.products(id uuid PRIMARY KEY,name text,name_ar text);
INSERT INTO public.products VALUES('80000000-0000-0000-0000-000000000001','Test product','Test');
ALTER TABLE public.product_variants ADD COLUMN product_id uuid REFERENCES public.products(id);
UPDATE public.product_variants SET product_id='80000000-0000-0000-0000-000000000001';
ALTER TABLE public.customer_visits ADD COLUMN visit_number text,ADD COLUMN customer_id uuid REFERENCES public.customers(id),ADD COLUMN visit_date date,ADD COLUMN visit_time timestamptz,ADD COLUMN purpose text,ADD COLUMN outcome text,ADD COLUMN notes text,ADD COLUMN lat numeric,ADD COLUMN lng numeric,ADD COLUMN address_snapshot text,ADD COLUMN next_visit_date date;
ALTER TABLE public.competitor_records ADD COLUMN visit_id uuid REFERENCES public.customer_visits(id),ADD COLUMN competitor_name text,ADD COLUMN notes text,ADD COLUMN observed_date date;
ALTER TABLE public.visit_photos ADD COLUMN caption text;
CREATE SCHEMA storage;
CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text REFERENCES storage.buckets(id),name text,UNIQUE(bucket_id,name));
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA storage TO authenticated,anon;
GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated,anon;
-- PostgREST uses JWT claims JSON. Keep legacy fixture direct SQL claims supported.
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
CREATE ROLE authenticator LOGIN NOINHERIT PASSWORD 'fixture-postgrest-only';
GRANT authenticated,anon TO authenticator;
