-- models/facility_registrations/schema.sql
-- Stores pending/verified facility onboarding applications from /facility/register.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS public.facility_registrations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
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

CREATE INDEX IF NOT EXISTS facility_registrations_status_created_idx
    ON public.facility_registrations (status, created_at DESC);
