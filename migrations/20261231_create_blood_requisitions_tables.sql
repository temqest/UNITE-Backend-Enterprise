-- migrations/20261231_create_blood_requisitions_tables.sql
-- Portable, idempotent migration for AWS RDS PostgreSQL and Supabase PostgreSQL.
-- Run ONCE in DBeaver as the master user (unite_postgre) inside unite_dev.

BEGIN;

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

CREATE TABLE IF NOT EXISTS public.blood_requisitions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    reference_code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending_review',
    urgency TEXT NOT NULL DEFAULT 'urgent',
    requester_category TEXT NOT NULL DEFAULT 'public',
    source TEXT NOT NULL DEFAULT 'public_portal',
    blood_type TEXT NOT NULL,
    component TEXT NOT NULL DEFAULT 'PRBC',
    units_requested INTEGER NOT NULL,
    dispatched_blood_type TEXT,
    dispatched_units INTEGER,
    inventory_deducted BOOLEAN NOT NULL DEFAULT FALSE,
    facility_id TEXT NOT NULL,
    facility_name TEXT NOT NULL,
    patient_name TEXT NOT NULL,
    patient_age_sex TEXT,
    ward_or_department TEXT NOT NULL,
    hospital_or_facility_name TEXT,
    clinical_indication TEXT NOT NULL,
    doctor_order_ref TEXT,
    attending_physician TEXT,
    requester_name TEXT NOT NULL,
    requester_role_or_relation TEXT NOT NULL,
    contact_phone TEXT NOT NULL,
    contact_email TEXT,
    assigned_staff_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    assigned_staff_name TEXT,
    storage_location TEXT,
    release_instructions TEXT,
    decline_reason TEXT,
    payment_method TEXT DEFAULT 'onsite',
    payment_status TEXT DEFAULT 'pay_onsite',
    processing_fee_total INTEGER,
    payment_ref TEXT,
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT blood_req_status_check CHECK (
        status IN ('pending_review', 'approved_reserved', 'ready_for_release', 'dispatched_fulfilled', 'declined')
    ),
    CONSTRAINT blood_req_urgency_check CHECK (
        urgency IN ('stat', 'urgent', 'routine')
    ),
    CONSTRAINT blood_req_category_check CHECK (
        requester_category IN ('hospital', 'public')
    ),
    CONSTRAINT blood_req_source_check CHECK (
        source IN ('public_portal', 'staff_internal')
    ),
    CONSTRAINT blood_req_blood_type_check CHECK (
        blood_type IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')
    ),
    CONSTRAINT blood_req_dispatched_blood_type_check CHECK (
        dispatched_blood_type IS NULL OR dispatched_blood_type IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')
    ),
    CONSTRAINT blood_req_component_check CHECK (
        component IN ('Whole Blood', 'PRBC', 'Platelets', 'FFP')
    ),
    CONSTRAINT blood_req_units_range_check CHECK (
        units_requested >= 1 AND units_requested <= 20
    ),
    CONSTRAINT blood_req_dispatched_units_check CHECK (
        dispatched_units IS NULL OR (dispatched_units >= 1 AND dispatched_units <= 20)
    ),
    CONSTRAINT blood_req_payment_method_check CHECK (
        payment_method IS NULL OR payment_method IN ('gcash', 'maya', 'qrph', 'onsite')
    ),
    CONSTRAINT blood_req_payment_status_check CHECK (
        payment_status IS NULL OR payment_status IN ('paid_online', 'pay_onsite')
    )
);

CREATE INDEX IF NOT EXISTS blood_requisitions_org_status_created_idx
    ON public.blood_requisitions (org_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS blood_requisitions_org_urgency_created_idx
    ON public.blood_requisitions (org_id, urgency, created_at DESC);

CREATE INDEX IF NOT EXISTS blood_requisitions_reference_code_idx
    ON public.blood_requisitions (UPPER(reference_code));

DROP TRIGGER IF EXISTS trg_blood_requisitions_set_updated_at ON public.blood_requisitions;
CREATE TRIGGER trg_blood_requisitions_set_updated_at
BEFORE UPDATE ON public.blood_requisitions
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.blood_requisition_timeline (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    requisition_id UUID NOT NULL REFERENCES public.blood_requisitions(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    label TEXT NOT NULL,
    actor TEXT NOT NULL,
    actor_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT blood_req_timeline_status_check CHECK (
        status IN ('pending_review', 'approved_reserved', 'ready_for_release', 'dispatched_fulfilled', 'declined')
    )
);

CREATE INDEX IF NOT EXISTS blood_requisition_timeline_req_created_idx
    ON public.blood_requisition_timeline (requisition_id, created_at ASC);

-- Least-Privilege Grants for App Roles (AWS RDS unite_dev_app etc.)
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

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE public.blood_requisitions FROM anon;
        REVOKE ALL ON TABLE public.blood_requisition_timeline FROM anon;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE public.blood_requisitions FROM authenticated;
        REVOKE ALL ON TABLE public.blood_requisition_timeline FROM authenticated;
    END IF;
END
$$;

COMMIT;
