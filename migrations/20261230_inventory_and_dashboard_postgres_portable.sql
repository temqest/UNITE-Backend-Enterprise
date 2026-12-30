-- migrations/20261230_inventory_and_dashboard_postgres_portable.sql
-- Portable, idempotent migration for AWS RDS PostgreSQL (unite_dev / unite_staging / unite_prod)
-- AND Supabase PostgreSQL.
-- Run ONCE in DBeaver as the master user (unite_postgre) inside unite_dev.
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
-- 1. Organization Coverage Areas (consumed by /dashboard Operations Pulse)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.organization_coverage_areas (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    area_name TEXT NOT NULL,
    area_type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    psgc_code TEXT,
    geometry JSONB,
    target_units INTEGER NOT NULL DEFAULT 0,
    target_donors INTEGER NOT NULL DEFAULT 0,
    collected_units INTEGER NOT NULL DEFAULT 0,
    donor_count INTEGER NOT NULL DEFAULT 0,
    successful_donations INTEGER NOT NULL DEFAULT 0,
    deferred_donors INTEGER NOT NULL DEFAULT 0,
    upcoming_events_count INTEGER NOT NULL DEFAULT 0,
    last_campaign_date DATE,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,

    CONSTRAINT coverage_area_type_check CHECK (area_type IN ('city', 'municipality', 'barangay', 'district', 'province')),
    CONSTRAINT coverage_status_check CHECK (status IN ('active', 'inactive', 'archived')),
    CONSTRAINT coverage_target_units_non_negative CHECK (target_units >= 0),
    CONSTRAINT coverage_target_donors_non_negative CHECK (target_donors >= 0),
    CONSTRAINT coverage_collected_units_non_negative CHECK (collected_units >= 0),
    CONSTRAINT coverage_donor_count_non_negative CHECK (donor_count >= 0),
    CONSTRAINT coverage_successful_donations_non_negative CHECK (successful_donations >= 0),
    CONSTRAINT coverage_deferred_donors_non_negative CHECK (deferred_donors >= 0),
    CONSTRAINT coverage_upcoming_events_count_non_negative CHECK (upcoming_events_count >= 0)
);

CREATE INDEX IF NOT EXISTS coverage_areas_org_id_idx
    ON public.organization_coverage_areas (org_id);

CREATE INDEX IF NOT EXISTS coverage_areas_org_status_idx
    ON public.organization_coverage_areas (org_id, status);

DROP TRIGGER IF EXISTS trg_coverage_areas_set_updated_at ON public.organization_coverage_areas;
CREATE TRIGGER trg_coverage_areas_set_updated_at
BEFORE UPDATE ON public.organization_coverage_areas
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 2. Plotting Calendars (FK prerequisite for public.events)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.plotting_calendars (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    allowed_dates JSONB NOT NULL DEFAULT '[]'::jsonb,
    allowed_time_slots JSONB NOT NULL DEFAULT '[]'::jsonb,
    allowed_event_types TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    max_events_per_date INTEGER,
    max_events_per_slot INTEGER,
    access_type TEXT NOT NULL DEFAULT 'organization_link',
    allowed_user_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    allowed_organization_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    share_token TEXT,
    public_access_code TEXT,
    expires_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'active',
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT plotting_calendars_title_min_length CHECK (char_length(trim(title)) >= 3),
    CONSTRAINT plotting_calendars_status_check CHECK (status IN ('active', 'closed', 'expired', 'archived'))
);

CREATE INDEX IF NOT EXISTS plotting_calendars_org_status_idx
    ON public.plotting_calendars (org_id, status);

