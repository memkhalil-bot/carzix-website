-- REVIEW CANDIDATE ONLY. Administrative control and exact field sales metrics.
BEGIN;
CREATE TABLE IF NOT EXISTS erp_field_private.commission_rate_audit(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), employee_id uuid NOT NULL REFERENCES public.employees(id),
 variant_id uuid NOT NULL REFERENCES public.product_variants(id),
 old_rate numeric(5,2), new_rate numeric(5,2) NOT NULL,
 changed_by uuid NOT NULL REFERENCES public.employees(id), changed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE erp_field_private.commission_rate_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON erp_field_private.commission_rate_audit FROM PUBLIC,anon,authenticated;
CREATE UNIQUE INDEX IF NOT EXISTS rep_verified_external_reference
 ON public.rep_invoice_postings(method,lower(btrim(payment_reference)))
 WHERE payment_id IS NOT NULL AND method IN ('pos','bank_transfer');
CREATE INDEX IF NOT EXISTS rep_invoice_postings_created ON public.rep_invoice_postings(created_at);
CREATE INDEX IF NOT EXISTS rep_invoice_postings_verified ON public.rep_invoice_postings(verified_at) WHERE verified_at IS NOT NULL;

CREATE OR REPLACE FUNCTION erp_field_private.set_product_commission(p_employee_id uuid,p_variant_id uuid,p_rate numeric,p_expected_rate numeric DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE a uuid; old_rate numeric;
BEGIN
 a:=erp_field_private.actor_id();
 IF a IS NULL OR NOT erp_field_private.has_role(ARRAY['owner']) THEN RAISE EXCEPTION 'Only owner can approve product commission' USING ERRCODE='42501'; END IF;
 IF p_rate IS NULL OR p_rate::text IN ('NaN','Infinity','-Infinity') OR p_rate<0 OR p_rate>100 OR p_rate<>round(p_rate,2) THEN
  RAISE EXCEPTION 'Rate must be between 0 and 100 with at most 2 decimals' USING ERRCODE='22023';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.employees e JOIN public.employee_roles r ON r.employee_id=e.id JOIN public.roles role_row ON role_row.id=r.role_id WHERE e.id=p_employee_id AND e.status='active' AND role_row.name='sales_rep')
 OR NOT EXISTS(SELECT 1 FROM public.product_variants WHERE id=p_variant_id AND is_active) THEN
  RAISE EXCEPTION 'Active representative and active product required' USING ERRCODE='22023';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_employee_id::text||':'||p_variant_id::text,1));
 SELECT rate_pct INTO old_rate FROM public.rep_product_commission_rates WHERE employee_id=p_employee_id AND variant_id=p_variant_id;
 IF old_rate IS DISTINCT FROM p_expected_rate THEN RAISE EXCEPTION 'Rate changed; refresh before saving' USING ERRCODE='22023'; END IF;
 IF old_rate IS NOT DISTINCT FROM p_rate THEN RETURN; END IF;
 INSERT INTO public.rep_product_commission_rates(employee_id,variant_id,rate_pct,approved_by)
 VALUES(p_employee_id,p_variant_id,p_rate,a)
 ON CONFLICT(employee_id,variant_id) DO UPDATE SET rate_pct=excluded.rate_pct,approved_by=excluded.approved_by,approved_at=now();
 INSERT INTO erp_field_private.commission_rate_audit(employee_id,variant_id,old_rate,new_rate,changed_by)
 VALUES(p_employee_id,p_variant_id,old_rate,p_rate,a);
