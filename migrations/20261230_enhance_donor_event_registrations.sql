-- migrations/20261230_enhance_donor_event_registrations.sql
-- Adds verifiable QR check-in codes, pre-donation eligibility self-check snapshot,
-- cancellation support, and public blood drive query performance indexes.

ALTER TABLE public.event_participants
    ADD COLUMN IF NOT EXISTS check_in_code TEXT,
    ADD COLUMN IF NOT EXISTS eligibility_snapshot JSONB,
    ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;

-- Ensure eligibility_snapshot is a JSON object when present.
ALTER TABLE public.event_participants
    DROP CONSTRAINT IF EXISTS event_participants_eligibility_snapshot_is_object;

ALTER TABLE public.event_participants
    ADD CONSTRAINT event_participants_eligibility_snapshot_is_object
    CHECK (eligibility_snapshot IS NULL OR jsonb_typeof(eligibility_snapshot) = 'object');

-- Allow 'cancelled' status so donors can release reserved slots while keeping audit history.
ALTER TABLE public.event_participants
    DROP CONSTRAINT IF EXISTS event_participants_status_check;

ALTER TABLE public.event_participants
    ADD CONSTRAINT event_participants_status_check
    CHECK (status IN ('applied', 'confirmed', 'participated', 'donated', 'no_show', 'cancelled'));

-- Unique index on verifiable QR check-in codes.
CREATE UNIQUE INDEX IF NOT EXISTS event_participants_check_in_code_unique_idx
    ON public.event_participants (check_in_code)
    WHERE check_in_code IS NOT NULL;

-- Partial index for fast active participant count queries per event.
CREATE INDEX IF NOT EXISTS event_participants_active_event_idx
    ON public.event_participants (event_id)
    WHERE status <> 'cancelled';

-- Composite index for public upcoming blood drives (/donor/events).
CREATE INDEX IF NOT EXISTS events_public_upcoming_drives_idx
    ON public.events (status, setup_status, event_date, start_time)
    WHERE (visibility = 'public' OR is_public = true);
