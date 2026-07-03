-- ============================================================
-- Phase 2: Quotations module
-- Apply in Supabase Dashboard → SQL Editor
-- ============================================================

-- Quotations table
create table if not exists public.quotations (
  id               uuid          primary key default gen_random_uuid(),
  quotation_number text          unique not null,
  request_id       uuid          references public.product_requests(id) on delete set null,
  customer_name    text          not null default '',
  company_name     text,
  email            text,
  phone            text,
  city             text,
  business_type    text,
  language         text          not null default 'en',
  status           text          not null default 'draft',
  subtotal         numeric       not null default 0,
  discount_amount  numeric       not null default 0,
  total_amount     numeric       not null default 0,
  currency         text          not null default 'QAR',
  validity_days    integer       not null default 7,
  payment_terms    text,
  delivery_terms   text,
  notes            text,
  email_subject    text,
  email_body       text,
  created_at       timestamptz   not null default now(),
  updated_at       timestamptz   not null default now()
);

-- Quotation items table
create table if not exists public.quotation_items (
  id               uuid          primary key default gen_random_uuid(),
  quotation_id     uuid          not null references public.quotations(id) on delete cascade,
  product_id       uuid,
  product_name     text          not null,
  quantity         numeric       not null default 1,
  unit_price       numeric       not null default 0,
  discount_percent numeric       not null default 0,
  discount_amount  numeric       not null default 0,
  line_total       numeric       not null default 0,
  created_at       timestamptz   not null default now()
);

-- Row Level Security
alter table public.quotations      enable row level security;
alter table public.quotation_items enable row level security;

-- Authenticated users (admins) can do anything
create policy "authenticated_full_access_quotations"
  on public.quotations
  for all
  to authenticated
  using (true)
  with check (true);

create policy "authenticated_full_access_quotation_items"
  on public.quotation_items
  for all
  to authenticated
  using (true)
  with check (true);

-- No anon policies → anon is denied by default under RLS
-- (public.quotations and public.quotation_items are admin-only)
