"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PostgresActivityLogRepository = void 0;
const pg_client_1 = require("../../lib/postgres/pg.client");
class PostgresActivityLogRepository {
    async insert(input) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            await pool.query(`INSERT INTO public.organization_activity_logs
           (org_id, actor_user_id, actor_name, actor_email, action, entity_type, entity_id, entity_label, description, metadata, ip_address, user_agent)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12)`, [
                input.org_id,
                input.actor_user_id,
                input.actor_name,
                input.actor_email,
                input.action,
                input.entity_type,
                input.entity_id,
                input.entity_label,
                input.description,
                JSON.stringify(input.metadata ?? {}),
                input.ip_address,
                input.user_agent,
            ]);
            return { ok: true };
        }
        catch (error) {
            return { ok: false, error };
        }
    }
    async query(filters) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const conditions = ['org_id = $1'];
            const params = [filters.orgId];
            if (filters.action) {
                const trimmedAction = filters.action.trim();
                if (trimmedAction.endsWith('.')) {
                    params.push(`${trimmedAction.replace(/[%_]/g, '\\$&')}%`);
                    conditions.push(`action ILIKE $${params.length}`);
                }
                else {
                    params.push(trimmedAction);
                    conditions.push(`action = $${params.length}`);
                }
            }
            if (filters.entityType) {
                params.push(filters.entityType.trim());
                conditions.push(`entity_type = $${params.length}`);
            }
            if (filters.actorUserId) {
                params.push(filters.actorUserId);
                conditions.push(`actor_user_id = $${params.length}`);
            }
            if (filters.dateFrom) {
                params.push(filters.dateFrom);
                conditions.push(`created_at >= $${params.length}`);
            }
            if (filters.dateTo) {
                params.push(filters.dateTo);
                conditions.push(`created_at <= $${params.length}`);
            }
            if (filters.search && filters.search.trim().length > 0) {
                const escaped = filters.search.trim().replace(/[%_]/g, '\\$&');
                params.push(`%${escaped}%`);
                conditions.push(`(COALESCE(actor_name, '') ILIKE $${params.length}
            OR COALESCE(actor_email, '') ILIKE $${params.length}
            OR COALESCE(description, '') ILIKE $${params.length}
            OR COALESCE(entity_label, '') ILIKE $${params.length}
            OR COALESCE(action, '') ILIKE $${params.length})`);
            }
            const whereSql = conditions.join(' AND ');
            const offset = (filters.page - 1) * filters.limit;
            const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM public.organization_activity_logs WHERE ${whereSql}`, params);
            const listParams = [...params, filters.limit, offset];
            const rowsRes = await pool.query(`SELECT id, org_id, actor_user_id, actor_name, actor_email, action, entity_type, entity_id, entity_label, description, metadata, ip_address, user_agent, created_at
         FROM public.organization_activity_logs
         WHERE ${whereSql}
         ORDER BY created_at DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`, listParams);
            return {
                data: {
                    logs: rowsRes.rows,
                    total: Number(countRes.rows[0]?.total ?? 0),
                },
                error: null,
            };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'ACTIVITY_LOGS_FETCH_FAILED',
                    message: 'Failed to load organization activity logs.',
                    details: error,
                },
            };
        }
    }
}
exports.PostgresActivityLogRepository = PostgresActivityLogRepository;
