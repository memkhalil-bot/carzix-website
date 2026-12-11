-- Applied to the dedicated CARZIX ERP Supabase project after migration 026.
-- Supabase grants EXECUTE directly to anon, independently of PUBLIC.
DO $$ DECLARE f record; BEGIN FOR f IN SELECT n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS args FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prosecdef AND p.proname <> 'erp_has_permission' LOOP EXECUTE format('REVOKE EXECUTE ON FUNCTION %I.%I(%s) FROM PUBLIC, anon',f.nspname,f.proname,f.args); END LOOP; END $$;
