-- models/waitlist/rls.sql
-- Strict RLS for public.waitlist: backend service_role only; deny anon and authenticated clients.

ALTER TABLE public.waitlist ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.waitlist FROM anon, authenticated;

DROP POLICY IF EXISTS waitlist_deny_all_anon ON public.waitlist;
CREATE POLICY waitlist_deny_all_anon
    ON public.waitlist
    FOR ALL
    TO anon
    USING (false)
    WITH CHECK (false);

DROP POLICY IF EXISTS waitlist_deny_all_authenticated ON public.waitlist;
CREATE POLICY waitlist_deny_all_authenticated
    ON public.waitlist
    FOR ALL
    TO authenticated
    USING (false)
    WITH CHECK (false);
