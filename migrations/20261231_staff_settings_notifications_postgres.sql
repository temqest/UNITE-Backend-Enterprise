-- migrations/20261231_staff_settings_notifications_postgres.sql
-- Portable, idempotent PostgreSQL migration for Staff Management, User/Org Settings,
-- Notifications, Activity Logs, and Refresh Session indexes (AWS RDS unite_dev / staging / prod).
-- Run as master user (unite_postgre) inside the target database.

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

-- 1. Extend public.users with contact and avatar columns (safe/idempotent)
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS phone_number TEXT,
    ADD COLUMN IF NOT EXISTS profile_picture_path TEXT,
    ADD COLUMN IF NOT EXISTS profile_picture_url TEXT;

CREATE INDEX IF NOT EXISTS users_org_active_created_idx
    ON public.users (org_id, is_active, created_at DESC);

-- 2. Extend public.organization_settings with columns expected by settings service/UI
ALTER TABLE public.organization_settings
    ADD COLUMN IF NOT EXISTS id UUID DEFAULT uuid_generate_v4(),
    ADD COLUMN IF NOT EXISTS max_blood_bags_per_day INTEGER NOT NULL DEFAULT 100,
    ADD COLUMN IF NOT EXISTS config JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 3. Create public.user_settings table (missing from earlier portable AWS Postgres migrations)
CREATE TABLE IF NOT EXISTS public.user_settings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    enable_email_notifications BOOLEAN NOT NULL DEFAULT TRUE,
    enable_in_app_notifications BOOLEAN NOT NULL DEFAULT TRUE,
    enable_all_notifications BOOLEAN NOT NULL DEFAULT TRUE,
    preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT user_settings_preferences_is_object CHECK (jsonb_typeof(preferences) = 'object')
);

CREATE UNIQUE INDEX IF NOT EXISTS user_settings_user_id_unique_idx
    ON public.user_settings (user_id);

CREATE UNIQUE INDEX IF NOT EXISTS user_settings_org_user_unique_idx
    ON public.user_settings (org_id, user_id);

DROP TRIGGER IF EXISTS trg_user_settings_set_updated_at ON public.user_settings;
CREATE TRIGGER trg_user_settings_set_updated_at
BEFORE UPDATE ON public.user_settings
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- 4. Performance indexes for notifications (direct + org broadcast unread counts & lists)
CREATE INDEX IF NOT EXISTS notifications_org_user_unread_idx
    ON public.notifications (org_id, user_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS notifications_org_broadcast_idx
    ON public.notifications (org_id, created_at DESC)
    WHERE user_id IS NULL;

-- 5. Performance indexes for organization_activity_logs filtering
CREATE INDEX IF NOT EXISTS org_activity_logs_org_created_idx
    ON public.organization_activity_logs (org_id, created_at DESC);

CREATE INDEX IF NOT EXISTS org_activity_logs_org_action_created_idx
    ON public.organization_activity_logs (org_id, action, created_at DESC);

-- 6. Performance index for refresh session lookups & cleanup
CREATE INDEX IF NOT EXISTS app_refresh_sessions_user_active_idx
    ON public.app_refresh_sessions (user_id, revoked_at, expires_at DESC);

-- 7. Least-privilege grants for AWS RDS app roles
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
