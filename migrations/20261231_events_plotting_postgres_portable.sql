-- migrations/20261231_events_plotting_postgres_portable.sql
-- Portable, idempotent migration for AWS RDS PostgreSQL (unite_dev / unite_staging / unite_prod)
-- AND standalone PostgreSQL (no Supabase auth.uid() / RLS dependencies).
-- Run as the master user (unite_postgre) inside unite_dev.
-- Safe to re-run multiple times.

BEGIN;

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. Organization Coverage Areas: ensure columns referenced by event linking
-- ============================================================================
ALTER TABLE public.organization_coverage_areas
    ADD COLUMN IF NOT EXISTS normalized_area_key TEXT,
    ADD COLUMN IF NOT EXISTS boundary_key TEXT,
    ADD COLUMN IF NOT EXISTS region TEXT,
    ADD COLUMN IF NOT EXISTS province TEXT,
    ADD COLUMN IF NOT EXISTS municipality_or_city TEXT,
    ADD COLUMN IF NOT EXISTS barangay TEXT;

CREATE INDEX IF NOT EXISTS coverage_areas_org_psgc_idx
    ON public.organization_coverage_areas (org_id, psgc_code)
    WHERE psgc_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS coverage_areas_org_normalized_key_idx
    ON public.organization_coverage_areas (org_id, normalized_area_key)
    WHERE normalized_area_key IS NOT NULL;

-- ============================================================================
-- 2. Plotting Calendars: align access_type, share_token, and public_access_code
-- ============================================================================
ALTER TABLE public.plotting_calendars
    ADD COLUMN IF NOT EXISTS public_access_code TEXT;

ALTER TABLE public.plotting_calendars
    DROP CONSTRAINT IF EXISTS plotting_calendars_access_type_check;

ALTER TABLE public.plotting_calendars
    ADD CONSTRAINT plotting_calendars_access_type_check
    CHECK (access_type IN ('org', 'users', 'organizations', 'share_token', 'organization_link'));

ALTER TABLE public.plotting_calendars
    DROP CONSTRAINT IF EXISTS plotting_calendars_allowed_dates_is_array,
    DROP CONSTRAINT IF EXISTS plotting_calendars_allowed_time_slots_is_array,
    DROP CONSTRAINT IF EXISTS plotting_calendars_limits_non_negative;

ALTER TABLE public.plotting_calendars
    ADD CONSTRAINT plotting_calendars_allowed_dates_is_array
        CHECK (jsonb_typeof(allowed_dates) = 'array'),
    ADD CONSTRAINT plotting_calendars_allowed_time_slots_is_array
        CHECK (jsonb_typeof(allowed_time_slots) = 'array'),
    ADD CONSTRAINT plotting_calendars_limits_non_negative
        CHECK (
            (max_events_per_date IS NULL OR max_events_per_date > 0)
            AND (max_events_per_slot IS NULL OR max_events_per_slot > 0)
        );

CREATE UNIQUE INDEX IF NOT EXISTS plotting_calendars_share_token_idx
    ON public.plotting_calendars (share_token)
    WHERE share_token IS NOT NULL;

CREATE INDEX IF NOT EXISTS plotting_calendars_expires_at_idx
    ON public.plotting_calendars (expires_at)
    WHERE expires_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS plotting_calendars_allowed_event_types_gin_idx
    ON public.plotting_calendars USING GIN (allowed_event_types);