END $$;
CREATE OR REPLACE FUNCTION erp_field_private.field_management(p_employee_id uuid DEFAULT NULL,p_offset integer DEFAULT 0,p_pending_only boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF erp_field_private.actor_id() IS NULL OR NOT erp_field_private.has_role(ARRAY['owner','admin']) THEN RAISE EXCEPTION 'Management access required' USING ERRCODE='42501'; END IF;
 IF p_offset IS NULL OR p_offset<0 OR p_offset>1000000 THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object(
 'can_set_rates',erp_field_private.has_role(ARRAY['owner']),
 'reps',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'name',e.full_name) ORDER BY e.full_name) FROM public.employees e
 WHERE e.status='active' AND EXISTS(SELECT 1 FROM public.employee_roles er JOIN public.roles r ON r.id=er.role_id WHERE er.employee_id=e.id AND r.name='sales_rep')),'[]'::jsonb),
 'rates',coalesce((SELECT jsonb_agg(jsonb_build_object('variant_id',c.variant_id,'sku',v.sku,'rate_pct',c.rate_pct) ORDER BY v.sku)
 FROM public.rep_product_commission_rates c JOIN public.product_variants v ON v.id=c.variant_id WHERE c.employee_id=p_employee_id),'[]'::jsonb),
 'count',(SELECT count(*) FROM public.rep_invoice_postings p WHERE (p_employee_id IS NULL OR p.employee_id=p_employee_id) AND (NOT p_pending_only OR p.payment_id IS NULL)),
 'collections',coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.created_at DESC,q.invoice_id) FROM
 (SELECT p.invoice_id,i.invoice_number,i.customer_name,e.full_name AS rep_name,p.total_amount,p.method,p.payment_reference,p.payment_id IS NOT NULL AS paid,p.created_at,p.verified_at
 FROM public.rep_invoice_postings p JOIN public.sales_invoices i ON i.id=p.invoice_id JOIN public.employees e ON e.id=p.employee_id
 WHERE (p_employee_id IS NULL OR p.employee_id=p_employee_id) AND (NOT p_pending_only OR p.payment_id IS NULL)
 ORDER BY p.created_at DESC,p.invoice_id LIMIT 50 OFFSET p_offset) q),'[]'::jsonb));
