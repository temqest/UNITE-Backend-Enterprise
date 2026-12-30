-- migrations/20261230_aws_postgres_core_bootstrap.sql
-- Portable, idempotent bootstrap migration for standalone AWS RDS PostgreSQL (unite_dev / unite_staging / unite_prod).
-- Run this ONCE as the master user (unite_postgre) inside each database.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- 1. Organizations (tenants)
CREATE TABLE IF NOT EXISTS public.organizations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    contact_email TEXT,
    contact_phone TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT organizations_name_min_length CHECK (char_length(trim(name)) >= 2),
    CONSTRAINT organizations_code_format CHECK (code ~ '^[A-Z0-9_\-]{3,32}$'),
    CONSTRAINT organizations_metadata_is_object CHECK (jsonb_typeof(metadata) = 'object')
);

CREATE UNIQUE INDEX IF NOT EXISTS organizations_code_unique_idx
    ON public.organizations (lower(code));

-- Seed default public donor organization (idempotent)
INSERT INTO public.organizations (name, code, contact_email, is_active, metadata)
VALUES ('UNITE Public Donors', 'UNITE_PUBLIC', 'donors@unite.local', true, '{"system_default": true}'::jsonb)
ON CONFLICT DO NOTHING;

-- 2. Users (supports both Supabase Auth and standalone AWS RDS local_jwt auth)
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    auth_id UUID UNIQUE,
    org_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    email TEXT NOT NULL,
    password_hash TEXT,
    first_name TEXT NOT NULL DEFAULT '',
    last_name TEXT NOT NULL DEFAULT '',
    role JSONB NOT NULL DEFAULT '{"type": "donor", "permissions": []}'::jsonb,
    geographic_area JSONB,
    is_active BOOLEAN NOT NULL DEFAULT true,
    force_password_change BOOLEAN NOT NULL DEFAULT false,
    email_verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT users_email_basic_format CHECK (position('@' IN email) > 1)
);

ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS password_hash TEXT,
    ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS force_password_change BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_unique_idx
    ON public.users (lower(email));

-- 3. Donor Profiles
CREATE TABLE IF NOT EXISTS public.donor_profiles (
    user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    blood_type TEXT,
    phone_number TEXT,
    province TEXT,
    city TEXT,
    health_info JSONB NOT NULL DEFAULT '{}'::jsonb,
    total_donations INTEGER NOT NULL DEFAULT 0,
    total_bags_donated INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Email Verification Codes (OTP audit trail — works for both silent_approve and otp modes)
CREATE TABLE IF NOT EXISTS public.email_verification_codes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    auth_user_id UUID NOT NULL,
    email TEXT NOT NULL,
    code TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    is_used BOOLEAN NOT NULL DEFAULT false,
    verification_mode TEXT NOT NULL DEFAULT 'otp',
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS email_verification_codes_email_idx
    ON public.email_verification_codes (lower(email), created_at DESC);

-- 5. Refresh Sessions (opaque SHA-256 hashed refresh tokens for HttpOnly cookies)
CREATE TABLE IF NOT EXISTS public.app_refresh_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    user_agent TEXT,
    ip_address TEXT,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    revoked_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS app_refresh_sessions_user_idx
    ON public.app_refresh_sessions (user_id, revoked_at);

-- 6. Waitlist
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

-- 7. Facility Registrations
CREATE TABLE IF NOT EXISTS public.facility_registrations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    auth_user_id UUID UNIQUE,
    organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    facility_name TEXT NOT NULL,
    facility_type TEXT NOT NULL,
    representative_name TEXT NOT NULL,
    contact_email TEXT NOT NULL,
    license_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending_verification',
    reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    rejection_reason TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT facility_registrations_name_len CHECK (char_length(trim(facility_name)) BETWEEN 2 AND 160),
    CONSTRAINT facility_registrations_type_check CHECK (facility_type IN ('Hospital', 'Blood Center', 'Clinic')),
    CONSTRAINT facility_registrations_rep_len CHECK (char_length(trim(representative_name)) BETWEEN 2 AND 120),
    CONSTRAINT facility_registrations_email_format CHECK (position('@' IN contact_email) > 1 AND char_length(contact_email) <= 254),
    CONSTRAINT facility_registrations_license_len CHECK (char_length(trim(license_id)) BETWEEN 3 AND 64),
    CONSTRAINT facility_registrations_status_check CHECK (status IN ('pending_verification', 'approved', 'rejected')),
    CONSTRAINT facility_registrations_metadata_is_object CHECK (jsonb_typeof(metadata) = 'object')
);

CREATE UNIQUE INDEX IF NOT EXISTS facility_registrations_active_email_unique_idx
    ON public.facility_registrations (lower(contact_email))
    WHERE status IN ('pending_verification', 'approved');

CREATE UNIQUE INDEX IF NOT EXISTS facility_registrations_active_license_unique_idx
    ON public.facility_registrations (upper(license_id))
    WHERE status IN ('pending_verification', 'approved');

-- Grant least-privilege row access to app role(s) when present
DO $$
DECLARE
    role_name TEXT;
BEGIN
    FOREACH role_name IN ARRAY ARRAY['unite_dev_app', 'unite_staging_app', 'unite_prod_app'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
            EXECUTE format('GRANT USAGE ON SCHEMA public TO %I', role_name);
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', role_name);
        END IF;
    END LOOP;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'unite_readonly') THEN
        EXECUTE 'GRANT USAGE ON SCHEMA public TO unite_readonly';
        EXECUTE 'GRANT SELECT ON ALL TABLES IN SCHEMA public TO unite_readonly';
    END IF;
END
$$;
