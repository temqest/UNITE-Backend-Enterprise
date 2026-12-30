-- =============================================================================
-- Migration: 20261231_align_donor_portal_postgres.sql
-- Purpose: Align public.donor_profiles and public.event_participants with the
--          UNITE Donor Dashboard & Portal source-of-truth requirements.
-- Target:  AWS RDS PostgreSQL / unite_dev (idempotent, least-privilege safe).
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. public.donor_profiles columns for Digital Donor ID, profile & preferences
-- ---------------------------------------------------------------------------
ALTER TABLE public.donor_profiles
  ADD COLUMN IF NOT EXISTS donor_code text,
  ADD COLUMN IF NOT EXISTS weight_kg integer,
  ADD COLUMN IF NOT EXISTS date_of_birth date,
  ADD COLUMN IF NOT EXISTS last_donation_date date,
  ADD COLUMN IF NOT EXISTS emergency_contact jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS notification_preferences jsonb NOT NULL DEFAULT '{"urgentBloodTypeAppeals":true,"nearbyDriveAlerts":true,"eligibilityReadyReminder":true,"smsChannel":false,"emailChannel":true}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'donor_profiles_weight_kg_check'
      AND conrelid = 'public.donor_profiles'::regclass
  ) THEN
    ALTER TABLE public.donor_profiles
      ADD CONSTRAINT donor_profiles_weight_kg_check
      CHECK (weight_kg IS NULL OR (weight_kg >= 30 AND weight_kg <= 220));
  END IF;
END
$$;

-- Backfill deterministic donor_code for any existing rows missing one
UPDATE public.donor_profiles
SET donor_code = 'UNT-DNR-' || EXTRACT(YEAR FROM COALESCE(created_at, now()))::integer || '-' || UPPER(SUBSTRING(REPLACE(user_id::text, '-', '') FROM 1 FOR 6))
WHERE donor_code IS NULL OR btrim(donor_code) = '';

CREATE UNIQUE INDEX IF NOT EXISTS donor_profiles_donor_code_unique_idx
  ON public.donor_profiles (donor_code)
  WHERE donor_code IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. public.event_participants columns for donation ledger & certificates
-- ---------------------------------------------------------------------------
ALTER TABLE public.event_participants
  ADD COLUMN IF NOT EXISTS bags_donated integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS component text NOT NULL DEFAULT 'Whole Blood',
  ADD COLUMN IF NOT EXISTS volume_ml integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS certificate_number text,
  ADD COLUMN IF NOT EXISTS certificate_url text,
  ADD COLUMN IF NOT EXISTS hemoglobin_gdl text,
  ADD COLUMN IF NOT EXISTS blood_pressure text,
  ADD COLUMN IF NOT EXISTS phlebotomist text,
  ADD COLUMN IF NOT EXISTS deferral_reason text,
  ADD COLUMN IF NOT EXISTS next_suggested_date date,
  ADD COLUMN IF NOT EXISTS is_emergency_appeal boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'event_participants_bags_donated_check'
      AND conrelid = 'public.event_participants'::regclass
  ) THEN
    ALTER TABLE public.event_participants
      ADD CONSTRAINT event_participants_bags_donated_check
      CHECK (bags_donated >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'event_participants_volume_ml_check'
      AND conrelid = 'public.event_participants'::regclass
  ) THEN
    ALTER TABLE public.event_participants
      ADD CONSTRAINT event_participants_volume_ml_check
      CHECK (volume_ml >= 0);
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS event_participants_certificate_number_unique_idx
  ON public.event_participants (certificate_number)
  WHERE certificate_number IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS event_participants_donor_event_unique_idx
  ON public.event_participants (event_id, participant_donor_id)
  WHERE participant_type = 'donor' AND participant_donor_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS event_participants_donor_status_idx
  ON public.event_participants (participant_donor_id, status, donated_at DESC)
  WHERE participant_type = 'donor' AND participant_donor_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 3. Least-privilege grants for unite_dev_app (if role exists)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'unite_dev_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.donor_profiles TO unite_dev_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.event_participants TO unite_dev_app;
    GRANT SELECT ON TABLE public.events TO unite_dev_app;
  END IF;
END
$$;

COMMIT;
