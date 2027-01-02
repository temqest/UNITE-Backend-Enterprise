-- migrations/20270102_requisition_anti_abuse.sql
-- Portable, idempotent migration for Tier 1-3 blood requisition anti-abuse controls.

BEGIN;

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Extend public.blood_requisitions with anti-abuse, OTP, proof upload, and risk fields
ALTER TABLE public.blood_requisitions
    ADD COLUMN IF NOT EXISTS requester_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS requester_ip_hash TEXT,
    ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'unverified',
    ADD COLUMN IF NOT EXISTS otp_code_hash TEXT,
    ADD COLUMN IF NOT EXISTS otp_expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS otp_attempts INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS proof_document_key TEXT,
    ADD COLUMN IF NOT EXISTS proof_document_filename TEXT,
    ADD COLUMN IF NOT EXISTS proof_document_content_type TEXT,
    ADD COLUMN IF NOT EXISTS risk_score INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS risk_flags JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 2. Update status checks to allow 'pending_verification' for OTP-gated public requests
ALTER TABLE public.blood_requisitions DROP CONSTRAINT IF EXISTS blood_req_status_check;
ALTER TABLE public.blood_requisitions
    ADD CONSTRAINT blood_req_status_check CHECK (
        status IN (
            'pending_verification',
            'pending_review',
            'approved_reserved',
            'ready_for_release',
            'dispatched_fulfilled',
            'declined'
        )
    );

ALTER TABLE public.blood_requisition_timeline DROP CONSTRAINT IF EXISTS blood_req_timeline_status_check;
ALTER TABLE public.blood_requisition_timeline
    ADD CONSTRAINT blood_req_timeline_status_check CHECK (
        status IN (
            'pending_verification',
            'pending_review',
            'approved_reserved',
            'ready_for_release',
            'dispatched_fulfilled',
            'declined'
        )
    );

ALTER TABLE public.blood_requisitions DROP CONSTRAINT IF EXISTS blood_req_verification_status_check;
ALTER TABLE public.blood_requisitions
    ADD CONSTRAINT blood_req_verification_status_check CHECK (
        verification_status IN (
            'unverified',
            'pending_otp',
            'verified_otp',
            'verified_account',
            'staff_verified'
        )
    );

ALTER TABLE public.blood_requisitions DROP CONSTRAINT IF EXISTS blood_req_risk_score_check;
ALTER TABLE public.blood_requisitions
    ADD CONSTRAINT blood_req_risk_score_check CHECK (
        risk_score >= 0 AND risk_score <= 100
    );

CREATE INDEX IF NOT EXISTS blood_requisitions_dup_lookup_idx
    ON public.blood_requisitions (facility_id, blood_type, component, created_at DESC);

CREATE INDEX IF NOT EXISTS blood_requisitions_ip_hash_created_idx
    ON public.blood_requisitions (requester_ip_hash, created_at DESC)
    WHERE requester_ip_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS blood_requisitions_requester_user_created_idx
    ON public.blood_requisitions (requester_user_id, created_at DESC)
    WHERE requester_user_id IS NOT NULL;

-- 3. Staff-managed requisition blocklist (by phone, email, ip_hash, or user_id)
CREATE TABLE IF NOT EXISTS public.requisition_blocklist (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    block_type TEXT NOT NULL,
    block_value TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT requisition_blocklist_type_check CHECK (
        block_type IN ('phone', 'email', 'ip_hash', 'user_id')
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS requisition_blocklist_org_type_val_uidx
    ON public.requisition_blocklist (org_id, block_type, LOWER(block_value));

CREATE INDEX IF NOT EXISTS requisition_blocklist_lookup_idx
    ON public.requisition_blocklist (block_type, LOWER(block_value));

-- 4. Least-privilege grants
DO $$
DECLARE
    role_name TEXT;
BEGIN
    FOREACH role_name IN ARRAY ARRAY['unite_dev_app', 'unite_staging_app', 'unite_prod_app'] LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.requisition_blocklist TO %I', role_name);
        END IF;
    END LOOP;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'unite_readonly') THEN
        EXECUTE 'GRANT SELECT ON TABLE public.requisition_blocklist TO unite_readonly';
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE public.requisition_blocklist FROM anon;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE public.requisition_blocklist FROM authenticated;
    END IF;
END
$$;

COMMIT;
