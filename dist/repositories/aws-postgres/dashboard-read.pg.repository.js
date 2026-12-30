"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PostgresDashboardReadRepository = void 0;
const pg_client_1 = require("../../lib/postgres/pg.client");
function toIsoDate(value) {
    if (!value)
        return null;
    if (value instanceof Date)
        return value.toISOString().slice(0, 10);
    const str = String(value);
    return str.length >= 10 ? str.slice(0, 10) : str;
}
class PostgresDashboardReadRepository {
    async listEvents(input) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const params = [input.orgId];
            const conditions = [
                input.includePublic
                    ? '(org_id = $1 OR is_public = TRUE OR visibility = \'public\')'
                    : 'org_id = $1',
            ];
            if (input.statuses && input.statuses.length > 0) {
                params.push(input.statuses);
                conditions.push(`status = ANY($${params.length}::text[])`);
            }
            if (input.types && input.types.length > 0) {
                params.push(input.types);
                conditions.push(`type = ANY($${params.length}::text[])`);
            }
            if (input.fromDate) {
                params.push(input.fromDate);
                conditions.push(`event_date >= $${params.length}::date`);
            }
            if (input.toDate) {
                params.push(input.toDate);
                conditions.push(`event_date <= $${params.length}::date`);
            }
            const limit = Math.max(1, Math.min(200, input.limit ?? 100));
            params.push(limit);
            const res = await pool.query(`SELECT *
         FROM public.events
         WHERE ${conditions.join(' AND ')}
         ORDER BY event_date ASC, start_time ASC NULLS LAST
         LIMIT $${params.length}`, params);
            const rows = res.rows.map((row) => ({
                ...row,
                event_date: toIsoDate(row.event_date),
            }));
            return { data: rows, error: null };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'EVENTS_LIST_FAILED',
                    message: 'Failed to list organization events.',
                    details: error,
                },
            };
        }
    }
    async listCoverageAreas(orgId, filters = {}) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const params = [orgId];
            const conditions = ['org_id = $1'];
            if (filters.status) {
                params.push(filters.status);
                conditions.push(`status = $${params.length}`);
            }
            if (filters.area_type) {
                params.push(filters.area_type);
                conditions.push(`area_type = $${params.length}`);
            }
            if (filters.search && filters.search.trim().length > 0) {
                params.push(`%${filters.search.trim()}%`);
                conditions.push(`area_name ILIKE $${params.length}`);
            }
            const res = await pool.query(`SELECT *
         FROM public.organization_coverage_areas
         WHERE ${conditions.join(' AND ')}
         ORDER BY area_name ASC`, params);
            return { data: res.rows, error: null };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'COVERAGE_AREAS_LIST_FAILED',
                    message: 'Failed to list coverage areas.',
                    details: error,
                },
            };
        }
    }
    async listStaff(input) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const params = [input.orgId, input.excludeUserId];
            const conditions = ['org_id = $1', 'id <> $2'];
            if (input.roleFilter) {
                params.push(input.roleFilter);
                conditions.push(`(role->>'type') = $${params.length}`);
            }
            if (input.requesterRole !== 'super_admin') {
                conditions.push(`COALESCE(role->>'type', '') <> 'super_admin'`);
            }
            if (input.search && input.search.trim().length > 0) {
                params.push(`%${input.search.trim()}%`);
                conditions.push(`(first_name ILIKE $${params.length} OR last_name ILIKE $${params.length} OR email ILIKE $${params.length})`);
            }
            const res = await pool.query(`SELECT id, auth_id, org_id, email, first_name, last_name, role, geographic_area, is_active, created_at, updated_at
         FROM public.users
         WHERE ${conditions.join(' AND ')}
         ORDER BY created_at DESC`, params);
            return { data: res.rows, error: null };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'STAFF_LIST_FAILED',
                    message: 'Failed to list staff users.',
                    details: error,
                },
            };
        }
    }
}
exports.PostgresDashboardReadRepository = PostgresDashboardReadRepository;
