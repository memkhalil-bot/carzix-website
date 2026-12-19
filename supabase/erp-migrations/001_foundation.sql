-- ERP Foundation: extensions, enums, employees, roles, permissions
-- Target: new carzix-erp Supabase project (NEVER apply to production)

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ───────────────────────────────────────────────────────
-- ENUMS
-- ───────────────────────────────────────────────────────
CREATE TYPE employee_status      AS ENUM ('active','invited','suspended','terminated');
CREATE TYPE currency_code        AS ENUM ('QAR','USD','EUR','GBP');
CREATE TYPE approval_status      AS ENUM ('draft','pending','approved','rejected','cancelled');
CREATE TYPE document_status      AS ENUM ('draft','confirmed','cancelled','archived');
CREATE TYPE payment_method       AS ENUM ('cash','bank_transfer','cheque','pos','credit','other');
CREATE TYPE inventory_txn_type   AS ENUM ('purchase','sale','adjustment','return','transfer','opening_balance');
CREATE TYPE journal_entry_status AS ENUM ('draft','posted','reversed');
CREATE TYPE account_type         AS ENUM ('asset','liability','equity','revenue','expense');
CREATE TYPE request_status       AS ENUM ('new','contacted','quoted','closed');
CREATE TYPE permission_action    AS ENUM ('view','create','edit','delete','approve','export');

-- ───────────────────────────────────────────────────────
-- EMPLOYEES (extends auth.users)
-- ───────────────────────────────────────────────────────
CREATE TABLE employees (
  id               uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  auth_user_id     uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  employee_number  text UNIQUE NOT NULL,
  full_name        text NOT NULL,
  full_name_ar     text,
  email            text UNIQUE NOT NULL,
  phone            text,
  job_title        text,
  job_title_ar     text,
  department       text,
  status           employee_status NOT NULL DEFAULT 'invited',
  hire_date        date,
  invite_token     text,
  invite_expires   timestamptz,
  avatar_url       text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

-- ───────────────────────────────────────────────────────
-- ROLES
-- ───────────────────────────────────────────────────────
CREATE TABLE roles (
  id          uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  name        text UNIQUE NOT NULL,  -- 'owner','admin','finance','sales','warehouse','viewer'
  name_ar     text,
  description text,
  is_system   boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE employee_roles (
  employee_id  uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  role_id      uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  granted_by   uuid REFERENCES employees(id),
  granted_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (employee_id, role_id)
);

-- ───────────────────────────────────────────────────────
-- PERMISSIONS REGISTRY
-- ───────────────────────────────────────────────────────
CREATE TABLE permissions (
  id       uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  resource text NOT NULL,                -- 'products','inventory','sales',…
  action   permission_action NOT NULL,
  UNIQUE (resource, action)
);

CREATE TABLE role_permissions (
  role_id       uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- ───────────────────────────────────────────────────────
-- AUDIT LOG
-- ───────────────────────────────────────────────────────
CREATE TABLE audit_log (
  id           bigserial PRIMARY KEY,
  table_name   text NOT NULL,
  record_id    text NOT NULL,
  operation    text NOT NULL,  -- INSERT, UPDATE, DELETE
  old_data     jsonb,
  new_data     jsonb,
  changed_by   uuid,
  changed_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON audit_log (table_name, record_id);
CREATE INDEX ON audit_log (changed_at DESC);

-- Generic updated_at trigger function
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

CREATE TRIGGER employees_updated_at
  BEFORE UPDATE ON employees
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Generic audit trigger function
CREATE OR REPLACE FUNCTION audit_trigger()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO audit_log (table_name, record_id, operation, old_data, new_data, changed_by)
  VALUES (
    TG_TABLE_NAME,
    COALESCE(NEW.id::text, OLD.id::text),
    TG_OP,
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
    CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END,
    auth.uid()
  );
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- Enable RLS on all tables
ALTER TABLE employees      ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles          ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE permissions    ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log      ENABLE ROW LEVEL SECURITY;
