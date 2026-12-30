-- models/facility_registrations/rls.sql
-- Portable RLS for public.facility_registrations (runs safely on both Supabase and AWS RDS PostgreSQL).

ALTER TABLE public.facility_registrations ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE public.facility_registrations FROM anon;
        DROP POLICY IF EXISTS facility_registrations_deny_all_anon ON public.facility_registrations;
        CREATE POLICY facility_registrations_deny_all_anon
            ON public.facility_registrations
            FOR ALL
            TO anon
            USING (false)
            WITH CHECK (false);
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE public.facility_registrations FROM authenticated;
        DROP POLICY IF EXISTS facility_registrations_deny_all_authenticated ON public.facility_registrations;
        CREATE POLICY facility_registrations_deny_all_authenticated
            ON public.facility_registrations
            FOR ALL
            TO authenticated
            USING (false)
            WITH CHECK (false);
    END IF;
END
$$;
