DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF; IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF; END $$;
create schema auth;
create schema storage;
create function auth.uid() returns uuid language sql as $$select case when current_setting('test.auth',true)='yes' then '10000000-0000-0000-0000-000000000001'::uuid end$$;
create function public.erp_my_employee() returns uuid language sql as $$select auth.uid()$$;
create function public.erp_has_permission(text,text) returns boolean language sql as $$select auth.uid() is not null and current_setting('test.'||$2,true)='yes'$$;
create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text);
alter table storage.objects enable row level security;
create type currency_code as enum('QAR','USD','EUR','GBP');
create type payment_method as enum('cash','bank_transfer','cheque');
create type approval_status as enum('pending','approved','rejected');
create table company_settings(usd_to_qar_rate numeric);
insert into company_settings values(3.7);
create table chart_of_accounts(id uuid primary key, code text,name text,account_type text,is_active boolean,is_control boolean);
create table cost_centers(id uuid primary key,is_active boolean);
create table suppliers(id uuid primary key);
create table expense_categories(id uuid primary key,code text,account_id uuid,is_active boolean);
create table journal_entries(id uuid primary key default gen_random_uuid(),entry_number text unique,status text,entry_date date,description text,reference_type text,reference_id uuid,total_debit numeric,total_credit numeric,posted_by uuid,posted_at timestamptz);
create table journal_entry_lines(id uuid primary key default gen_random_uuid(),entry_id uuid references journal_entries,account_id uuid references chart_of_accounts,debit_amount numeric,credit_amount numeric,description text,sort_order integer,cost_center_id uuid references cost_centers(id));
create table expenses(id uuid primary key,expense_number text unique,category_id uuid,description text,amount numeric,currency currency_code,exchange_rate numeric,amount_qar numeric,method payment_method,expense_date date,reference text,status approval_status,created_by uuid,approved_by uuid,approved_at timestamptz,journal_entry_id uuid,receipt_url text);
grant select,insert,update,delete on expenses to authenticated;
insert into chart_of_accounts values
 ('20000000-0000-0000-0000-000000000001','1000','Cash','asset',true,false),
 ('20000000-0000-0000-0000-000000000002','1100','Bank','asset',true,false),
 ('20000000-0000-0000-0000-000000000003','5100','Admin','expense',true,false),
 ('20000000-0000-0000-0000-000000000004','5000','COGS','expense',true,false);
insert into expense_categories values
 ('30000000-0000-0000-0000-000000000001','admin','20000000-0000-0000-0000-000000000003',true),
 ('30000000-0000-0000-0000-000000000002','purchases',null,true);
insert into storage.objects values ('erp-expense-receipts','10000000-0000-0000-0000-000000000001/receipt.pdf');
insert into expenses(id,expense_number,description,amount,amount_qar,currency,exchange_rate,method,status,expense_date) values
 ('40000000-0000-0000-0000-000000000099','OLD','Historical',100,100,'QAR',1,'cash','approved',current_date);
