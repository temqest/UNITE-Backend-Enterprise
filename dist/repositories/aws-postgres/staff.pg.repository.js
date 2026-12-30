"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PostgresStaffRepository = void 0;
exports.shapePgStaffRow = shapePgStaffRow;
const crypto_1 = require("crypto");
const pg_client_1 = require("../../lib/postgres/pg.client");
const password_hash_1 = require("../../services/auth/password-hash");
const rbac_constants_1 = require("../../services/auth/rbac.constants");
const SAFE_USER_COLUMNS = `
  id, auth_id, org_id, email, first_name, last_name, phone_number,
  role, geographic_area, is_active, force_password_change,
  email_verified_at, profile_picture_path, profile_picture_url,
  created_at, updated_at
`;
function toIsoDate(value) {
    if (!value)
        return null;
    if (value instanceof Date)
        return value.toISOString().slice(0, 10);
    const str = String(value);
    return str.length >= 10 ? str.slice(0, 10) : str;
}
function buildRoleJson(roleTypeRaw) {
    const roleType = roleTypeRaw.trim();
    const canonical = (0, rbac_constants_1.resolveCanonicalRole)(roleType);
    const defaultPermissions = rbac_constants_1.ROLE_DEFAULT_PERMISSIONS[canonical] ?? [];
    return {
        type: roleType,
        permissions: roleType === canonical || roleType === 'super_admin'
            ? [...defaultPermissions]
            : [],
    };
}
function shapePgStaffRow(row) {
    const geographic = row.geographic_area && typeof row.geographic_area === 'object' && !Array.isArray(row.geographic_area)
        ? row.geographic_area
        : {};
    const roleObj = typeof row.role === 'string'
        ? { type: row.role, permissions: [] }
        : row.role && typeof row.role === 'object'
            ? {
                type: String(row.role.type ?? ''),
                permissions: Array.isArray(row.role.permissions) ? row.role.permissions : [],
            }
            : { type: '', permissions: [] };
    return {
        id: row.id,
        auth_id: row.auth_id,
        org_id: row.org_id,
        email: row.email,
        first_name: row.first_name ?? '',
        last_name: row.last_name ?? '',
        full_name: `${row.first_name ?? ''} ${row.last_name ?? ''}`.trim() || row.email,
        phone_number: row.phone_number ?? null,
        role: roleObj.type || null,
        permissions: roleObj.permissions,
        is_active: row.is_active === true,
        status: row.is_active === true ? 'active' : 'pending',
        force_password_change: row.force_password_change === true,
        email_verified_at: row.email_verified_at ?? null,
        geographic_area: row.geographic_area ?? null,
        sector: geographic.sector ?? null,
        province: geographic.province ?? null,
        district: geographic.district ?? null,
        municipality: geographic.municipality ?? null,
        geographic_designations: Array.isArray(geographic.assigned_areas)
            ? geographic.assigned_areas
            : [],
        profile_picture_path: row.profile_picture_path ?? null,
        profile_picture_url: row.profile_picture_url ?? null,
        created_at: row.created_at,
        updated_at: row.updated_at,
    };
}
class PostgresStaffRepository {
    pool;
    constructor(pool = (0, pg_client_1.getPostgresPool)()) {
        this.pool = pool;
    }
    async listStaff(input) {
        try {
            const params = [input.orgId, input.excludeUserId];
            const conditions = ['org_id = $1', 'id <> $2'];
            if (input.roleFilter && input.roleFilter !== 'all') {
                params.push(input.roleFilter);
                conditions.push(`(role->>'type') = $${params.length}`);
            }
            if (input.requesterRole !== 'super_admin') {
                conditions.push(`COALESCE(role->>'type', '') <> 'super_admin'`);
            }
            if (input.search && input.search.trim().length > 0) {
                const escaped = input.search.trim().replace(/[%_]/g, '\\$&');
                params.push(`%${escaped}%`);
                conditions.push(`(first_name ILIKE $${params.length} OR last_name ILIKE $${params.length} OR email ILIKE $${params.length} OR COALESCE(geographic_area->>'municipality', '') ILIKE $${params.length})`);
            }
            const res = await this.pool.query(`SELECT ${SAFE_USER_COLUMNS}
         FROM public.users
         WHERE ${conditions.join(' AND ')}
         ORDER BY created_at DESC`, params);
            return {
                data: res.rows.map((row) => shapePgStaffRow(row)),
                error: null,
            };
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
    async findUserById(userId, orgId) {
        try {
            const params = [userId];
            let sql = `SELECT ${SAFE_USER_COLUMNS} FROM public.users WHERE id = $1`;
            if (orgId) {
                params.push(orgId);
                sql += ` AND org_id = $2`;
            }
            sql += ' LIMIT 1';
            const res = await this.pool.query(sql, params);
            const row = res.rows[0];
            if (!row) {
                return {
                    data: null,
                    error: { code: 'USER_NOT_FOUND', message: 'Staff user not found.' },
                };
            }
            return { data: row, error: null };
        }
        catch (error) {
            return {
                data: null,
                error: { code: 'USER_FETCH_FAILED', message: 'Failed to load staff user.', details: error },
            };
        }
    }
    async getStaffDetail(input) {
        try {
            const userResult = await this.findUserById(input.targetUserId, input.orgId);
            if (userResult.error || !userResult.data) {
                return { data: null, error: userResult.error };
            }
            const userRow = userResult.data;
            // Assigned events via event_staff
            const staffAssignRes = await this.pool.query(`SELECT event_id, assignment_role
         FROM public.event_staff
         WHERE user_id = $1 AND org_id = $2`, [input.targetUserId, input.orgId]);
            const eventStaffMap = new Map();
            for (const row of staffAssignRes.rows) {
                eventStaffMap.set(String(row.event_id), row.assignment_role ? String(row.assignment_role) : null);
            }
            const assignedIds = Array.from(eventStaffMap.keys());
            let assignedEvents = [];
            if (assignedIds.length > 0) {
                const res = await this.pool.query(`SELECT * FROM public.events
           WHERE org_id = $1 AND id = ANY($2::uuid[])
           ORDER BY event_date DESC NULLS LAST`, [input.orgId, assignedIds]);
                assignedEvents = res.rows;
            }
            const createdRes = await this.pool.query(`SELECT * FROM public.events
         WHERE org_id = $1 AND created_by = $2
         ORDER BY event_date DESC NULLS LAST`, [input.orgId, input.targetUserId]);
            const createdEvents = createdRes.rows;
            const allEventsMap = new Map();
            for (const evt of [...assignedEvents, ...createdEvents]) {
                allEventsMap.set(String(evt.id), {
                    ...evt,
                    event_date: toIsoDate(evt.event_date),
                    assignment_role: eventStaffMap.get(String(evt.id)) ?? null,
                });
            }
            const allEvents = Array.from(allEventsMap.values()).sort((a, b) => {
                const da = a.event_date ? new Date(String(a.event_date)).getTime() : 0;
                const db = b.event_date ? new Date(String(b.event_date)).getTime() : 0;
                return db - da;
            });
            let completedEvents = 0;
            let pendingEvents = 0;
            let cancelledEvents = 0;
            let publishedEvents = 0;
            let eventsNeedingDetails = 0;
            let totalCollectedUnits = 0;
            let postEventUpdatesSubmitted = 0;
            for (const evt of allEvents) {
                const status = String(evt.status ?? '');
                if (status === 'completed')
                    completedEvents++;
                if (['needs_details', 'scheduled', 'ongoing', 'plotted'].includes(status))
                    pendingEvents++;
                if (status === 'cancelled')
                    cancelledEvents++;
                if (status === 'published')
                    publishedEvents++;
                if (evt.setup_status === 'needs_details')
                    eventsNeedingDetails++;
                if (status === 'completed' && evt.type === 'blood_drive') {
                    const extra = evt.extra_data && typeof evt.extra_data === 'object'
                        ? evt.extra_data
                        : {};
                    totalCollectedUnits += Number(extra.collected_blood) || Number(evt.actual_collected_bags) || 0;
                }
                if (status === 'completed' && evt.updated_by === input.targetUserId) {
                    postEventUpdatesSubmitted++;
                }
            }
            const totalCount = completedEvents + pendingEvents + cancelledEvents;
            const averageCollectedUnits = completedEvents > 0 ? totalCollectedUnits / completedEvents : 0;
            const completionRate = totalCount > 0 ? (completedEvents / totalCount) * 100 : 0;
            // Recent activity from activity logs if available, otherwise fallback to top events
            let recentActivity = [];
            try {
                const activityRes = await this.pool.query(`SELECT id, org_id, actor_user_id, actor_name, actor_email, action, entity_type, entity_id, entity_label, description, created_at
           FROM public.organization_activity_logs
           WHERE org_id = $1 AND actor_user_id = $2
           ORDER BY created_at DESC
           LIMIT 5`, [input.orgId, input.targetUserId]);
                recentActivity = activityRes.rows;
            }
            catch {
                recentActivity = allEvents.slice(0, 5);
            }
            return {
                data: {
                    staff: shapePgStaffRow(userRow),
                    stats: {
                        assigned_events: assignedIds.length,
                        created_events: createdEvents.length,
                        completed_events: completedEvents,
                        pending_events: pendingEvents,
                        cancelled_events: cancelledEvents,
                        published_events: publishedEvents,
                        events_needing_details: eventsNeedingDetails,
                        post_event_updates_submitted: postEventUpdatesSubmitted,
                        total_collected_units: totalCollectedUnits,
                        average_collected_units_per_completed_event: Math.round(averageCollectedUnits * 10) / 10,
                        completion_rate: Math.round(completionRate * 10) / 10,
                    },
                    events: allEvents,
                    recent_activity: recentActivity.length > 0 ? recentActivity : allEvents.slice(0, 5),
                },
                error: null,
            };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'GET_STAFF_DETAIL_ERROR',
                    message: 'Failed to load staff profile details.',
                    details: error,
                },
            };
        }
    }
    async createStaff(input) {
        try {
            const normalizedEmail = input.email.trim().toLowerCase();
            const roleJson = buildRoleJson(input.role);
            const passwordHash = (0, password_hash_1.hashPassword)(input.password);
            const authId = (0, crypto_1.randomUUID)();
            const res = await this.pool.query(`INSERT INTO public.users
           (auth_id, org_id, email, password_hash, first_name, last_name, phone_number, role, geographic_area, is_active, force_password_change, email_verified_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, true, $10, NOW())
         RETURNING ${SAFE_USER_COLUMNS}`, [
                authId,
                input.orgId,
                normalizedEmail,
                passwordHash,
                input.firstName.trim(),
                input.lastName.trim(),
                input.phoneNumber?.trim() || null,
                JSON.stringify(roleJson),
                input.geographicArea ? JSON.stringify(input.geographicArea) : null,
                Boolean(input.forcePasswordChange),
            ]);
            return { data: shapePgStaffRow(res.rows[0]), error: null };
        }
        catch (error) {
            if (error?.code === '23505') {
                return {
                    data: null,
                    error: {
                        code: 'EMAIL_EXISTS',
                        message: 'An account with this email address already exists.',
                    },
                };
            }
            return {
                data: null,
                error: {
                    code: 'CREATE_STAFF_FAILED',
                    message: 'Failed to create staff user.',
                    details: error,
                },
            };
        }
    }
    async updateStaff(input) {
        try {
            const sets = [];
            const params = [];
            if (input.patch.first_name !== undefined) {
                params.push(input.patch.first_name);
                sets.push(`first_name = $${params.length}`);
            }
            if (input.patch.last_name !== undefined) {
                params.push(input.patch.last_name);
                sets.push(`last_name = $${params.length}`);
            }
            if (input.patch.email !== undefined) {
                params.push(input.patch.email.toLowerCase());
                sets.push(`email = $${params.length}`);
            }
            if (Object.prototype.hasOwnProperty.call(input.patch, 'phone_number')) {
                params.push(input.patch.phone_number ?? null);
                sets.push(`phone_number = $${params.length}`);
            }
            if (input.patch.role !== undefined) {
                params.push(JSON.stringify(input.patch.role));
                sets.push(`role = $${params.length}::jsonb`);
            }
            if (input.patch.is_active !== undefined) {
                params.push(input.patch.is_active);
                sets.push(`is_active = $${params.length}`);
            }
            if (Object.prototype.hasOwnProperty.call(input.patch, 'geographic_area')) {
                params.push(input.patch.geographic_area ? JSON.stringify(input.patch.geographic_area) : null);
                sets.push(`geographic_area = $${params.length}::jsonb`);
            }
            if (sets.length === 0) {
                const existing = await this.findUserById(input.targetUserId, input.orgId);
                if (existing.error || !existing.data)
                    return { data: null, error: existing.error };
                return { data: shapePgStaffRow(existing.data), error: null };
            }
            params.push(input.targetUserId, input.orgId);
            const res = await this.pool.query(`UPDATE public.users
         SET ${sets.join(', ')}, updated_at = NOW()
         WHERE id = $${params.length - 1} AND org_id = $${params.length}
         RETURNING ${SAFE_USER_COLUMNS}`, params);
            if (!res.rows[0]) {
                return {
                    data: null,
                    error: { code: 'USER_NOT_FOUND', message: 'Staff user not found.' },
                };
            }
            return { data: shapePgStaffRow(res.rows[0]), error: null };
        }
        catch (error) {
            if (error?.code === '23505') {
                return {
                    data: null,
                    error: {
                        code: 'EMAIL_EXISTS',
                        message: 'Another account already uses this email address.',
                    },
                };
            }
            return {
                data: null,
                error: {
                    code: 'USER_UPDATE_FAILED',
                    message: 'Failed to update staff user.',
                    details: error,
                },
            };
        }
    }
    async deleteStaff(input) {
        const client = await this.pool.connect();
        try {
            await client.query('BEGIN');
            await client.query(`UPDATE public.app_refresh_sessions
         SET revoked_at = NOW(), revoked_reason = 'user_deleted'
         WHERE user_id = $1 AND revoked_at IS NULL`, [input.targetUserId]);
            const delRes = await client.query(`DELETE FROM public.users WHERE id = $1 AND org_id = $2 RETURNING id`, [input.targetUserId, input.orgId]);
            if (!delRes.rows[0]) {
                await client.query('ROLLBACK');
                return {
                    data: null,
                    error: { code: 'USER_NOT_FOUND', message: 'Staff user not found.' },
                };
            }
            await client.query('COMMIT');
            return { data: { deleted: true, id: input.targetUserId }, error: null };
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => { });
            return {
                data: null,
                error: {
                    code: 'USER_DELETE_FAILED',
                    message: 'Failed to delete staff user.',
                    details: error,
                },
            };
        }
        finally {
            client.release();
        }
    }
    async approvePendingUser(input) {
        try {
            const existingRes = await this.pool.query(`SELECT ${SAFE_USER_COLUMNS} FROM public.users WHERE id = $1 AND org_id = $2 LIMIT 1`, [input.userId, input.orgId]);
            const existing = existingRes.rows[0];
            if (!existing) {
                return {
                    data: null,
                    error: { code: 'USER_NOT_FOUND', message: 'Pending staff user not found.' },
                };
            }
            const existingRoleType = typeof existing.role === 'string'
                ? existing.role
                : existing.role?.type || 'coordinator';
            const nextRole = buildRoleJson(input.roleType || existingRoleType);
            const geographic = existing.geographic_area && typeof existing.geographic_area === 'object'
                ? { ...existing.geographic_area }
                : {};
            if (input.sector) {
                geographic.sector = input.sector;
            }
            const res = await this.pool.query(`UPDATE public.users
         SET is_active = true,
             email_verified_at = COALESCE(email_verified_at, NOW()),
             role = $1::jsonb,
             geographic_area = $2::jsonb,
             updated_at = NOW()
         WHERE id = $3 AND org_id = $4
         RETURNING ${SAFE_USER_COLUMNS}`, [JSON.stringify(nextRole), JSON.stringify(geographic), input.userId, input.orgId]);
            return { data: shapePgStaffRow(res.rows[0]), error: null };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'STAFF_APPROVAL_FAILED',
                    message: 'Failed to approve staff user.',
                    details: error,
                },
            };
        }
    }
    async rejectPendingUser(input) {
        const client = await this.pool.connect();
        try {
            await client.query('BEGIN');
            const existingRes = await client.query(`SELECT id, is_active FROM public.users WHERE id = $1 AND org_id = $2 LIMIT 1`, [input.userId, input.orgId]);
            const existing = existingRes.rows[0];
            if (!existing) {
                await client.query('ROLLBACK');
                return {
                    data: null,
                    error: { code: 'USER_NOT_FOUND', message: 'Pending staff user not found.' },
                };
            }
            if (existing.is_active) {
                await client.query('ROLLBACK');
                return {
                    data: null,
                    error: {
                        code: 'INVALID_REJECTION_TARGET',
                        message: 'Only pending signup accounts can be rejected from this flow.',
                    },
                };
            }
            await client.query(`DELETE FROM public.users WHERE id = $1 AND org_id = $2`, [
                input.userId,
                input.orgId,
            ]);
            await client.query('COMMIT');
            return { data: { userId: input.userId, status: 'rejected' }, error: null };
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => { });
            return {
                data: null,
                error: {
                    code: 'STAFF_REJECTION_FAILED',
                    message: 'Failed to reject staff user.',
                    details: error,
                },
            };
        }
        finally {
            client.release();
        }
    }
    async updateProfilePicture(input) {
        try {
            const res = await this.pool.query(`UPDATE public.users
         SET profile_picture_path = $1,
             profile_picture_url = $2,
             updated_at = NOW()
         WHERE id = $3 AND org_id = $4
         RETURNING ${SAFE_USER_COLUMNS}`, [input.path, input.dataUrl, input.userId, input.orgId]);
            if (!res.rows[0]) {
                return { data: null, error: { code: 'USER_NOT_FOUND', message: 'User not found.' } };
            }
            return { data: shapePgStaffRow(res.rows[0]), error: null };
        }
        catch (error) {
            return {
                data: null,
                error: { code: 'UPLOAD_FAILED', message: 'Failed to save profile picture.', details: error },
            };
        }
    }
    async deleteProfilePicture(input) {
        try {
            const res = await this.pool.query(`UPDATE public.users
         SET profile_picture_path = NULL,
             profile_picture_url = NULL,
             updated_at = NOW()
         WHERE id = $1 AND org_id = $2
         RETURNING ${SAFE_USER_COLUMNS}`, [input.userId, input.orgId]);
            if (!res.rows[0]) {
                return { data: null, error: { code: 'USER_NOT_FOUND', message: 'User not found.' } };
            }
            return { data: shapePgStaffRow(res.rows[0]), error: null };
        }
        catch (error) {
            return {
                data: null,
                error: { code: 'DELETE_FAILED', message: 'Failed to delete profile picture.', details: error },
            };
        }
    }
}
exports.PostgresStaffRepository = PostgresStaffRepository;
