-- Synthetic schema and data, run only in a disposable PostgreSQL test service.
-- Matches names/types from the observed live simplified field-sales schema.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO authenticated,anon;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated,anon;
CREATE TYPE employee_status AS ENUM ('invited','active','suspended');
CREATE TABLE employees(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),auth_user_id uuid UNIQUE,
 employee_number text UNIQUE NOT NULL, full_name text NOT NULL, status employee_status NOT NULL);
CREATE TABLE roles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text UNIQUE NOT NULL,name_ar text,description text,is_system boolean DEFAULT false);
CREATE TABLE employee_roles(employee_id uuid REFERENCES employees(id),role_id uuid REFERENCES roles(id),PRIMARY KEY(employee_id,role_id));
CREATE TABLE territories(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text);
CREATE TABLE rep_territories(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),employee_id uuid REFERENCES employees(id),territory_id uuid REFERENCES territories(id));
CREATE TABLE customer_visits(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),employee_id uuid REFERENCES employees(id),customer_name text);
CREATE TABLE visit_photos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),visit_id uuid REFERENCES customer_visits(id),storage_path text);
CREATE TABLE competitor_records(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),employee_id uuid REFERENCES employees(id));
CREATE TABLE daily_closings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),employee_id uuid REFERENCES employees(id),total_sales numeric DEFAULT 0,status text DEFAULT 'draft');
CREATE TABLE rep_work_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),session_number text NOT NULL UNIQUE,employee_id uuid REFERENCES employees(id),start_time timestamptz DEFAULT now(),start_lat numeric(9,6),start_lng numeric(9,6),end_time timestamptz,status text DEFAULT 'active',created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
CREATE TABLE commission_records(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),employee_id uuid REFERENCES employees(id),commission_amount numeric DEFAULT 0);
CREATE TABLE rep_stock_custody(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),employee_id uuid REFERENCES employees(id),variant_id uuid,quantity_held numeric DEFAULT 0,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),UNIQUE(employee_id,variant_id));
CREATE TABLE rep_sales_targets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),employee_id uuid REFERENCES employees(id),target_amount numeric DEFAULT 0);
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON employees,employee_roles,roles TO authenticated;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['territories','rep_territories','customer_visits','visit_photos','competitor_records','daily_closings','rep_work_sessions','commission_records','rep_stock_custody','rep_sales_targets'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('GRANT ALL ON %I TO authenticated,anon',t);
 EXECUTE format('CREATE POLICY %I ON %I FOR ALL TO authenticated USING (true) WITH CHECK (true)',t||'_auth',t);
 END LOOP;
END $$;
INSERT INTO roles(name) VALUES('owner'),('viewer'),('admin');
INSERT INTO employees (id,auth_user_id,employee_number,full_name,status) VALUES
('00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','OWNER','Test Owner','active'),
('00000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','R1','Test Rep 1','active'),
('00000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000003','R2','Test Rep 2','active'),
('00000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004','VIEW','Test Viewer','active'),
('00000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000005','SUSP','Test Suspended','suspended');
INSERT INTO employee_roles(employee_id,role_id) SELECT '00000000-0000-0000-0000-000000000001',id FROM roles WHERE name='owner';
INSERT INTO employee_roles(employee_id,role_id) SELECT '00000000-0000-0000-0000-000000000004',id FROM roles WHERE name='viewer';
INSERT INTO rep_stock_custody(employee_id,variant_id,quantity_held) VALUES
('00000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001',5),
('00000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001',7);
INSERT INTO commission_records(employee_id,commission_amount) VALUES
('00000000-0000-0000-0000-000000000002',5),('00000000-0000-0000-0000-000000000003',7);
INSERT INTO customer_visits(id,employee_id,customer_name) VALUES
('30000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002','Synthetic A'),
('30000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000003','Synthetic B');
INSERT INTO visit_photos(visit_id,storage_path) VALUES
('30000000-0000-0000-0000-000000000002','a.jpg'),('30000000-0000-0000-0000-000000000003','b.jpg');
