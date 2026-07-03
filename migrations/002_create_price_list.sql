-- ============================================================
-- Phase 3: Price List module
-- Apply in Supabase Dashboard → SQL Editor
-- Safe to re-run: table uses IF NOT EXISTS; policies are
-- dropped before creation; trigger uses CREATE OR REPLACE.
-- ============================================================

-- ── Table ────────────────────────────────────────────────────

create table if not exists public.price_list (
  id               uuid          primary key default gen_random_uuid(),
  product_id       uuid,                               -- optional link to public.products
  product_name     text          not null,
  product_name_ar  text,
  category         text,
  size_or_unit     text,
  cost_price       numeric       not null default 0,
  selling_price    numeric       not null default 0,
  minimum_price    numeric       not null default 0,
  b2b_price        numeric       not null default 0,
  margin_amount    numeric       not null default 0,   -- computed: selling_price - cost_price (can be negative)
  margin_percent   numeric       not null default 0,   -- computed: margin_amount / selling_price * 100 (can be negative)
  currency         text          not null default 'QAR',
  is_active        boolean       not null default true,
  notes            text,
  created_at       timestamptz   not null default now(),
  updated_at       timestamptz   not null default now(),

  -- ── CHECK constraints ──────────────────────────────────────
  constraint price_list_product_name_nonempty
    check (length(trim(product_name)) > 0),

  constraint price_list_cost_price_nonneg
    check (cost_price >= 0),

  constraint price_list_selling_price_nonneg
    check (selling_price >= 0),

  constraint price_list_minimum_price_nonneg
    check (minimum_price >= 0),

  constraint price_list_b2b_price_nonneg
    check (b2b_price >= 0),

  -- margin_amount and margin_percent are unconstrained:
  -- they go negative when selling_price < cost_price, which is valid.

  constraint price_list_currency_valid
    check (currency = 'QAR')
);

-- ── updated_at trigger ───────────────────────────────────────
-- Reuses or replaces the shared set_updated_at() function.

create or replace function public.set_updated_at()
  returns trigger
  language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists price_list_set_updated_at on public.price_list;

create trigger price_list_set_updated_at
  before update on public.price_list
  for each row
  execute procedure public.set_updated_at();

-- ── Row Level Security ────────────────────────────────────────
-- Cost prices and margins must NEVER be exposed publicly.
-- No anon policies are created; anon is denied by default.

alter table public.price_list enable row level security;

drop policy if exists "authenticated_full_access_price_list" on public.price_list;

create policy "authenticated_full_access_price_list"
  on public.price_list
  for all
  to authenticated
  using (true)
  with check (true);

-- No anon policy → public.price_list is admin-only.
-- Anon/public users cannot read cost prices, margins, or any pricing data.
