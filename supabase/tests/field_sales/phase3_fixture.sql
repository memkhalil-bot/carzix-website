-- Synthetic accounting tables modeled on read-only production metadata.
CREATE TYPE currency_code AS ENUM ('QAR','USD');
CREATE TYPE document_status AS ENUM ('draft','confirmed','cancelled','archived');
CREATE TYPE journal_entry_status AS ENUM ('draft','posted','reversed');
CREATE TYPE payment_method AS ENUM ('cash','bank_transfer','cheque','pos','credit','other');
CREATE TABLE price_tiers(id uuid PRIMARY KEY,is_active boolean,is_default boolean);
CREATE TABLE customers(id uuid PRIMARY KEY,name text,is_active boolean,price_tier_id uuid REFERENCES price_tiers(id));
CREATE TABLE variant_prices(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),variant_id uuid REFERENCES product_variants(id),price_tier_id uuid REFERENCES price_tiers(id),unit_price numeric,is_approved boolean,currency currency_code,effective_from date,effective_to date,UNIQUE(variant_id,price_tier_id,effective_from));
CREATE TABLE company_settings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),singleton_guard boolean UNIQUE,base_currency currency_code,usd_to_qar_rate numeric,default_vat_rate numeric);
CREATE TABLE chart_of_accounts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),code text UNIQUE,account_type text,is_active boolean);
CREATE TABLE sales_invoices(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),invoice_number text UNIQUE,customer_id uuid REFERENCES customers(id),customer_name text,status document_status,currency currency_code,exchange_rate numeric,subtotal numeric,discount_amount numeric,vat_amount numeric,total_amount numeric,amount_paid numeric DEFAULT 0,amount_due numeric GENERATED ALWAYS AS(total_amount-amount_paid) STORED,issue_date date,due_date date,notes text,created_by uuid,confirmed_by uuid,confirmed_at timestamptz);
CREATE TABLE sales_invoice_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),invoice_id uuid REFERENCES sales_invoices(id),variant_id uuid REFERENCES product_variants(id),description text NOT NULL,quantity numeric CHECK(quantity>0),unit_price numeric,discount_pct numeric,line_total numeric);
CREATE TABLE sales_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),idempotency_key text UNIQUE,invoice_id uuid REFERENCES sales_invoices(id),amount numeric CHECK(amount>0),currency currency_code,method payment_method,payment_date date,reference text,posted_by uuid);
CREATE TABLE journal_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),entry_number text UNIQUE,entry_date date,description text,reference_type text,reference_id uuid,status journal_entry_status,total_debit numeric DEFAULT 0,total_credit numeric DEFAULT 0,posted_by uuid,posted_at timestamptz,CHECK(status='draft' OR total_debit=total_credit));
CREATE TABLE journal_entry_lines(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),entry_id uuid REFERENCES journal_entries(id),account_id uuid REFERENCES chart_of_accounts(id),debit_amount numeric CHECK(debit_amount>=0),credit_amount numeric CHECK(credit_amount>=0),CHECK(NOT(debit_amount>0 AND credit_amount>0)));
ALTER TABLE commission_records ADD COLUMN period_month date,ADD COLUMN source text;
CREATE FUNCTION enforce_journal_balance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d numeric; c numeric; BEGIN IF NEW.status='posted' AND OLD.status<>'posted' THEN SELECT sum(debit_amount),sum(credit_amount) INTO d,c FROM journal_entry_lines WHERE entry_id=NEW.id; IF coalesce(d,0)<>coalesce(c,0) THEN RAISE EXCEPTION 'Unbalanced'; END IF; NEW.total_debit:=coalesce(d,0);NEW.total_credit:=coalesce(c,0); END IF; RETURN NEW; END $$;
CREATE TRIGGER journal_balance BEFORE UPDATE ON journal_entries FOR EACH ROW EXECUTE FUNCTION enforce_journal_balance();
CREATE FUNCTION sales_invoice_financial_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.amount_paid<>OLD.amount_paid AND current_setting('app.bypass_financial_guard',true) IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Guard'; END IF; RETURN NEW; END $$;
CREATE TRIGGER sales_balance BEFORE UPDATE ON sales_invoices FOR EACH ROW EXECUTE FUNCTION sales_invoice_financial_guard();
INSERT INTO chart_of_accounts(code,account_type,is_active) VALUES('1000','asset',true),('1100','asset',true),('1200','asset',true),('1300','asset',true),('4000','revenue',true),('5000','expense',true);
INSERT INTO company_settings(singleton_guard,base_currency,usd_to_qar_rate,default_vat_rate) VALUES(true,'QAR',3.64,0);
INSERT INTO price_tiers VALUES('50000000-0000-0000-0000-000000000001',true,true);
INSERT INTO customers VALUES('60000000-0000-0000-0000-000000000001','Synthetic Customer',true,NULL);
INSERT INTO variant_prices(variant_id,price_tier_id,unit_price,is_approved,currency,effective_from) VALUES('20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001',25,true,'QAR','2020-01-01');
GRANT SELECT,INSERT,UPDATE,DELETE ON sales_invoices,sales_invoice_items,sales_payments TO authenticated;

-- Reproduce the deployed audit trigger's unqualified table reference.
CREATE TABLE public.audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),table_name text,record_id text,operation text,old_data jsonb,new_data jsonb,changed_by uuid,changed_at timestamptz DEFAULT now());
CREATE FUNCTION public.audit_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN INSERT INTO audit_log(table_name,record_id,operation,old_data,new_data,changed_by) VALUES(TG_TABLE_NAME,coalesce(NEW.id::text,OLD.id::text),TG_OP,CASE WHEN TG_OP='INSERT' THEN NULL ELSE to_jsonb(OLD) END,CASE WHEN TG_OP='DELETE' THEN NULL ELSE to_jsonb(NEW) END,auth.uid()); RETURN coalesce(NEW,OLD); END $$;
CREATE TRIGGER sales_invoices_audit AFTER INSERT OR UPDATE OR DELETE ON sales_invoices FOR EACH ROW EXECUTE FUNCTION audit_trigger();
CREATE TRIGGER sales_payments_audit AFTER INSERT ON sales_payments FOR EACH ROW EXECUTE FUNCTION audit_trigger();
CREATE TRIGGER customers_audit AFTER INSERT OR UPDATE OR DELETE ON customers FOR EACH ROW EXECUTE FUNCTION audit_trigger();