DROP TRIGGER IF EXISTS trg_plotting_calendars_set_updated_at ON public.plotting_calendars;
CREATE TRIGGER trg_plotting_calendars_set_updated_at
BEFORE UPDATE ON public.plotting_calendars
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. Events (consumed by /dashboard Upcoming Drives, MiniCalendar & Operations)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    address TEXT,
    type TEXT NOT NULL DEFAULT 'blood_drive',
    event_date DATE NOT NULL,
    start_time TIME,
    end_time TIME,
    description TEXT,
    image_url TEXT,
    extra_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'draft',
    setup_status TEXT NOT NULL DEFAULT 'needs_details',
    setup_completed_at TIMESTAMPTZ,
    creation_method TEXT NOT NULL DEFAULT 'manual',
    plotting_calendar_id UUID REFERENCES public.plotting_calendars(id) ON DELETE SET NULL,
    hosting_organization TEXT,
    visibility TEXT NOT NULL DEFAULT 'internal',
    requested_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    approved_at TIMESTAMPTZ,
    rejected_at TIMESTAMPTZ,
    rescheduled_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    actual_collected_bags INTEGER,
    actual_donors INTEGER,
    wastage_units INTEGER,
    post_event_notes TEXT,
    post_event_attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_public BOOLEAN NOT NULL DEFAULT FALSE,
    coverage_area_id UUID REFERENCES public.organization_coverage_areas(id) ON DELETE SET NULL,
    coverage_area_psgc_code TEXT,
    coverage_area_boundary_id TEXT,
    coverage_area_name TEXT,
    coverage_area_province TEXT,
    coverage_area_municipality TEXT,
    coverage_area_barangay TEXT,
    coverage_area_normalized_key TEXT,
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    latitude NUMERIC(10, 8),
    longitude NUMERIC(11, 8),
    map_location_label TEXT,
    map_place_id TEXT,
    map_address TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT events_type_check CHECK (type IN ('blood_drive', 'training', 'advocacy', 'assembly')),
    CONSTRAINT events_status_check CHECK (status IN ('draft', 'plotted', 'needs_details', 'scheduled', 'published', 'ongoing', 'completed', 'cancelled')),
    CONSTRAINT events_setup_status_check CHECK (setup_status IN ('needs_details', 'pending_setup', 'complete')),
    CONSTRAINT events_creation_method_check CHECK (creation_method IN ('manual', 'plotting_calendar')),
    CONSTRAINT events_visibility_check CHECK (visibility IN ('internal', 'public')),
    CONSTRAINT events_title_min_length CHECK (char_length(trim(title)) >= 3)
);

CREATE INDEX IF NOT EXISTS events_org_event_date_idx
    ON public.events (org_id, event_date ASC, start_time ASC);

CREATE INDEX IF NOT EXISTS events_org_status_idx
    ON public.events (org_id, status);

CREATE INDEX IF NOT EXISTS events_public_upcoming_idx
    ON public.events (event_date ASC, start_time ASC)
    WHERE (is_public = TRUE OR visibility = 'public');

