-- models/facility_registrations/rls.sql
-- Strict RLS: backend service_role only; deny anon and authenticated clients.

ALTER TABLE public.facility_registrations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.facility_registrations FROM anon, authenticated;

DROP POLICY IF EXISTS facility_registrations_deny_all_anon ON public.facility_registrations;
CREATE POLICY facility_registrations_deny_all_anon
    ON public.facility_registrations
    FOR ALL
    TO anon
    USING (false)
    WITH CHECK (false);

DROP POLICY IF EXISTS facility_registrations_deny_all_authenticated ON public.facility_registrations;
CREATE POLICY facility_registrations_deny_all_authenticated
    ON public.facility_registrations
    FOR ALL
    TO authenticated
    USING (false)
    WITH CHECK (false);