END $$;
CREATE OR REPLACE FUNCTION erp_field_private.field_sales_summary(p_own_only boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE a uuid; manager boolean; lo timestamptz; hi timestamptz; month_lo timestamptz; month_hi timestamptz; today date; rate numeric; total_value numeric; custody_value numeric;
BEGIN
 a:=erp_field_private.actor_id(); manager:=NOT coalesce(p_own_only,false) AND erp_field_private.has_role(ARRAY['owner','admin']);
 IF a IS NULL OR NOT (manager OR erp_field_private.has_role(ARRAY['sales_rep'])) THEN RAISE EXCEPTION 'Field sales access required' USING ERRCODE='42501'; END IF;
 today:=(now() AT TIME ZONE 'Asia/Qatar')::date;
 lo:=today::timestamp AT TIME ZONE 'Asia/Qatar'; hi:=(today+1)::timestamp AT TIME ZONE 'Asia/Qatar';
 month_lo:=date_trunc('month',today::timestamp) AT TIME ZONE 'Asia/Qatar';
 month_hi:=(date_trunc('month',today::timestamp)+interval '1 month') AT TIME ZONE 'Asia/Qatar';
 IF manager THEN
 SELECT usd_to_qar_rate INTO STRICT rate FROM public.company_settings WHERE singleton_guard;
 -- Unknown nonzero cost is not silently valued as zero.
 IF rate>0 AND NOT EXISTS(SELECT 1 FROM public.rep_stock_custody WHERE quantity_held<>0 AND average_cost_usd IS NULL)
 AND NOT EXISTS(SELECT 1 FROM public.inventory WHERE quantity_on_hand<>0 AND average_cost_usd IS NULL) THEN
 SELECT coalesce(sum(quantity_held*average_cost_usd),0)*rate INTO custody_value FROM public.rep_stock_custody;
 SELECT coalesce(sum(quantity_on_hand*average_cost_usd),0)*rate+custody_value INTO total_value FROM public.inventory;
 END IF;
 END IF;
 RETURN jsonb_build_object(
 'today_invoices',(SELECT count(*) FROM public.rep_invoice_postings p WHERE (manager OR p.employee_id=a) AND p.created_at>=lo AND p.created_at<hi),
 'today_sales',(SELECT coalesce(sum(total_amount),0) FROM public.rep_invoice_postings p WHERE (manager OR p.employee_id=a) AND p.created_at>=lo AND p.created_at<hi),
 'today_collections',(SELECT coalesce(sum(total_amount),0) FROM public.rep_invoice_postings p WHERE (manager OR p.employee_id=a) AND p.verified_at>=lo AND p.verified_at<hi),
 'pending_collections',(SELECT coalesce(sum(total_amount),0) FROM public.rep_invoice_postings p WHERE (manager OR p.employee_id=a) AND p.payment_id IS NULL),
 'pending_count',(SELECT count(*) FROM public.rep_invoice_postings p WHERE (manager OR p.employee_id=a) AND p.payment_id IS NULL),
 'month_sales',(SELECT coalesce(sum(total_amount),0) FROM public.rep_invoice_postings p WHERE (manager OR p.employee_id=a) AND p.created_at>=month_lo AND p.created_at<month_hi),
 'month_commission',(SELECT coalesce(sum(commission_amount),0) FROM public.rep_invoice_postings p WHERE (manager OR p.employee_id=a) AND p.created_at>=month_lo AND p.created_at<month_hi),
 'inventory_value_qar',total_value,'custody_value_qar',custody_value);
END $$;

-- Field journal records must not be edited through the legacy journal UI.
CREATE OR REPLACE FUNCTION erp_field_private.is_field_journal(p_entry_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT EXISTS(SELECT 1 FROM public.rep_invoice_postings p JOIN public.journal_entries j ON j.id=p_entry_id WHERE p.journal_entry_id=j.id OR (j.reference_type='sales_payment' AND p.payment_id=j.reference_id)) $$;
CREATE OR REPLACE FUNCTION erp_field_private.field_journal_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE k uuid;
BEGIN
 IF TG_TABLE_NAME='journal_entries' THEN k:=OLD.id;
 ELSIF TG_OP='INSERT' THEN k:=NEW.entry_id;
 ELSE k:=OLD.entry_id; END IF;
 IF erp_field_private.is_field_journal(k) THEN RAISE EXCEPTION 'Field journal requires dedicated reversal workflow' USING ERRCODE='42501'; END IF;
 IF TG_TABLE_NAME='journal_entry_lines' AND TG_OP='UPDATE' THEN
 IF erp_field_private.is_field_journal(NEW.entry_id) THEN RAISE EXCEPTION 'Field journal requires dedicated reversal workflow' USING ERRCODE='42501'; END IF; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION erp_field_private.is_field_journal(uuid),erp_field_private.field_journal_guard() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION erp_field_private.is_field_journal(uuid) TO authenticated;
DROP TRIGGER IF EXISTS field_journal_guard ON public.journal_entries;
CREATE TRIGGER field_journal_guard BEFORE UPDATE OR DELETE ON public.journal_entries FOR EACH ROW EXECUTE FUNCTION erp_field_private.field_journal_guard();
DROP TRIGGER IF EXISTS field_journal_guard ON public.journal_entry_lines;
CREATE TRIGGER field_journal_guard BEFORE INSERT OR UPDATE OR DELETE ON public.journal_entry_lines FOR EACH ROW EXECUTE FUNCTION erp_field_private.field_journal_guard();
REVOKE ALL ON FUNCTION erp_field_private.set_product_commission(uuid,uuid,numeric,numeric),erp_field_private.field_management(uuid,integer,boolean),erp_field_private.field_sales_summary(boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION erp_field_private.set_product_commission(uuid,uuid,numeric,numeric),erp_field_private.field_management(uuid,integer,boolean),erp_field_private.field_sales_summary(boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.set_rep_product_commission(p_employee_id uuid,p_variant_id uuid,p_rate numeric,p_expected_rate numeric DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT erp_field_private.set_product_commission(p_employee_id,p_variant_id,p_rate,p_expected_rate) $$;
CREATE OR REPLACE FUNCTION public.erp_field_management(p_employee_id uuid DEFAULT NULL,p_offset integer DEFAULT 0,p_pending_only boolean DEFAULT true)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT erp_field_private.field_management(p_employee_id,p_offset,p_pending_only) $$;
CREATE OR REPLACE FUNCTION public.erp_field_sales_summary(p_own_only boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT erp_field_private.field_sales_summary(p_own_only) $$;
REVOKE ALL ON FUNCTION public.set_rep_product_commission(uuid,uuid,numeric,numeric),public.erp_field_management(uuid,integer,boolean),public.erp_field_sales_summary(boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_rep_product_commission(uuid,uuid,numeric,numeric),public.erp_field_management(uuid,integer,boolean),public.erp_field_sales_summary(boolean) TO authenticated;
-- Existing posting capability remains false; no live writes are enabled by this candidate.
NOTIFY pgrst,'reload schema';
COMMIT;