-- ============================================================================
-- 3. Plotting Calendar Days (flexible & slot modes)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.plotting_calendar_days (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    plotting_calendar_id UUID NOT NULL REFERENCES public.plotting_calendars(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    availability_mode TEXT NOT NULL DEFAULT 'slots',
    flexible_starts_at TIME,
    flexible_ends_at TIME,
    max_events_for_day INTEGER,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT plotting_calendar_days_unique_date UNIQUE (plotting_calendar_id, date),
    CONSTRAINT plotting_calendar_days_status_check CHECK (status IN ('open', 'unavailable', 'fully_booked')),
    CONSTRAINT plotting_calendar_days_availability_mode_check CHECK (availability_mode IN ('flexible', 'slots')),
    CONSTRAINT plotting_calendar_days_capacity_positive CHECK (max_events_for_day IS NULL OR max_events_for_day > 0),
    CONSTRAINT plotting_calendar_days_flexible_window_check CHECK (
        (availability_mode = 'slots')
        OR (flexible_starts_at IS NULL AND flexible_ends_at IS NULL)
        OR (flexible_starts_at IS NOT NULL AND flexible_ends_at IS NOT NULL AND flexible_ends_at > flexible_starts_at)
    )
);

CREATE INDEX IF NOT EXISTS plotting_calendar_days_calendar_date_idx
    ON public.plotting_calendar_days (plotting_calendar_id, date);

CREATE INDEX IF NOT EXISTS plotting_calendar_days_status_idx
    ON public.plotting_calendar_days (plotting_calendar_id, status, date);

DROP TRIGGER IF EXISTS trg_plotting_calendar_days_set_updated_at ON public.plotting_calendar_days;
CREATE TRIGGER trg_plotting_calendar_days_set_updated_at
BEFORE UPDATE ON public.plotting_calendar_days
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 4. Plotting Calendar Time Slots
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.plotting_calendar_time_slots (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    plotting_calendar_day_id UUID NOT NULL REFERENCES public.plotting_calendar_days(id) ON DELETE CASCADE,
    starts_at TIME NOT NULL,
    ends_at TIME NOT NULL,
    label TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    max_events_for_slot INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT plotting_calendar_time_slots_unique_window UNIQUE (plotting_calendar_day_id, starts_at, ends_at),
    CONSTRAINT plotting_calendar_time_slots_status_check CHECK (status IN ('open', 'unavailable', 'fully_booked')),
    CONSTRAINT plotting_calendar_time_slots_capacity_positive CHECK (max_events_for_slot IS NULL OR max_events_for_slot > 0),
    CONSTRAINT plotting_calendar_time_slots_window_check CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS plotting_calendar_time_slots_day_status_idx
    ON public.plotting_calendar_time_slots (plotting_calendar_day_id, status, starts_at);

DROP TRIGGER IF EXISTS trg_plotting_calendar_time_slots_set_updated_at ON public.plotting_calendar_time_slots;
CREATE TRIGGER trg_plotting_calendar_time_slots_set_updated_at
BEFORE UPDATE ON public.plotting_calendar_time_slots
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 5. Event Staff Assignments
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.event_staff (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    assignment_role TEXT NOT NULL DEFAULT 'staff',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT event_staff_unique_assignment UNIQUE (event_id, user_id),
    CONSTRAINT event_staff_role_check CHECK (assignment_role IN ('lead', 'coordinator', 'staff', 'volunteer'))
);

CREATE INDEX IF NOT EXISTS event_staff_org_event_idx
    ON public.event_staff (org_id, event_id);

CREATE INDEX IF NOT EXISTS event_staff_org_user_idx
    ON public.event_staff (org_id, user_id);

DROP TRIGGER IF EXISTS trg_event_staff_set_updated_at ON public.event_staff;
CREATE TRIGGER trg_event_staff_set_updated_at
BEFORE UPDATE ON public.event_staff
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 6. Event Participants (supports donors + internal users + QR check-in)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.event_participants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    participant_type TEXT NOT NULL DEFAULT 'donor',
    participant_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    participant_donor_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'applied',
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    confirmed_at TIMESTAMPTZ,
    participated_at TIMESTAMPTZ,
    donated_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ,
    check_in_code TEXT,
    eligibility_snapshot JSONB,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT event_participants_type_check CHECK (participant_type IN ('user', 'donor')),
    CONSTRAINT event_participants_status_check CHECK (status IN ('applied', 'confirmed', 'participated', 'donated', 'no_show', 'cancelled')),
    CONSTRAINT event_participants_eligibility_snapshot_is_object CHECK (eligibility_snapshot IS NULL OR jsonb_typeof(eligibility_snapshot) = 'object')
);

CREATE INDEX IF NOT EXISTS event_participants_org_event_idx
    ON public.event_participants (org_id, event_id);

CREATE INDEX IF NOT EXISTS event_participants_user_idx
    ON public.event_participants (participant_user_id)
    WHERE participant_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS event_participants_donor_idx
    ON public.event_participants (participant_donor_id)
    WHERE participant_donor_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS event_participants_check_in_code_unique_idx
    ON public.event_participants (check_in_code)
    WHERE check_in_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS event_participants_active_event_idx
    ON public.event_participants (event_id)
    WHERE status <> 'cancelled';

DROP TRIGGER IF EXISTS trg_event_participants_set_updated_at ON public.event_participants;
CREATE TRIGGER trg_event_participants_set_updated_at
BEFORE UPDATE ON public.event_participants
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 7. Events Indexes & Status Transition Trigger
-- ============================================================================
CREATE INDEX IF NOT EXISTS events_visibility_status_date_idx
    ON public.events (visibility, status, event_date);

CREATE INDEX IF NOT EXISTS events_org_creation_method_date_idx
    ON public.events (org_id, creation_method, event_date);

CREATE INDEX IF NOT EXISTS events_plotting_calendar_id_idx
    ON public.events (plotting_calendar_id)
    WHERE plotting_calendar_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS events_coverage_area_id_idx
    ON public.events (coverage_area_id)
    WHERE coverage_area_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS events_org_requested_by_idx
    ON public.events (org_id, requested_by_user_id)
    WHERE requested_by_user_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.validate_event_status_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
        IF NOT (
            (OLD.status = 'draft' AND NEW.status IN ('draft', 'needs_details', 'scheduled', 'published', 'cancelled'))
            OR (OLD.status = 'plotted' AND NEW.status IN ('plotted', 'needs_details', 'scheduled', 'published', 'cancelled'))
            OR (OLD.status = 'needs_details' AND NEW.status IN ('needs_details', 'scheduled', 'published', 'cancelled'))
            OR (OLD.status = 'scheduled' AND NEW.status IN ('scheduled', 'needs_details', 'published', 'ongoing', 'completed', 'cancelled'))
            OR (OLD.status = 'published' AND NEW.status IN ('published', 'scheduled', 'ongoing', 'completed', 'cancelled'))
            OR (OLD.status = 'ongoing' AND NEW.status IN ('ongoing', 'completed', 'cancelled'))
            OR (OLD.status = 'completed' AND NEW.status = 'completed')
            OR (OLD.status = 'cancelled' AND NEW.status = 'cancelled')
        ) THEN
            RAISE EXCEPTION 'Invalid event status transition: % -> %', OLD.status, NEW.status;
        END IF;

        IF NEW.status = 'published' AND OLD.approved_at IS NULL THEN
            NEW.approved_at = NOW();
        ELSIF NEW.status = 'cancelled' AND OLD.rejected_at IS NULL THEN
            NEW.rejected_at = NOW();
        ELSIF NEW.status = 'completed' AND OLD.completed_at IS NULL THEN
            NEW.completed_at = NOW();
        END IF;
    END IF;

    IF NEW.visibility = 'public' THEN
        NEW.is_public = TRUE;
    ELSIF NEW.is_public = FALSE THEN
        NEW.visibility = 'internal';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_events_validate_status_transition ON public.events;
CREATE TRIGGER trg_events_validate_status_transition
BEFORE UPDATE ON public.events
FOR EACH ROW
EXECUTE FUNCTION public.validate_event_status_transition();

-- ============================================================================
-- 8. Organization Settings (for event scheduling validation rules)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.organization_settings (
    org_id UUID PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
    event_request_advance_days INTEGER NOT NULL DEFAULT 0,
    max_events_per_day INTEGER NOT NULL DEFAULT 10,
    allow_weekend_events BOOLEAN NOT NULL DEFAULT TRUE,
    prevent_double_booking_same_day BOOLEAN NOT NULL DEFAULT FALSE,
    banned_days_of_week INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
    banned_specific_dates TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_organization_settings_set_updated_at ON public.organization_settings;
CREATE TRIGGER trg_organization_settings_set_updated_at
BEFORE UPDATE ON public.organization_settings
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 9. Notifications & System Logs (portable versions for event audit trail)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
    created_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    data JSONB NOT NULL DEFAULT '{}'::jsonb,
    priority TEXT NOT NULL DEFAULT 'normal',
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS notifications_org_user_created_idx
    ON public.notifications (org_id, user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.system_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    category TEXT NOT NULL,
    action_type TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    notes TEXT,
    status TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS system_logs_org_entity_created_idx
    ON public.system_logs (org_id, entity_type, created_at DESC);

-- ============================================================================
-- 10. Least-Privilege Grants for App Roles (AWS RDS unite_dev_app etc.)
-- ============================================================================
DO $$
DECLARE
    role_name TEXT;
BEGIN
    FOREACH role_name IN ARRAY ARRAY['unite_dev_app', 'unite_staging_app', 'unite_prod_app'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
            EXECUTE format('GRANT USAGE ON SCHEMA public TO %I', role_name);
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', role_name);
            EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', role_name);
        END IF;
    END LOOP;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'unite_readonly') THEN
        EXECUTE 'GRANT USAGE ON SCHEMA public TO unite_readonly';
        EXECUTE 'GRANT SELECT ON ALL TABLES IN SCHEMA public TO unite_readonly';
    END IF;
END
$$;

COMMIT;
