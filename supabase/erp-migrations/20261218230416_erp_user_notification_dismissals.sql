CREATE TABLE IF NOT EXISTS public.erp_notification_dismissals (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 event_key text NOT NULL CHECK(length(event_key) BETWEEN 1 AND 180),
 dismissed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,event_key)
);
ALTER TABLE public.erp_notification_dismissals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.erp_notification_dismissals FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.erp_notification_dismissals TO authenticated;
CREATE POLICY own_dismissals_read ON public.erp_notification_dismissals FOR SELECT TO authenticated USING ((select auth.uid())=user_id);
CREATE POLICY own_dismissals_insert ON public.erp_notification_dismissals FOR INSERT TO authenticated WITH CHECK ((select auth.uid())=user_id);