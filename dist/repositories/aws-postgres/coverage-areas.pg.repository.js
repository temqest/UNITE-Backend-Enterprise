"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PostgresCoverageAreasRepository = void 0;
const pg_client_1 = require("../../lib/postgres/pg.client");
const geo_1 = require("../../utils/geo");
const AGGREGATED_COVERAGE_SELECT = `
  SELECT
    oca.id,
    oca.org_id,
    oca.area_name,
    oca.area_type,
    oca.status,
    COALESCE(oca.psgc_code, gb.psgc_code_9, gb.psgc_code) AS psgc_code,
    COALESCE(oca.geometry, gb.geometry) AS geometry,
    COALESCE(oca.province, gb.province) AS province,
    COALESCE(oca.municipality, oca.area_name) AS municipality,
    oca.barangay,
    oca.normalized_area_key,
    oca.target_units,
    oca.target_donors,
    COALESCE(agg.collected_units, 0)::int AS collected_units,
    COALESCE(agg.donor_count, 0)::int AS donor_count,
    COALESCE(agg.successful_donations, 0)::int AS successful_donations,
    COALESCE(agg.deferred_donors, 0)::int AS deferred_donors,
    COALESCE(agg.upcoming_events_count, 0)::int AS upcoming_events_count,
    COALESCE(agg.last_campaign_date::text, oca.last_campaign_date::text) AS last_campaign_date,
    oca.notes,
    oca.created_at,
    oca.updated_at,
    oca.created_by,
    oca.updated_by
  FROM public.organization_coverage_areas oca
  LEFT JOIN LATERAL (
    SELECT gb_inner.psgc_code, gb_inner.psgc_code_9, gb_inner.province, gb_inner.geometry
    FROM public.geographic_boundaries gb_inner
    WHERE (
      oca.psgc_code IS NOT NULL
      AND (gb_inner.psgc_code = oca.psgc_code OR gb_inner.psgc_code_9 = oca.psgc_code)
    )
    OR (
      oca.psgc_code IS NULL
      AND lower(gb_inner.name) = lower(oca.area_name)
    )
    ORDER BY CASE WHEN gb_inner.resolution = 'medres' THEN 0 ELSE 1 END
    LIMIT 1
  ) gb ON (oca.geometry IS NULL OR oca.psgc_code IS NULL OR oca.province IS NULL)
  LEFT JOIN LATERAL (
    SELECT
      SUM(CASE WHEN e.status = 'completed' THEN COALESCE(e.actual_collected_bags, 0) ELSE 0 END) AS collected_units,
      SUM(CASE WHEN e.status = 'completed' THEN COALESCE(e.actual_donors, 0) ELSE 0 END) AS donor_count,
      SUM(
        CASE
          WHEN e.status = 'completed' THEN
            COALESCE(
              NULLIF(e.extra_data->>'successful_donations', '')::int,
              e.actual_collected_bags,
              0
            )
          ELSE 0
        END
      ) AS successful_donations,
      SUM(
        CASE
          WHEN e.status = 'completed' THEN
            COALESCE(NULLIF(e.extra_data->>'deferred_donors', '')::int, 0)
          ELSE 0
        END
      ) AS deferred_donors,
      COUNT(*) FILTER (WHERE e.status IN ('published', 'scheduled', 'ongoing', 'plotted')) AS upcoming_events_count,
      MAX(e.event_date) FILTER (WHERE e.status = 'completed') AS last_campaign_date
    FROM public.events e
    WHERE e.org_id = oca.org_id
      AND e.status IN ('completed', 'published', 'scheduled', 'ongoing', 'plotted')
      AND (
        e.coverage_area_id = oca.id
        OR (oca.psgc_code IS NOT NULL AND e.coverage_area_psgc_code = oca.psgc_code)
        OR (
          oca.normalized_area_key IS NOT NULL
          AND oca.normalized_area_key <> '|||'
          AND e.coverage_area_normalized_key = oca.normalized_area_key
        )
      )
  ) agg ON true
`;
class PostgresCoverageAreasRepository {
    async listCoverageAreas(orgId, filters = {}) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const params = [orgId];
        const conditions = ['oca.org_id = $1::uuid'];
        if (filters.status) {
            params.push(filters.status);
            conditions.push(`oca.status = $${params.length}`);
        }
        if (filters.area_type) {
            params.push(filters.area_type);
            conditions.push(`oca.area_type = $${params.length}`);
        }
        if (filters.search && filters.search.trim().length > 0) {
            params.push(`%${filters.search.trim()}%`);
            conditions.push(`(oca.area_name ILIKE $${params.length} OR COALESCE(oca.province, '') ILIKE $${params.length})`);
        }
        const res = await pool.query(`${AGGREGATED_COVERAGE_SELECT}
       WHERE ${conditions.join(' AND ')}
       ORDER BY oca.area_name ASC`, params);
        return res.rows;
    }
    async getCoverageAreaById(id, orgId) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const res = await pool.query(`${AGGREGATED_COVERAGE_SELECT}
       WHERE oca.id = $1::uuid AND oca.org_id = $2::uuid
       LIMIT 1`, [id, orgId]);
        return res.rows[0] ?? null;
    }
    async resolveBoundary(params) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const psgc10 = (0, geo_1.normalizePsgcCode)(params.psgcCode);
        const psgc9 = (0, geo_1.toNineDigitPsgc)(psgc10);
        const boundaryKey = params.boundaryKey?.trim().toLowerCase() || null;
        const normName = (0, geo_1.normalizeAreaName)(params.name);
        const province = params.province?.trim() || null;
        if (psgc10) {
            const byPsgc = await pool.query(`SELECT * FROM public.geographic_boundaries
         WHERE psgc_code = $1 OR psgc_code_9 = $2
         ORDER BY CASE WHEN resolution = 'medres' THEN 0 ELSE 1 END
         LIMIT 1`, [psgc10, psgc9]);
            if (byPsgc.rows[0])
                return byPsgc.rows[0];
        }
        if (boundaryKey) {
            const byKey = await pool.query(`SELECT * FROM public.geographic_boundaries
         WHERE lower(boundary_key) = $1
         ORDER BY CASE WHEN resolution = 'medres' THEN 0 ELSE 1 END
         LIMIT 1`, [boundaryKey]);
            if (byKey.rows[0])
                return byKey.rows[0];
        }
        if (normName) {
            const byName = await pool.query(`SELECT * FROM public.geographic_boundaries
         WHERE normalized_name = $1
           AND ($2::text IS NULL OR lower(province) = lower($2))
         ORDER BY CASE WHEN resolution = 'medres' THEN 0 ELSE 1 END
         LIMIT 1`, [normName, province]);
            if (byName.rows[0])
                return byName.rows[0];
        }
        return null;
    }
    async createCoverageArea(orgId, userId, payload) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const res = await pool.query(`INSERT INTO public.organization_coverage_areas (
         org_id, area_name, area_type, status, psgc_code, geometry,
         province, municipality, barangay, normalized_area_key,
         target_units, target_donors, collected_units, donor_count,
         successful_donations, deferred_donors, upcoming_events_count,
         last_campaign_date, notes, created_by, updated_by
       )
       VALUES (
         $1::uuid, $2, $3, $4, $5, $6::jsonb,
         $7, $8, $9, $10,
         $11, $12, $13, $14,
         $15, $16, $17,
         $18, $19, $20::uuid, $20::uuid
       )
       RETURNING *`, [
            orgId,
            payload.area_name,
            payload.area_type,
            payload.status,
            payload.psgc_code,
            payload.geometry ? JSON.stringify(payload.geometry) : null,
            payload.province,
            payload.municipality,
            payload.barangay,
            payload.normalized_area_key,
            payload.target_units,
            payload.target_donors,
            payload.collected_units ?? 0,
            payload.donor_count ?? 0,
            payload.successful_donations ?? 0,
            payload.deferred_donors ?? 0,
            payload.upcoming_events_count ?? 0,
            payload.last_campaign_date ?? null,
            payload.notes ?? null,
            userId,
        ]);
        return res.rows[0];
    }
    async updateCoverageArea(id, orgId, userId, payload) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const allowedFields = [
            'area_name',
            'area_type',
            'status',
            'psgc_code',
            'geometry',
            'province',
            'municipality',
            'barangay',
            'normalized_area_key',
            'target_units',
            'target_donors',
            'collected_units',
            'donor_count',
            'successful_donations',
            'deferred_donors',
            'upcoming_events_count',
            'last_campaign_date',
            'notes',
        ];
        const setClauses = [];
        const params = [id, orgId, userId];
        for (const field of allowedFields) {
            if (Object.prototype.hasOwnProperty.call(payload, field) && payload[field] !== undefined) {
                if (field === 'geometry') {
                    params.push(payload[field] ? JSON.stringify(payload[field]) : null);
                    setClauses.push(`geometry = $${params.length}::jsonb`);
                }
                else {
                    params.push(payload[field]);
                    setClauses.push(`${field} = $${params.length}`);
                }
            }
        }
        if (setClauses.length === 0) {
            return this.getCoverageAreaById(id, orgId);
        }
        setClauses.push('updated_by = $3::uuid');
        const res = await pool.query(`UPDATE public.organization_coverage_areas
       SET ${setClauses.join(', ')}
       WHERE id = $1::uuid AND org_id = $2::uuid
       RETURNING *`, params);
        return res.rows[0] ?? null;
    }
    async deleteCoverageArea(id, orgId) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const res = await pool.query(`DELETE FROM public.organization_coverage_areas
       WHERE id = $1::uuid AND org_id = $2::uuid
       RETURNING id`, [id, orgId]);
        return res.rows.length > 0;
    }
    async reconcileEventsForCoverageArea(orgId, coverageArea) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const baseAreaName = (coverageArea.area_name || '')
            .toLowerCase()
            .replace(/city of|municipality of|province of/g, '')
            .trim();
        const pattern = baseAreaName.length > 2 ? `%${baseAreaName}%` : null;
        const res = await pool.query(`UPDATE public.events
       SET coverage_area_id = $1::uuid
       WHERE org_id = $2::uuid
         AND coverage_area_id IS NULL
         AND (
           ($3::text IS NOT NULL AND coverage_area_psgc_code = $3)
           OR ($4::text IS NOT NULL AND $4 <> '|||' AND coverage_area_normalized_key = $4)
           OR (
             $5::text IS NOT NULL
             AND (
               title ILIKE $5
               OR COALESCE(address, '') ILIKE $5
               OR COALESCE(extra_data->>'location', '') ILIKE $5
               OR COALESCE(extra_data->>'municipality', '') ILIKE $5
             )
           )
         )
       RETURNING id`, [
            coverageArea.id,
            orgId,
            coverageArea.psgc_code ?? null,
            coverageArea.normalized_area_key ?? null,
            pattern,
        ]);
        return res.rows.length;
    }
}
exports.PostgresCoverageAreasRepository = PostgresCoverageAreasRepository;