DROP TRIGGER IF EXISTS trg_events_set_updated_at ON public.events;
CREATE TRIGGER trg_events_set_updated_at
BEFORE UPDATE ON public.events
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 4. Blood Inventory Batches
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.blood_inventory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    blood_type TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 0,
    min_threshold INTEGER NOT NULL DEFAULT 50,
    expiry_date DATE NULL,
    location TEXT NULL,
    last_updated TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT blood_inventory_blood_type_check CHECK (blood_type IN ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-')),
    CONSTRAINT blood_inventory_quantity_non_negative CHECK (quantity >= 0),
    CONSTRAINT blood_inventory_threshold_non_negative CHECK (min_threshold >= 0),
    CONSTRAINT blood_inventory_location_not_blank CHECK (location IS NULL OR char_length(trim(location)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS blood_inventory_unique_batch_idx
    ON public.blood_inventory (
        org_id,
        blood_type,
        COALESCE(NULLIF(trim(location), ''), 'UNSPECIFIED'),
        COALESCE(expiry_date, DATE '9999-12-31')
    );

CREATE INDEX IF NOT EXISTS blood_inventory_org_blood_type_idx
    ON public.blood_inventory (org_id, blood_type);

CREATE INDEX IF NOT EXISTS blood_inventory_org_expiry_idx
    ON public.blood_inventory (org_id, expiry_date)
    WHERE expiry_date IS NOT NULL;

CREATE INDEX IF NOT EXISTS blood_inventory_org_updated_idx
    ON public.blood_inventory (org_id, updated_at DESC);

CREATE OR REPLACE FUNCTION public.touch_blood_inventory_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    NEW.last_updated = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_blood_inventory_touch_updated_at ON public.blood_inventory;
CREATE TRIGGER trg_blood_inventory_touch_updated_at
BEFORE UPDATE ON public.blood_inventory
FOR EACH ROW
EXECUTE FUNCTION public.touch_blood_inventory_updated_at();

-- ============================================================================
-- 5. Blood Inventory Transactions (Immutable Movement Ledger)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.blood_inventory_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    blood_type TEXT NOT NULL,
    transaction_type TEXT NOT NULL,
    direction TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    location TEXT NULL,
    expiry_date DATE NULL,
    notes TEXT NULL,
    reference_type TEXT NULL,
    reference_id UUID NULL,
    performed_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT blood_inventory_transactions_blood_type_check CHECK (blood_type IN ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-')),
    CONSTRAINT blood_inventory_transactions_type_check CHECK (transaction_type IN ('add_stock', 'usage', 'wastage', 'adjustment')),
    CONSTRAINT blood_inventory_transactions_direction_check CHECK (direction IN ('in', 'out')),
    CONSTRAINT blood_inventory_transactions_quantity_positive CHECK (quantity > 0),
    CONSTRAINT blood_inventory_transactions_location_not_blank CHECK (location IS NULL OR char_length(trim(location)) > 0)
);

CREATE INDEX IF NOT EXISTS blood_inventory_transactions_org_created_idx
    ON public.blood_inventory_transactions (org_id, created_at DESC);

CREATE INDEX IF NOT EXISTS blood_inventory_transactions_org_blood_type_idx
    ON public.blood_inventory_transactions (org_id, blood_type, created_at DESC);

CREATE INDEX IF NOT EXISTS blood_inventory_transactions_org_type_idx
    ON public.blood_inventory_transactions (org_id, transaction_type, created_at DESC);

-- ============================================================================
-- 6. Blood Inventory Safety Thresholds (Replaces frontend localStorage)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.blood_inventory_thresholds (
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    blood_type TEXT NOT NULL,
    min_threshold INTEGER NOT NULL,
    updated_by UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (org_id, blood_type),
    CONSTRAINT blood_inventory_thresholds_blood_type_check CHECK (blood_type IN ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-')),
    CONSTRAINT blood_inventory_thresholds_min_range CHECK (min_threshold >= 0 AND min_threshold <= 100000)
);

CREATE INDEX IF NOT EXISTS blood_inventory_thresholds_org_idx
    ON public.blood_inventory_thresholds (org_id);

DROP TRIGGER IF EXISTS trg_blood_inventory_thresholds_set_updated_at ON public.blood_inventory_thresholds;
CREATE TRIGGER trg_blood_inventory_thresholds_set_updated_at
BEFORE UPDATE ON public.blood_inventory_thresholds
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 7. Organization Activity Logs (Audit Trail for Inventory & Threshold Changes)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.organization_activity_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    actor_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    actor_name TEXT,
    actor_email TEXT,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    entity_label TEXT,
    description TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_org_activity_logs_org_created
    ON public.organization_activity_logs (org_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_org_activity_logs_action
    ON public.organization_activity_logs (org_id, action);

CREATE INDEX IF NOT EXISTS idx_org_activity_logs_entity_type
    ON public.organization_activity_logs (org_id, entity_type);

-- ============================================================================
-- 8. Least-Privilege Grants for App Roles (AWS RDS unite_dev_app etc.)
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
