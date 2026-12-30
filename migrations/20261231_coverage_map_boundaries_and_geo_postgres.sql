-- migrations/20261231_coverage_map_boundaries_and_geo_postgres.sql
-- Portable, idempotent migration for AWS RDS PostgreSQL (unite_dev / unite_staging / unite_prod)
-- AND Supabase PostgreSQL.
-- Adds missing coverage area columns, geographic hierarchy tables, and geographic_boundaries
-- for Bicol & Camarines Sur GeoJSON outlines, with least-privilege grants for unite_*_app.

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

-- ============================================================================
-- 1. Align public.organization_coverage_areas columns & indexes
-- ============================================================================
ALTER TABLE public.organization_coverage_areas
    ADD COLUMN IF NOT EXISTS province TEXT,
    ADD COLUMN IF NOT EXISTS municipality TEXT,
    ADD COLUMN IF NOT EXISTS barangay TEXT,
    ADD COLUMN IF NOT EXISTS normalized_area_key TEXT;

CREATE INDEX IF NOT EXISTS coverage_areas_psgc_code_idx
    ON public.organization_coverage_areas (org_id, psgc_code);

CREATE INDEX IF NOT EXISTS coverage_areas_normalized_key_idx
    ON public.organization_coverage_areas (org_id, normalized_area_key);

-- ============================================================================
-- 2. Geographic Hierarchy Tables (portable, no auth.uid() dependency)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.provinces (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    region TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT provinces_name_min_length CHECK (char_length(trim(name)) >= 2),
    CONSTRAINT provinces_code_min_length CHECK (char_length(trim(code)) >= 2),
    CONSTRAINT provinces_region_min_length CHECK (char_length(trim(region)) >= 2)
);

CREATE UNIQUE INDEX IF NOT EXISTS provinces_org_code_unique_idx
    ON public.provinces (org_id, lower(code))
    WHERE org_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS provinces_global_code_unique_idx
    ON public.provinces (lower(code))
    WHERE org_id IS NULL;

CREATE INDEX IF NOT EXISTS provinces_region_idx
    ON public.provinces (region);

DROP TRIGGER IF EXISTS trg_provinces_set_updated_at ON public.provinces;
CREATE TRIGGER trg_provinces_set_updated_at
BEFORE UPDATE ON public.provinces
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.districts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    province_id UUID NOT NULL REFERENCES public.provinces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT districts_name_min_length CHECK (char_length(trim(name)) >= 2),
    CONSTRAINT districts_code_min_length CHECK (char_length(trim(code)) >= 2)
);

CREATE UNIQUE INDEX IF NOT EXISTS districts_id_province_unique_idx
    ON public.districts (id, province_id);

CREATE UNIQUE INDEX IF NOT EXISTS districts_org_code_unique_idx
    ON public.districts (org_id, lower(code))
    WHERE org_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS districts_global_code_unique_idx
    ON public.districts (lower(code))
    WHERE org_id IS NULL;

CREATE INDEX IF NOT EXISTS districts_province_id_idx
    ON public.districts (province_id);

DROP TRIGGER IF EXISTS trg_districts_set_updated_at ON public.districts;
CREATE TRIGGER trg_districts_set_updated_at
BEFORE UPDATE ON public.districts
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.municipalities (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    district_id UUID NOT NULL,
    province_id UUID NOT NULL,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT municipalities_name_min_length CHECK (char_length(trim(name)) >= 2),
    CONSTRAINT municipalities_code_min_length CHECK (char_length(trim(code)) >= 2),
    CONSTRAINT municipalities_district_fk
        FOREIGN KEY (district_id, province_id)
        REFERENCES public.districts(id, province_id)
        ON DELETE CASCADE,
    CONSTRAINT municipalities_province_fk
        FOREIGN KEY (province_id)
        REFERENCES public.provinces(id)
        ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS municipalities_org_code_unique_idx
    ON public.municipalities (org_id, lower(code))
    WHERE org_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS municipalities_global_code_unique_idx
    ON public.municipalities (lower(code))
    WHERE org_id IS NULL;

CREATE INDEX IF NOT EXISTS municipalities_district_id_idx
    ON public.municipalities (district_id);

CREATE INDEX IF NOT EXISTS municipalities_province_id_idx
    ON public.municipalities (province_id);

DROP TRIGGER IF EXISTS trg_municipalities_set_updated_at ON public.municipalities;
CREATE TRIGGER trg_municipalities_set_updated_at
BEFORE UPDATE ON public.municipalities
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. Geographic Boundaries Reference Table (Bicol & Camarines Sur GeoJSON)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.geographic_boundaries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    boundary_key TEXT NOT NULL,
    psgc_code TEXT,
    psgc_code_9 TEXT,
    name TEXT NOT NULL,
    source_name TEXT,
    normalized_name TEXT NOT NULL,
    area_type TEXT NOT NULL DEFAULT 'municipality',
    province TEXT NOT NULL,
    region TEXT NOT NULL DEFAULT 'Bicol Region',
    resolution TEXT NOT NULL DEFAULT 'bicol',
    geometry JSONB NOT NULL,
    centroid_lng DOUBLE PRECISION,
    centroid_lat DOUBLE PRECISION,
    vertex_count INTEGER NOT NULL DEFAULT 0,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT geographic_boundaries_area_type_check
        CHECK (area_type IN ('city', 'municipality', 'barangay', 'district', 'province')),
    CONSTRAINT geographic_boundaries_resolution_check
        CHECK (resolution IN ('medres', 'bicol', 'custom')),
    CONSTRAINT geographic_boundaries_geometry_object_check
        CHECK (jsonb_typeof(geometry) = 'object')
);

CREATE UNIQUE INDEX IF NOT EXISTS geographic_boundaries_key_unique_idx
    ON public.geographic_boundaries (lower(boundary_key));

CREATE UNIQUE INDEX IF NOT EXISTS geographic_boundaries_psgc_unique_idx
    ON public.geographic_boundaries (psgc_code)
    WHERE psgc_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS geographic_boundaries_psgc9_idx
    ON public.geographic_boundaries (psgc_code_9)
    WHERE psgc_code_9 IS NOT NULL;

CREATE INDEX IF NOT EXISTS geographic_boundaries_normalized_name_idx
    ON public.geographic_boundaries (normalized_name);

CREATE INDEX IF NOT EXISTS geographic_boundaries_province_idx
    ON public.geographic_boundaries (lower(province), name);

DROP TRIGGER IF EXISTS trg_geographic_boundaries_set_updated_at ON public.geographic_boundaries;
CREATE TRIGGER trg_geographic_boundaries_set_updated_at
BEFORE UPDATE ON public.geographic_boundaries
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 4. Least-Privilege Grants for App Roles (AWS RDS unite_dev_app etc.)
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
