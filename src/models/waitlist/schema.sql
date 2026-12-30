-- models/waitlist/schema.sql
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

CREATE UNIQUE INDEX IF NOT EXISTS waitlist_email_lower_unique_idx
    ON public.waitlist (lower(email));

CREATE INDEX IF NOT EXISTS waitlist_created_at_idx
    ON public.waitlist (created_at DESC);
