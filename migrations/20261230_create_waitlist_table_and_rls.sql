-- migrations/20261230_create_waitlist_table_and_rls.sql
-- Formalizes public.waitlist with strict RLS (service_role only) and optional source tracking.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS public.waitlist (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'web_waitlist',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT waitlist_email_basic_format CHECK (position('@' IN email) > 1),
    CONSTRAINT waitlist_email_max_length CHECK (char_length(email) <= 254),
    CONSTRAINT waitlist_source_max_length CHECK (char_length(source) <= 64)
);

ALTER TABLE public.waitlist
    ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'web_waitlist';

-- Case-insensitive unique index prevents duplicate signups regardless of capitalization.
CREATE UNIQUE INDEX IF NOT EXISTS waitlist_email_lower_unique_idx
    ON public.waitlist (lower(email));

CREATE INDEX IF NOT EXISTS waitlist_created_at_idx
    ON public.waitlist (created_at DESC);

-- Security: Enable RLS and deny all direct access from anon/authenticated roles.
-- Only the backend using service_role may read or write waitlist records.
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
