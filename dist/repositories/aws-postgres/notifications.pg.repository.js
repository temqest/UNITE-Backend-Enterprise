"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PostgresNotificationsRepository = void 0;
const pg_client_1 = require("../../lib/postgres/pg.client");
class PostgresNotificationsRepository {
    pool;
    constructor(pool = (0, pg_client_1.getPostgresPool)()) {
        this.pool = pool;
    }
    async listNotifications(input) {
        try {
            const limit = Math.max(1, Math.min(100, input.limit ?? 25));
            const offset = Math.max(0, input.offset ?? 0);
            const includeRead = input.includeRead === true;
            const includeBroadcast = input.includeBroadcast !== false;
            const params = [input.orgId, input.userId];
            const conditions = [
                'org_id = $1',
                includeBroadcast ? '(user_id = $2 OR user_id IS NULL)' : 'user_id = $2',
            ];
            if (!includeRead) {
                conditions.push('is_read = false');
            }
            if (input.types && input.types.length > 0) {
                params.push(input.types);
                conditions.push(`type = ANY($${params.length}::text[])`);
            }
            const whereSql = conditions.join(' AND ');
            const countRes = await this.pool.query(`SELECT COUNT(*)::int AS total FROM public.notifications WHERE ${whereSql}`, params);
            const total = Number(countRes.rows[0]?.total ?? 0);
            const listParams = [...params, limit, offset];
            const rowsRes = await this.pool.query(`SELECT id, org_id, user_id, created_by_user_id, type, title, message, data, priority, is_read, read_at, created_at, updated_at
         FROM public.notifications
         WHERE ${whereSql}
         ORDER BY created_at DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`, listParams);
            return {
                data: {
                    items: rowsRes.rows,
                    count: total,
                    limit,
                    offset,
                    has_more: offset + rowsRes.rows.length < total,
                },
                error: null,
            };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'NOTIFICATION_LIST_FAILED',
                    message: 'Failed to fetch notifications.',
                    details: error,
                },
            };
        }
    }
    async getUnreadCount(orgId, userId) {
        try {
            const res = await this.pool.query(`SELECT COUNT(*)::int AS unread_count
         FROM public.notifications
         WHERE org_id = $1 AND (user_id = $2 OR user_id IS NULL) AND is_read = false`, [orgId, userId]);
            return { data: Number(res.rows[0]?.unread_count ?? 0), error: null };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'NOTIFICATION_UNREAD_COUNT_FAILED',
                    message: 'Failed to get unread notification count.',
                    details: error,
                },
            };
        }
    }
    async markRead(orgId, userId, notificationId) {
        try {
            const res = await this.pool.query(`UPDATE public.notifications
         SET is_read = true,
             read_at = COALESCE(read_at, NOW()),
             updated_at = NOW()
         WHERE id = $1 AND org_id = $2 AND (user_id = $3 OR user_id IS NULL)
         RETURNING id, org_id, user_id, type, title, message, data, priority, is_read, read_at, created_at, updated_at`, [notificationId, orgId, userId]);
            if (!res.rows[0]) {
                return {
                    data: null,
                    error: { code: 'NOTIFICATION_NOT_FOUND', message: 'Notification not found.' },
                };
            }
            return { data: res.rows[0], error: null };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'NOTIFICATION_MARK_READ_FAILED',
                    message: 'Failed to mark notification as read.',
                    details: error,
                },
            };
        }
    }
    async markAllRead(orgId, userId) {
        try {
            const res = await this.pool.query(`UPDATE public.notifications
         SET is_read = true,
             read_at = COALESCE(read_at, NOW()),
             updated_at = NOW()
         WHERE org_id = $1 AND (user_id = $2 OR user_id IS NULL) AND is_read = false`, [orgId, userId]);
            return { data: { updated_count: res.rowCount ?? 0 }, error: null };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'NOTIFICATION_MARK_ALL_READ_FAILED',
                    message: 'Failed to mark notifications as read.',
                    details: error,
                },
            };
        }
    }
}
exports.PostgresNotificationsRepository = PostgresNotificationsRepository;
