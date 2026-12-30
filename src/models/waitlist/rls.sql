-- models/waitlist/rls.sql
-- Portable RLS for public.waitlist (runs safely on both Supabase and AWS RDS PostgreSQL).

ALTER TABLE public.waitlist ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE public.waitlist FROM anon;
        DROP POLICY IF EXISTS waitlist_deny_all_anon ON public.waitlist;
        CREATE POLICY waitlist_deny_all_anon
            ON public.waitlist
            FOR ALL
            TO anon
            USING (false)
            WITH CHECK (false);
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE public.waitlist FROM authenticated;
        DROP POLICY IF EXISTS waitlist_deny_all_authenticated ON public.waitlist;
        CREATE POLICY waitlist_deny_all_authenticated
            ON public.waitlist
            FOR ALL
            TO authenticated
            USING (false)
            WITH CHECK (false);
    END IF;
END
$$;
