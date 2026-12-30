"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PostgresEventsRepository = void 0;
const pg_client_1 = require("../../lib/postgres/pg.client");
const event_types_1 = require("../../services/events/event.types");
const activity_log_service_1 = require("../../services/activity-logs/activity-log.service");
const geo_1 = require("../../utils/geo");
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_PARTICIPANT_FLOW = {
    applied: ['confirmed', 'participated', 'donated', 'no_show', 'cancelled'],
    confirmed: ['participated', 'donated', 'no_show', 'cancelled'],
    participated: ['donated', 'no_show'],
    donated: ['participated', 'no_show'],
    no_show: ['confirmed', 'participated'],
    cancelled: [],
};
function toIsoDate(value) {
    if (!value)
        return '';
    if (value instanceof Date)
        return value.toISOString().slice(0, 10);
    const str = String(value);
    return str.length >= 10 ? str.slice(0, 10) : str;
}
function toIsoTimestamp(value) {
    if (!value)
        return null;
    if (value instanceof Date)
        return value.toISOString();
    return String(value);
}
function toTimeString(value) {
    if (value == null)
        return null;
    const str = String(value).trim();
    if (!str)
        return null;
    return str.length >= 5 ? str.slice(0, 5) : str;
}
function toNumberOrNull(value) {
    if (value == null || value === '')
        return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}
function normalizeExtraData(extraData) {
    if (!extraData || typeof extraData !== 'object' || Array.isArray(extraData)) {
        return {};
    }
    return { ...extraData };
}
function getTargetDonation(extraData) {
    if (!extraData || typeof extraData !== 'object' || Array.isArray(extraData))
        return 0;
    const raw = extraData.target_donation ?? extraData.target_bags;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
}
function isPublishedVisibility(event) {
    return (event.status === 'published' &&
        event.setup_status === 'complete' &&
        (event.visibility === 'public' || event.is_public === true));
}
function mapEventRow(row) {
    const reqFirst = row.req_first_name != null ? String(row.req_first_name).trim() : '';
    const reqLast = row.req_last_name != null ? String(row.req_last_name).trim() : '';
    const reqUserId = row.requested_by_user_id ? String(row.requested_by_user_id) : null;
    const hasRequesterJoin = row.req_first_name !== undefined || row.req_last_name !== undefined;
    const extra = normalizeExtraData(row.extra_data);
    const attachments = Array.isArray(row.post_event_attachments)
        ? row.post_event_attachments.map(String)
        : [];
    return {
        id: String(row.id),
        org_id: String(row.org_id),
        title: String(row.title),
        address: row.address == null ? null : String(row.address),
        type: String(row.type),
        event_date: toIsoDate(row.event_date),
        start_time: toTimeString(row.start_time),
        end_time: toTimeString(row.end_time),
        description: row.description == null ? null : String(row.description),
        image_url: row.image_url == null ? null : String(row.image_url),
        extra_data: extra,
        status: String(row.status),
        setup_status: String(row.setup_status),
        setup_completed_at: toIsoTimestamp(row.setup_completed_at),
        creation_method: String(row.creation_method || 'manual'),
        plotting_calendar_id: row.plotting_calendar_id ? String(row.plotting_calendar_id) : null,
        hosting_organization: row.hosting_organization == null ? null : String(row.hosting_organization),
        visibility: String(row.visibility || 'internal'),
        requested_by_user_id: reqUserId,
        requested_by: reqUserId && hasRequesterJoin
            ? {
                id: reqUserId,
                first_name: reqFirst,
                last_name: reqLast,
                full_name: [reqFirst, reqLast].filter(Boolean).join(' ').trim() || 'Unknown creator',
            }
            : null,
        latest_approval: null,
        requested_at: toIsoTimestamp(row.requested_at) ?? new Date().toISOString(),
        approved_at: toIsoTimestamp(row.approved_at),
        rejected_at: toIsoTimestamp(row.rejected_at),
        rescheduled_at: toIsoTimestamp(row.rescheduled_at),
        completed_at: toIsoTimestamp(row.completed_at),
        actual_collected_bags: toNumberOrNull(row.actual_collected_bags),
        actual_donors: toNumberOrNull(row.actual_donors),
        wastage_units: toNumberOrNull(row.wastage_units),
        post_event_notes: row.post_event_notes == null ? null : String(row.post_event_notes),
        post_event_attachments: attachments,
        is_public: Boolean(row.is_public),
        coverage_area_id: row.coverage_area_id ? String(row.coverage_area_id) : null,
        coverage_area_psgc_code: row.coverage_area_psgc_code == null ? null : String(row.coverage_area_psgc_code),
        coverage_area_boundary_id: row.coverage_area_boundary_id == null ? null : String(row.coverage_area_boundary_id),
        coverage_area_name: row.coverage_area_name == null ? null : String(row.coverage_area_name),
        coverage_area_province: row.coverage_area_province == null ? null : String(row.coverage_area_province),
        coverage_area_municipality: row.coverage_area_municipality == null ? null : String(row.coverage_area_municipality),
        coverage_area_barangay: row.coverage_area_barangay == null ? null : String(row.coverage_area_barangay),
        coverage_area_normalized_key: row.coverage_area_normalized_key == null ? null : String(row.coverage_area_normalized_key),
        created_by: row.created_by ? String(row.created_by) : null,
        updated_by: row.updated_by ? String(row.updated_by) : null,
        latitude: toNumberOrNull(row.latitude),
        longitude: toNumberOrNull(row.longitude),
        map_location_label: row.map_location_label == null ? null : String(row.map_location_label),
        map_place_id: row.map_place_id == null ? null : String(row.map_place_id),
        map_address: row.map_address == null ? null : String(row.map_address),
        created_at: toIsoTimestamp(row.created_at) ?? new Date().toISOString(),
        updated_at: toIsoTimestamp(row.updated_at) ?? new Date().toISOString(),
        ...(row.applicants_count !== undefined ? { applicants_count: Number(row.applicants_count) || 0 } : {}),
        ...(row.is_joined !== undefined ? { is_joined: Boolean(row.is_joined) } : {}),
    };
}
function mapParticipantRow(row) {
    return {
        id: String(row.id),
        org_id: String(row.org_id),
        event_id: String(row.event_id),
        participant_type: String(row.participant_type),
        participant_user_id: row.participant_user_id ? String(row.participant_user_id) : null,
        participant_donor_id: row.participant_donor_id ? String(row.participant_donor_id) : null,
        status: String(row.status),
        applied_at: toIsoTimestamp(row.applied_at) ?? new Date().toISOString(),
        confirmed_at: toIsoTimestamp(row.confirmed_at),
        participated_at: toIsoTimestamp(row.participated_at),
        donated_at: toIsoTimestamp(row.donated_at),
        notes: row.notes == null ? null : String(row.notes),
        created_at: toIsoTimestamp(row.created_at) ?? new Date().toISOString(),
        updated_at: toIsoTimestamp(row.updated_at) ?? new Date().toISOString(),
    };
}
function mapStaffRow(row) {
    return {
        id: String(row.id),
        org_id: String(row.org_id),
        event_id: String(row.event_id),
        user_id: String(row.user_id),
        assignment_role: String(row.assignment_role),
        notes: row.notes == null ? null : String(row.notes),
        created_at: toIsoTimestamp(row.created_at) ?? new Date().toISOString(),
        updated_at: toIsoTimestamp(row.updated_at) ?? new Date().toISOString(),
    };
}
function canViewOrgEvent(actor, event) {
    if (event.org_id !== actor.org_id) {
        return isPublishedVisibility(event);
    }
    if ((0, event_types_1.hasRoleAtLeast)(actor, 'admin') || (0, event_types_1.hasPermission)(actor, 'events.read')) {
        return true;
    }
    if (event.requested_by_user_id === actor.id) {
        return true;
    }
    if (!(0, event_types_1.hasRoleAtLeast)(actor, 'staff') && !event.is_public) {
        return false;
    }
    const geoScopeRaw = normalizeExtraData(event.extra_data).geo_scope;
    const geoScope = geoScopeRaw && typeof geoScopeRaw === 'object' && !Array.isArray(geoScopeRaw)
        ? geoScopeRaw
        : null;
    return (0, event_types_1.isGeoAreaMatch)(actor.geographic_area, geoScope);
}
function canEditEvent(actor, event) {
    return (event.org_id === actor.org_id &&
        (event.requested_by_user_id === actor.id ||
            (0, event_types_1.hasRoleAtLeast)(actor, 'coordinator') ||
            (0, event_types_1.hasPermission)(actor, 'events.update')));
}
function canPublishEvent(actor) {
    return ((0, event_types_1.hasRoleAtLeast)(actor, 'coordinator') ||
        (0, event_types_1.hasPermission)(actor, 'events.approve') ||
        ((0, event_types_1.hasPermission)(actor, 'events.update') && (0, event_types_1.hasRoleAtLeast)(actor, 'admin')));
}
function canCancelEvent(actor) {
    return canPublishEvent(actor) || (0, event_types_1.hasPermission)(actor, 'events.update');
}
function validatePublishReadiness(event) {
    const missing = [];
    if (!event.title?.trim())
        missing.push('Event title');
    if (!event.type)
        missing.push('Event type');
    if (!event.event_date)
        missing.push('Event date');
    if (!event.hosting_organization?.trim())
        missing.push('Hosting organization');
    if (!event.coverage_area_boundary_id && !event.coverage_area_municipality) {
        missing.push('Event Area (City / Municipality)');
    }
    if (missing.length > 0) {
        return {
            data: null,
            error: (0, event_types_1.toServiceError)('EVENT_SETUP_INCOMPLETE', 'Please complete the required fields before publishing.', { missing }),
        };
    }
    return { data: true, error: null };
}
async function safeInsertSystemLog(client, params) {
    try {
        await client.query(`INSERT INTO public.system_logs (org_id, user_id, category, action_type, entity_type, entity_id, payload, notes, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)`, [
            params.org_id,
            params.user_id ?? null,
            params.category,
            params.action_type,
            params.entity_type,
            params.entity_id ?? null,
            JSON.stringify(params.payload ?? {}),
            params.notes ?? null,
            params.status ?? null,
        ]);
    }
    catch {
        // Non-fatal if system_logs is not yet provisioned
    }
}
async function safeInsertNotification(client, params) {
    try {
        await client.query(`INSERT INTO public.notifications (org_id, user_id, created_by_user_id, type, title, message, data, priority)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`, [
            params.org_id,
            params.user_id ?? null,
            params.actor_user_id ?? null,
            params.type,
            params.title,
            params.message,
            JSON.stringify(params.data ?? {}),
            params.priority ?? 'normal',
        ]);
    }
    catch {
        // Non-fatal if notifications is not yet provisioned
    }
}
class PostgresEventsRepository {
    async autoMatchCoverageArea(orgId, candidate, client) {
        if (candidate.coverage_area_id && UUID_REGEX.test(candidate.coverage_area_id)) {
            return candidate.coverage_area_id;
        }
        const executor = client ?? (0, pg_client_1.getPostgresPool)();
        const psgc = candidate.coverage_area_psgc_code?.trim() || null;
        const normKey = candidate.coverage_area_normalized_key?.trim() || null;
        const muni = candidate.coverage_area_municipality?.trim() || null;
        if (!psgc && !normKey && !muni)
            return null;
        try {
            const res = await executor.query(`SELECT id
         FROM public.organization_coverage_areas
         WHERE org_id = $1
           AND (
             ($2::text IS NOT NULL AND psgc_code = $2)
             OR ($3::text IS NOT NULL AND normalized_area_key = $3)
             OR ($4::text IS NOT NULL AND lower(area_name) = lower($4))
           )
         ORDER BY
           CASE
             WHEN $2::text IS NOT NULL AND psgc_code = $2 THEN 0
             WHEN $3::text IS NOT NULL AND normalized_area_key = $3 THEN 1
             ELSE 2
           END
         LIMIT 1`, [orgId, psgc, normKey, muni]);
            return res.rows[0]?.id ? String(res.rows[0].id) : null;
        }
        catch {
            return null;
        }
    }
    async validateWindow(event, client) {
        if (!event.start_time || !event.end_time)
            return { data: true, error: null };
        const executor = client ?? (0, pg_client_1.getPostgresPool)();
        let settings = null;
        try {
            const settingsRes = await executor.query(`SELECT event_request_advance_days, max_events_per_day, allow_weekend_events,
                prevent_double_booking_same_day, banned_days_of_week, banned_specific_dates
         FROM public.organization_settings
         WHERE org_id = $1
         LIMIT 1`, [event.org_id]);
            settings = settingsRes.rows[0] ?? null;
        }
        catch {
            // Table may not exist on older DBs; allow default scheduling
            return { data: true, error: null };
        }
        if (!settings)
            return { data: true, error: null };
        const advanceDays = Number(settings.event_request_advance_days ?? 0);
        const today = new Date();
        const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
        const [y, m, d] = event.event_date.split('-').map(Number);
        const eventUtc = Date.UTC(y, m - 1, d);
        const daysDiff = Math.round((eventUtc - todayUtc) / 86400000);
        if (advanceDays > 0 && daysDiff < advanceDays) {
            return {
                data: null,
                error: (0, event_types_1.toServiceError)('ADVANCE_DAYS_VIOLATION', `Event must be created at least ${advanceDays} days in advance.`),
            };
        }
        const dayOfWeek = new Date(eventUtc).getUTCDay();
        const bannedDays = Array.isArray(settings.banned_days_of_week)
            ? settings.banned_days_of_week.map(Number)
            : [];
        if (bannedDays.includes(dayOfWeek)) {
            return {
                data: null,
                error: (0, event_types_1.toServiceError)('BANNED_DAY_VIOLATION', 'Selected event day is not allowed by organization settings.'),
            };
        }
        const bannedDates = new Set((Array.isArray(settings.banned_specific_dates) ? settings.banned_specific_dates : []).map((v) => String(v).trim()));
        if (bannedDates.has(event.event_date)) {
            return {
                data: null,
                error: (0, event_types_1.toServiceError)('BANNED_DATE_VIOLATION', 'Selected event date is blocked by organization settings.'),
            };
        }
        if (settings.allow_weekend_events === false && (dayOfWeek === 0 || dayOfWeek === 6)) {
            return {
                data: null,
                error: (0, event_types_1.toServiceError)('WEEKEND_NOT_ALLOWED', 'Weekend events are not allowed for this organization.'),
            };
        }
        if (event.creation_method === 'plotting_calendar') {
            return { data: true, error: null };
        }
        const sameDayRes = await executor.query(`SELECT id, start_time, end_time
       FROM public.events
       WHERE org_id = $1
         AND event_date = $2::date
         AND status IN ('plotted', 'needs_details', 'scheduled', 'published', 'ongoing')
         AND ($3::uuid IS NULL OR id <> $3::uuid)`, [event.org_id, event.event_date, event.id && UUID_REGEX.test(event.id) ? event.id : null]);
        const maxPerDay = Number(settings.max_events_per_day ?? 10);
        if (maxPerDay > 0 && sameDayRes.rows.length >= maxPerDay) {
            return {
                data: null,
                error: (0, event_types_1.toServiceError)('MAX_EVENTS_PER_DAY_EXCEEDED', 'Maximum events per day has been reached.'),
            };
        }
        if (settings.prevent_double_booking_same_day === true) {
            const toMinutes = (t) => {
                const [hh, mm] = t.split(':').map(Number);
                return (hh || 0) * 60 + (mm || 0);
            };
            const startMin = toMinutes(event.start_time);
            const endMin = toMinutes(event.end_time);
            const overlap = sameDayRes.rows.some((row) => {
                const es = toTimeString(row.start_time);
                const ee = toTimeString(row.end_time);
                if (!es || !ee)
                    return false;
                return startMin < toMinutes(ee) && endMin > toMinutes(es);
            });
            if (overlap) {
                return {
                    data: null,
                    error: (0, event_types_1.toServiceError)('DOUBLE_BOOKING_NOT_ALLOWED', 'Event time conflicts with an existing event.'),
                };
            }
        }
        return { data: true, error: null };
    }
    async listEvents(actor, filter = {}) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const params = [actor.org_id];
            const conditions = [];
            if (filter.include_public) {
                conditions.push(`(e.org_id = $1 OR (e.status = 'published' AND e.setup_status = 'complete' AND (e.visibility = 'public' OR e.is_public = TRUE)))`);
            }
            else {
                conditions.push('e.org_id = $1');
            }
            if (filter.statuses?.length) {
                params.push(filter.statuses);
                conditions.push(`e.status = ANY($${params.length}::text[])`);
            }
            if (filter.setup_statuses?.length) {
                params.push(filter.setup_statuses);
                conditions.push(`e.setup_status = ANY($${params.length}::text[])`);
            }
            if (filter.creation_methods?.length) {
                params.push(filter.creation_methods);
                conditions.push(`e.creation_method = ANY($${params.length}::text[])`);
            }
            if (filter.types?.length) {
                params.push(filter.types);
                conditions.push(`e.type = ANY($${params.length}::text[])`);
            }
            if (filter.from_date) {
                params.push(filter.from_date);
                conditions.push(`e.event_date >= $${params.length}::date`);
            }
            if (filter.to_date) {
                params.push(filter.to_date);
                conditions.push(`e.event_date <= $${params.length}::date`);
            }
            if (filter.requested_by_user_id) {
                params.push(filter.requested_by_user_id);
                conditions.push(`e.requested_by_user_id = $${params.length}::uuid`);
            }
            if (filter.hosting_organization?.trim()) {
                params.push(`%${filter.hosting_organization.trim()}%`);
                conditions.push(`e.hosting_organization ILIKE $${params.length}`);
            }
            if (filter.search?.trim()) {
                params.push(`%${filter.search.trim()}%`);
                conditions.push(`(e.title ILIKE $${params.length}
            OR COALESCE(e.address, '') ILIKE $${params.length}
            OR COALESCE(e.description, '') ILIKE $${params.length}
            OR COALESCE(e.hosting_organization, '') ILIKE $${params.length}
            OR COALESCE(e.coverage_area_name, '') ILIKE $${params.length}
            OR COALESCE(e.extra_data->>'campaign_title', '') ILIKE $${params.length})`);
            }
            const limit = Math.max(1, Math.min(200, filter.limit ?? 50));
            const offset = Math.max(0, filter.offset ?? 0);
            params.push(limit, offset);
            const res = await pool.query(`SELECT e.*, u.first_name AS req_first_name, u.last_name AS req_last_name
         FROM public.events e
         LEFT JOIN public.users u ON u.id = e.requested_by_user_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY e.event_date DESC, e.start_time ASC NULLS LAST
         LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
            const events = res.rows
                .map((r) => mapEventRow(r))
                .filter((e) => canViewOrgEvent(actor, e));
            return { data: events, error: null };
        }
        catch (error) {
            return {
                data: null,
                error: (0, event_types_1.toServiceError)('EVENT_LIST_FAILED', 'Failed to list events.', undefined),
            };
        }
    }
    async listPublicEvents(filter = {}) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const params = [];
            const conditions = [
                `e.status = 'published'`,
                `e.setup_status = 'complete'`,
                `(e.visibility = 'public' OR e.is_public = TRUE)`,
            ];
            if (filter.from_date) {
                params.push(filter.from_date);
                conditions.push(`e.event_date >= $${params.length}::date`);
            }
            if (filter.to_date) {
                params.push(filter.to_date);
                conditions.push(`e.event_date <= $${params.length}::date`);
            }
            if (filter.types?.length) {
                params.push(filter.types);
                conditions.push(`e.type = ANY($${params.length}::text[])`);
            }
            if (filter.province?.trim()) {
                params.push(filter.province.trim().toLowerCase());
                conditions.push(`(lower(COALESCE(e.coverage_area_province, '')) = $${params.length}
            OR lower(COALESCE(e.extra_data->>'province', '')) = $${params.length})`);
            }
            if (filter.city?.trim()) {
                params.push(filter.city.trim().toLowerCase());
                conditions.push(`(lower(COALESCE(e.coverage_area_municipality, '')) = $${params.length}
            OR lower(COALESCE(e.extra_data->>'city', '')) = $${params.length}
            OR lower(COALESCE(e.extra_data->>'municipality', '')) = $${params.length})`);
            }
            if (filter.search?.trim()) {
                params.push(`%${filter.search.trim()}%`);
                conditions.push(`(e.title ILIKE $${params.length}
            OR COALESCE(e.address, '') ILIKE $${params.length}
            OR COALESCE(e.description, '') ILIKE $${params.length}
            OR COALESCE(e.hosting_organization, '') ILIKE $${params.length})`);
            }
            const limit = Math.max(1, Math.min(100, filter.limit ?? 50));
            const offset = Math.max(0, filter.offset ?? 0);
            params.push(limit, offset);
            const res = await pool.query(`SELECT e.id, e.org_id, e.title, e.address, e.type, e.event_date, e.start_time, e.end_time,
                e.description, e.image_url, e.status, e.setup_status, e.creation_method,
                e.hosting_organization, e.visibility, e.is_public,
                e.coverage_area_id, e.coverage_area_name, e.coverage_area_province,
                e.coverage_area_municipality, e.coverage_area_barangay,
                e.latitude, e.longitude, e.map_location_label, e.map_address,
                jsonb_strip_nulls(jsonb_build_object(
                  'target_donation', e.extra_data->'target_donation',
                  'accepted_blood_types', e.extra_data->'accepted_blood_types',
                  'allow_donor_signup', e.extra_data->'allow_donor_signup',
                  'public_registration_enabled', e.extra_data->'public_registration_enabled',
                  'public_notes', e.extra_data->'public_notes',
                  'province', e.extra_data->'province',
                  'municipality', e.extra_data->'municipality',
                  'city', e.extra_data->'city',
                  'location', e.extra_data->'location'
                )) AS extra_data,
                e.created_at, e.updated_at
         FROM public.events e
         WHERE ${conditions.join(' AND ')}
         ORDER BY e.event_date ASC, e.start_time ASC NULLS LAST
         LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
            return { data: res.rows.map((r) => mapEventRow(r)), error: null };
        }
        catch {
            return {
                data: null,
                error: (0, event_types_1.toServiceError)('PUBLIC_EVENT_LIST_FAILED', 'Failed to fetch public events.'),
            };
        }
    }
    async getEventById(eventId, actor) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const res = await pool.query(`SELECT e.*,
              u.first_name AS req_first_name,
              u.last_name AS req_last_name,
              (SELECT COUNT(*)::int FROM public.event_participants ep WHERE ep.event_id = e.id AND ep.status <> 'cancelled') AS applicants_count,
              CASE
                WHEN $2::uuid IS NULL THEN FALSE
                ELSE EXISTS (
                  SELECT 1 FROM public.event_participants ep2
                  WHERE ep2.event_id = e.id
                    AND ep2.status <> 'cancelled'
                    AND (ep2.participant_user_id = $2::uuid OR ep2.participant_donor_id = $2::uuid)
                )
              END AS is_joined
       FROM public.events e
       LEFT JOIN public.users u ON u.id = e.requested_by_user_id
       WHERE e.id = $1::uuid
       LIMIT 1`, [eventId, actor?.id ?? null]);
        if (!res.rows[0]) {
            return { data: null, error: (0, event_types_1.toServiceError)('EVENT_NOT_FOUND', 'Event was not found.') };
        }
        const event = mapEventRow(res.rows[0]);
        if (!actor) {
            if (!isPublishedVisibility(event)) {
                return { data: null, error: (0, event_types_1.toServiceError)('EVENT_NOT_VISIBLE', 'Event is not publicly visible.') };
            }
            return { data: event, error: null };
        }
        if (!canViewOrgEvent(actor, event)) {
            return {
                data: null,
                error: (0, event_types_1.toServiceError)('UNAUTHORIZED_ACCESS', 'You do not have permission to view this event. It belongs to another organization.'),
            };
        }
        return { data: event, error: null };
    }
    async createEvent(actor, input) {
        if (!actor.is_active) {
            return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'Inactive users cannot create events.') };
        }
        if (!(0, event_types_1.hasPermission)(actor, 'events.create') && !(0, event_types_1.hasRoleAtLeast)(actor, 'coordinator')) {
            return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'You do not have permission to create events.') };
        }
        if (input.org_id && input.org_id !== actor.org_id) {
            return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'You can only create events in your own organization.') };
        }
        const orgId = actor.org_id;
        let status = input.status ?? 'draft';
        let setupStatus = input.setup_status ?? (status === 'scheduled' || status === 'published' ? 'complete' : 'needs_details');
        let visibility = input.visibility ?? (status === 'published' || input.is_public ? 'public' : 'internal');
        let isPublic = input.is_public ?? visibility === 'public';
        if (status === 'published') {
            if (!canPublishEvent(actor)) {
                return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'You do not have permission to publish events.') };
            }
            setupStatus = 'complete';
            visibility = 'public';
            isPublic = true;
        }
        else if (status === 'scheduled') {
            setupStatus = 'complete';
            visibility = 'internal';
            isPublic = false;
        }
        else if (status === 'plotted' || status === 'needs_details') {
            setupStatus = 'needs_details';
            visibility = 'internal';
            isPublic = false;
        }
        const normalizedKey = (input.coverage_area_normalized_key ??
            (0, geo_1.normalizeGeoAreaKey)({
                region: null,
                province: input.coverage_area_province,
                municipality_or_city: input.coverage_area_municipality,
                barangay: input.coverage_area_barangay,
            })) ||
            null;
        const coverageAreaId = await this.autoMatchCoverageArea(orgId, {
            coverage_area_id: input.coverage_area_id ?? null,
            coverage_area_psgc_code: input.coverage_area_psgc_code ?? null,
            coverage_area_normalized_key: normalizedKey,
            coverage_area_municipality: input.coverage_area_municipality ?? null,
        });
        const windowCheck = await this.validateWindow({
            org_id: orgId,
            event_date: input.event_date,
            start_time: input.start_time ?? null,
            end_time: input.end_time ?? null,
            creation_method: input.creation_method ?? 'manual',
        });
        if (windowCheck.error)
            return { data: null, error: windowCheck.error };
        if (status === 'scheduled' || status === 'published') {
            const readiness = validatePublishReadiness({
                title: input.title,
                type: input.type,
                event_date: input.event_date,
                hosting_organization: input.hosting_organization ?? null,
                coverage_area_boundary_id: input.coverage_area_boundary_id ?? null,
                coverage_area_municipality: input.coverage_area_municipality ?? null,
            });
            if (readiness.error)
                return { data: null, error: readiness.error };
        }
        const pool = (0, pg_client_1.getPostgresPool)();
        const res = await pool.query(`INSERT INTO public.events (
         org_id, title, address, type, event_date, start_time, end_time, description, image_url,
         extra_data, status, setup_status, setup_completed_at, creation_method, plotting_calendar_id,
         hosting_organization, visibility, requested_by_user_id, is_public,
         coverage_area_id, coverage_area_psgc_code, coverage_area_boundary_id, coverage_area_name,
         coverage_area_province, coverage_area_municipality, coverage_area_barangay, coverage_area_normalized_key,
         latitude, longitude, map_location_label, map_place_id, map_address,
         created_by, updated_by
       ) VALUES (
         $1, $2, $3, $4, $5::date, $6::time, $7::time, $8, $9,
         $10::jsonb, $11, $12, $13::timestamptz, $14, $15::uuid,
         $16, $17, $18::uuid, $19,
         $20::uuid, $21, $22, $23,
         $24, $25, $26, $27,
         $28, $29, $30, $31, $32,
         $33::uuid, $34::uuid
       )
       RETURNING *`, [
            orgId,
            input.title,
            input.address ?? null,
            input.type,
            input.event_date,
            input.start_time ?? null,
            input.end_time ?? null,
            input.description ?? null,
            input.image_url ?? null,
            JSON.stringify(normalizeExtraData(input.extra_data)),
            status,
            setupStatus,
            setupStatus === 'complete' ? (input.setup_completed_at ?? new Date().toISOString()) : null,
            input.creation_method ?? 'manual',
            input.plotting_calendar_id ?? null,
            input.hosting_organization ?? null,
            visibility,
            input.requested_by_user_id ?? actor.id,
            isPublic,
            coverageAreaId,
            input.coverage_area_psgc_code ?? null,
            input.coverage_area_boundary_id ?? null,
            input.coverage_area_name ?? null,
            input.coverage_area_province ?? null,
            input.coverage_area_municipality ?? null,
            input.coverage_area_barangay ?? null,
            normalizedKey,
            input.latitude ?? null,
            input.longitude ?? null,
            input.map_location_label ?? null,
            input.map_place_id ?? null,
            input.map_address ?? null,
            input.created_by ?? actor.id,
            input.updated_by ?? actor.id,
        ]);
        const created = mapEventRow(res.rows[0]);
        await safeInsertSystemLog(pool, {
            org_id: created.org_id,
            user_id: actor.id,
            category: 'events',
            action_type: created.creation_method === 'plotting_calendar' ? 'event_plotted' : 'event_created',
            entity_type: 'event',
            entity_id: created.id,
            payload: {
                status: created.status,
                event_date: created.event_date,
                type: created.type,
                creation_method: created.creation_method,
            },
            status: created.status,
        });
        activity_log_service_1.ActivityLogService.recordActivityLog({
            orgId: created.org_id,
            actorUserId: actor.id,
            action: created.creation_method === 'plotting_calendar' ? 'event.plotted' : 'event.created',
            entityType: 'event',
            entityId: created.id,
            entityLabel: created.title,
            description: `Event "${created.title}" was ${created.creation_method === 'plotting_calendar' ? 'plotted' : 'created'}.`,
            metadata: {
                status: created.status,
                event_date: created.event_date,
                type: created.type,
                creation_method: created.creation_method,
            },
        });
        await safeInsertNotification(pool, {
            org_id: created.org_id,
            user_id: created.requested_by_user_id,
            actor_user_id: actor.id,
            type: created.creation_method === 'plotting_calendar' ? 'event.plotted' : 'event.created',
            title: created.creation_method === 'plotting_calendar' ? 'Event plotted' : 'Event created',
            message: `${created.title} is now ${created.status.replace(/_/g, ' ')}.`,
            data: { event_id: created.id, status: created.status, creation_method: created.creation_method },
        });
        return { data: created, error: null };
    }
    async quickCreateEvent(actor, input) {
        return this.createEvent(actor, {
            org_id: actor.org_id,
            title: input.title,
            address: input.venue_name || input.municipality || input.province || null,
            type: input.type,
            event_date: input.event_date,
            start_time: input.start_time ?? null,
            end_time: input.end_time ?? null,
            description: null,
            extra_data: {
                quick_setup: true,
                venue_name: input.venue_name ?? null,
                province: input.province ?? null,
                municipality: input.municipality ?? null,
                location: input.venue_name || input.municipality || input.province || null,
            },
            status: 'draft',
            setup_status: 'needs_details',
            creation_method: 'manual',
            hosting_organization: input.hosting_organization ?? null,
            coverage_area_province: input.province ?? null,
            coverage_area_municipality: input.municipality ?? null,
            requested_by_user_id: actor.id,
            created_by: actor.id,
            updated_by: actor.id,
        });
    }
    async completeEventDetails(actor, eventId, input) {
        const existingResult = await this.getEventById(eventId, actor);
        if (existingResult.error || !existingResult.data)
            return { data: null, error: existingResult.error };
        const existing = existingResult.data;
        if (!canEditEvent(actor, existing)) {
            return {
                data: null,
                error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'You do not have permission to complete this event setup.'),
            };
        }
        const extraData = {
            ...normalizeExtraData(existing.extra_data),
            ...normalizeExtraData(input.extra_data),
        };
        const action = input.status_action ?? 'pending_setup';
        let status = existing.status;
        let setupStatus = existing.setup_status;
        let visibility = input.visibility ?? existing.visibility;
        let isPublic = typeof input.is_public === 'boolean' ? input.is_public : existing.is_public;
        if (action === 'draft') {
            status = existing.creation_method === 'plotting_calendar' ? 'plotted' : 'draft';
            setupStatus = 'needs_details';
            visibility = 'internal';
            isPublic = false;
        }
        else if (action === 'pending_setup') {
            status = 'needs_details';
            setupStatus = 'pending_setup';
            visibility = 'internal';
            isPublic = false;
        }
        else if (action === 'scheduled') {
            status = 'scheduled';
            setupStatus = 'complete';
            visibility = 'internal';
            isPublic = false;
        }
        else if (action === 'publish') {
            if (!canPublishEvent(actor)) {
                return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'You do not have permission to publish events.') };
            }
            status = 'published';
            setupStatus = 'complete';
            visibility = 'public';
            isPublic = true;
            extraData.public_registration_enabled = true;
            extraData.allow_donor_signup = true;
        }
        if (!(0, event_types_1.canTransitionEventStatus)(existing.status, status)) {
            return {
                data: null,
                error: (0, event_types_1.toServiceError)('INVALID_STATUS_TRANSITION', `Invalid status transition: ${existing.status} -> ${status}.`),
            };
        }
        const merged = {
            title: input.title ?? existing.title,
            type: input.type ?? existing.type,
            event_date: input.event_date ?? existing.event_date,
            start_time: input.start_time !== undefined ? input.start_time : existing.start_time,
            end_time: input.end_time !== undefined ? input.end_time : existing.end_time,
            address: input.address !== undefined ? input.address : existing.address,
            description: input.description !== undefined ? input.description : existing.description,
            image_url: input.image_url !== undefined ? input.image_url : existing.image_url,
            hosting_organization: input.hosting_organization !== undefined
                ? input.hosting_organization
                : existing.hosting_organization,
            coverage_area_id: input.coverage_area_id !== undefined ? input.coverage_area_id : existing.coverage_area_id,
            coverage_area_psgc_code: input.coverage_area_psgc_code !== undefined
                ? input.coverage_area_psgc_code
                : existing.coverage_area_psgc_code,
            coverage_area_boundary_id: input.coverage_area_boundary_id !== undefined
                ? input.coverage_area_boundary_id
                : existing.coverage_area_boundary_id,
            coverage_area_name: input.coverage_area_name !== undefined
                ? input.coverage_area_name
                : existing.coverage_area_name,
            coverage_area_province: input.coverage_area_province !== undefined
                ? input.coverage_area_province
                : existing.coverage_area_province,
            coverage_area_municipality: input.coverage_area_municipality !== undefined
                ? input.coverage_area_municipality
                : existing.coverage_area_municipality,
            coverage_area_barangay: input.coverage_area_barangay !== undefined
                ? input.coverage_area_barangay
                : existing.coverage_area_barangay,
            coverage_area_normalized_key: input.coverage_area_normalized_key !== undefined
                ? input.coverage_area_normalized_key
                : existing.coverage_area_normalized_key,
            latitude: input.latitude !== undefined ? input.latitude : existing.latitude,
            longitude: input.longitude !== undefined ? input.longitude : existing.longitude,
            map_location_label: input.map_location_label !== undefined
                ? input.map_location_label
                : existing.map_location_label,
            map_place_id: input.map_place_id !== undefined ? input.map_place_id : existing.map_place_id,
            map_address: input.map_address !== undefined ? input.map_address : existing.map_address,
        };
        if (!merged.coverage_area_normalized_key) {
            merged.coverage_area_normalized_key =
                (0, geo_1.normalizeGeoAreaKey)({
                    region: null,
                    province: merged.coverage_area_province,
                    municipality_or_city: merged.coverage_area_municipality,
                    barangay: merged.coverage_area_barangay,
                }) || null;
        }
        const pool = (0, pg_client_1.getPostgresPool)();
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const matchedCoverageId = await this.autoMatchCoverageArea(actor.org_id, merged, client);
            const windowCheck = await this.validateWindow({
                id: eventId,
                org_id: actor.org_id,
                event_date: merged.event_date,
                start_time: merged.start_time,
                end_time: merged.end_time,
                creation_method: existing.creation_method,
            }, client);
            if (windowCheck.error) {
                await client.query('ROLLBACK');
                return { data: null, error: windowCheck.error };
            }
            if (status === 'scheduled' || status === 'published') {
                const readiness = validatePublishReadiness(merged);
                if (readiness.error) {
                    await client.query('ROLLBACK');
                    return { data: null, error: readiness.error };
                }
            }
            const updateRes = await client.query(`UPDATE public.events SET
           title = $3,
           type = $4,
           event_date = $5::date,
           start_time = $6::time,
           end_time = $7::time,
           address = $8,
           description = $9,
           image_url = $10,
           extra_data = $11::jsonb,
           status = $12,
           setup_status = $13,
           setup_completed_at = $14::timestamptz,
           visibility = $15,
           is_public = $16,
           hosting_organization = $17,
           coverage_area_id = $18::uuid,
           coverage_area_psgc_code = $19,
           coverage_area_boundary_id = $20,
           coverage_area_name = $21,
           coverage_area_province = $22,
           coverage_area_municipality = $23,
           coverage_area_barangay = $24,
           coverage_area_normalized_key = $25,
           latitude = $26,
           longitude = $27,
           map_location_label = $28,
           map_place_id = $29,
           map_address = $30,
           updated_by = $31::uuid
         WHERE id = $1::uuid AND org_id = $2::uuid
         RETURNING *`, [
                eventId,
                actor.org_id,
                merged.title,
                merged.type,
                merged.event_date,
                merged.start_time,
                merged.end_time,
                merged.address,
                merged.description,
                merged.image_url,
                JSON.stringify(extraData),
                status,
                setupStatus,
                setupStatus === 'complete' ? (existing.setup_completed_at ?? new Date().toISOString()) : null,
                visibility,
                isPublic,
                merged.hosting_organization,
                matchedCoverageId,
                merged.coverage_area_psgc_code,
                merged.coverage_area_boundary_id,
                merged.coverage_area_name,
                merged.coverage_area_province,
                merged.coverage_area_municipality,
                merged.coverage_area_barangay,
                merged.coverage_area_normalized_key,
                merged.latitude,
                merged.longitude,
                merged.map_location_label,
                merged.map_place_id,
                merged.map_address,
                actor.id,
            ]);
            if (!updateRes.rows[0]) {
                await client.query('ROLLBACK');
                return { data: null, error: (0, event_types_1.toServiceError)('EVENT_NOT_FOUND', 'Event not found.') };
            }
            if (Array.isArray(input.assigned_staff_ids)) {
                const uniqueStaffIds = Array.from(new Set(input.assigned_staff_ids.filter((id) => UUID_REGEX.test(id))));
                await client.query(`DELETE FROM public.event_staff WHERE event_id = $1::uuid AND org_id = $2::uuid`, [
                    eventId,
                    actor.org_id,
                ]);
                if (uniqueStaffIds.length > 0) {
                    const values = [actor.org_id, eventId];
                    const tuples = uniqueStaffIds.map((userId, idx) => {
                        values.push(userId, idx === 0 ? 'lead' : 'staff', idx === 0 ? 'Assigned during event planning.' : null);
                        const base = values.length - 2;
                        return `($1::uuid, $2::uuid, $${base}::uuid, $${base + 1}, $${base + 2})`;
                    });
                    await client.query(`INSERT INTO public.event_staff (org_id, event_id, user_id, assignment_role, notes)
             VALUES ${tuples.join(', ')}
             ON CONFLICT (event_id, user_id) DO UPDATE SET assignment_role = EXCLUDED.assignment_role`, values);
                }
            }
            await client.query('COMMIT');
            const updated = mapEventRow(updateRes.rows[0]);
            await safeInsertSystemLog(pool, {
                org_id: updated.org_id,
                user_id: actor.id,
                category: 'events',
                action_type: updated.status === 'published' ? 'event_published' : 'event_details_completed',
                entity_type: 'event',
                entity_id: updated.id,
                payload: {
                    before_setup_status: existing.setup_status,
                    after_setup_status: updated.setup_status,
                    before_status: existing.status,
                    after_status: updated.status,
                    action,
                },
                status: updated.status,
            });
            activity_log_service_1.ActivityLogService.recordActivityLog({
                orgId: updated.org_id,
                actorUserId: actor.id,
                action: updated.status === 'published' ? 'event.published' : 'event.details_completed',
                entityType: 'event',
                entityId: updated.id,
                entityLabel: updated.title,
                description: `Event "${updated.title}" was ${updated.status === 'published' ? 'published' : 'completed in setup'}.`,
                metadata: { before_status: existing.status, after_status: updated.status },
            });
            await safeInsertNotification(pool, {
                org_id: updated.org_id,
                user_id: updated.requested_by_user_id,
                actor_user_id: actor.id,
                type: updated.status === 'published' ? 'event.published' : 'event.setup_updated',
                title: updated.status === 'published' ? 'Event published' : 'Event details updated',
                message: `${updated.title} is now ${updated.status.replace(/_/g, ' ')}.`,
                data: { event_id: updated.id, status: updated.status, setup_status: updated.setup_status },
            });
            return { data: updated, error: null };
        }
        catch {
            await client.query('ROLLBACK');
            return {
                data: null,
                error: (0, event_types_1.toServiceError)('EVENT_COMPLETE_DETAILS_FAILED', 'Failed to save event setup details.'),
            };
        }
        finally {
            client.release();
        }
    }
    async setEventStatus(actor, eventId, input) {
        const existingResult = await this.getEventById(eventId, actor);
        if (existingResult.error || !existingResult.data)
            return { data: null, error: existingResult.error };
        const existing = existingResult.data;
        if (existing.org_id !== actor.org_id) {
            return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'Cannot update events from a different organization.') };
        }
        if (!canEditEvent(actor, existing)) {
            return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'You do not have permission to update this event status.') };
        }
        if (!(0, event_types_1.canTransitionEventStatus)(existing.status, input.status)) {
            return {
                data: null,
                error: (0, event_types_1.toServiceError)('INVALID_STATUS_TRANSITION', `Invalid status transition: ${existing.status} -> ${input.status}.`),
            };
        }
        let setupStatus = existing.setup_status;
        let visibility = existing.visibility;
        let isPublic = existing.is_public;
        if (input.status === 'scheduled') {
            setupStatus = 'complete';
            visibility = 'internal';
            isPublic = false;
        }
        else if (input.status === 'published') {
            if (!canPublishEvent(actor)) {
                return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'You do not have permission to publish events.') };
            }
            setupStatus = 'complete';
            visibility = 'public';
            isPublic = true;
        }
        else if (input.status === 'cancelled') {
            if (!canCancelEvent(actor)) {
                return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'You do not have permission to cancel events.') };
            }
        }
        if (input.status === 'scheduled' || input.status === 'published') {
            const readiness = validatePublishReadiness(existing);
            if (readiness.error)
                return { data: null, error: readiness.error };
        }
        const pool = (0, pg_client_1.getPostgresPool)();
        const res = await pool.query(`UPDATE public.events
       SET status = $3,
           setup_status = $4,
           visibility = $5,
           is_public = $6,
           updated_by = $7::uuid
       WHERE id = $1::uuid AND org_id = $2::uuid
       RETURNING *`, [eventId, actor.org_id, input.status, setupStatus, visibility, isPublic, actor.id]);
        if (!res.rows[0]) {
            return { data: null, error: (0, event_types_1.toServiceError)('EVENT_STATUS_UPDATE_FAILED', 'Failed to update event status.') };
        }
        const updated = mapEventRow(res.rows[0]);
        await safeInsertSystemLog(pool, {
            org_id: updated.org_id,
            user_id: actor.id,
            category: 'events',
            action_type: 'event_status_updated',
            entity_type: 'event',
            entity_id: updated.id,
            payload: { before_status: existing.status, after_status: updated.status, notes: input.notes ?? null },
            notes: input.notes ?? null,
            status: updated.status,
        });
        activity_log_service_1.ActivityLogService.recordActivityLog({
            orgId: updated.org_id,
            actorUserId: actor.id,
            action: 'event.status_updated',
            entityType: 'event',
            entityId: updated.id,
            entityLabel: updated.title,
            description: `Event "${updated.title}" status changed from ${existing.status} to ${updated.status}.`,
            metadata: { before_status: existing.status, after_status: updated.status, notes: input.notes ?? null },
        });
        await safeInsertNotification(pool, {
            org_id: updated.org_id,
            user_id: updated.requested_by_user_id,
            actor_user_id: actor.id,
            type: 'event.status_updated',
            title: 'Event status updated',
            message: `${updated.title} changed from ${existing.status} to ${updated.status}.`,
            data: { event_id: updated.id, from_status: existing.status, to_status: updated.status },
        });
        return { data: updated, error: null };
    }
    async updateEvent(actor, eventId, input) {
        const existingResult = await this.getEventById(eventId, actor);
        if (existingResult.error || !existingResult.data)
            return { data: null, error: existingResult.error };
        const existing = existingResult.data;
        if (!canEditEvent(actor, existing)) {
            return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'You do not have permission to update this event.') };
        }
        const nextStatus = input.status ?? existing.status;
        if (!(0, event_types_1.canTransitionEventStatus)(existing.status, nextStatus)) {
            return {
                data: null,
                error: (0, event_types_1.toServiceError)('INVALID_STATUS_TRANSITION', `Invalid status transition: ${existing.status} -> ${nextStatus}.`),
            };
        }
        const mergedExtra = input.extra_data
            ? { ...normalizeExtraData(existing.extra_data), ...normalizeExtraData(input.extra_data) }
            : existing.extra_data;
        const merged = {
            title: input.title ?? existing.title,
            address: input.address !== undefined ? input.address : existing.address,
            type: input.type ?? existing.type,
            event_date: input.event_date ?? existing.event_date,
            start_time: input.start_time !== undefined ? input.start_time : existing.start_time,
            end_time: input.end_time !== undefined ? input.end_time : existing.end_time,
            description: input.description !== undefined ? input.description : existing.description,
            image_url: input.image_url !== undefined ? input.image_url : existing.image_url,
            extra_data: mergedExtra,
            status: nextStatus,
            setup_status: input.setup_status ?? existing.setup_status,
            setup_completed_at: input.setup_completed_at !== undefined ? input.setup_completed_at : existing.setup_completed_at,
            hosting_organization: input.hosting_organization !== undefined ? input.hosting_organization : existing.hosting_organization,
            visibility: input.visibility ?? existing.visibility,
            is_public: input.is_public ?? existing.is_public,
            completed_at: input.completed_at !== undefined ? input.completed_at : existing.completed_at,
            actual_collected_bags: input.actual_collected_bags !== undefined ? input.actual_collected_bags : existing.actual_collected_bags,
            actual_donors: input.actual_donors !== undefined ? input.actual_donors : existing.actual_donors,
            wastage_units: input.wastage_units !== undefined ? input.wastage_units : existing.wastage_units,
            post_event_notes: input.post_event_notes !== undefined ? input.post_event_notes : existing.post_event_notes,
            post_event_attachments: input.post_event_attachments ?? existing.post_event_attachments,
            coverage_area_id: input.coverage_area_id !== undefined ? input.coverage_area_id : existing.coverage_area_id,
            coverage_area_psgc_code: input.coverage_area_psgc_code !== undefined ? input.coverage_area_psgc_code : existing.coverage_area_psgc_code,
            coverage_area_boundary_id: input.coverage_area_boundary_id !== undefined
                ? input.coverage_area_boundary_id
                : existing.coverage_area_boundary_id,
            coverage_area_name: input.coverage_area_name !== undefined ? input.coverage_area_name : existing.coverage_area_name,
            coverage_area_province: input.coverage_area_province !== undefined ? input.coverage_area_province : existing.coverage_area_province,
            coverage_area_municipality: input.coverage_area_municipality !== undefined
                ? input.coverage_area_municipality
                : existing.coverage_area_municipality,
            coverage_area_barangay: input.coverage_area_barangay !== undefined ? input.coverage_area_barangay : existing.coverage_area_barangay,
            coverage_area_normalized_key: input.coverage_area_normalized_key !== undefined
                ? input.coverage_area_normalized_key
                : existing.coverage_area_normalized_key,
            latitude: input.latitude !== undefined ? input.latitude : existing.latitude,
            longitude: input.longitude !== undefined ? input.longitude : existing.longitude,
            map_location_label: input.map_location_label !== undefined ? input.map_location_label : existing.map_location_label,
            map_place_id: input.map_place_id !== undefined ? input.map_place_id : existing.map_place_id,
            map_address: input.map_address !== undefined ? input.map_address : existing.map_address,
        };
        const windowCheck = await this.validateWindow({
            id: eventId,
            org_id: actor.org_id,
            event_date: merged.event_date,
            start_time: merged.start_time,
            end_time: merged.end_time,
            creation_method: existing.creation_method,
        });
        if (windowCheck.error)
            return { data: null, error: windowCheck.error };
        if (merged.status === 'scheduled' || merged.status === 'published') {
            const readiness = validatePublishReadiness(merged);
            if (readiness.error)
                return { data: null, error: readiness.error };
        }
        const matchedCoverageId = await this.autoMatchCoverageArea(actor.org_id, merged);
        const pool = (0, pg_client_1.getPostgresPool)();
        const res = await pool.query(`UPDATE public.events SET
         title = $3, address = $4, type = $5, event_date = $6::date,
         start_time = $7::time, end_time = $8::time, description = $9, image_url = $10,
         extra_data = $11::jsonb, status = $12, setup_status = $13, setup_completed_at = $14::timestamptz,
         hosting_organization = $15, visibility = $16, is_public = $17, completed_at = $18::timestamptz,
         actual_collected_bags = $19, actual_donors = $20, wastage_units = $21,
         post_event_notes = $22, post_event_attachments = $23::jsonb,
         coverage_area_id = $24::uuid, coverage_area_psgc_code = $25, coverage_area_boundary_id = $26,
         coverage_area_name = $27, coverage_area_province = $28, coverage_area_municipality = $29,
         coverage_area_barangay = $30, coverage_area_normalized_key = $31,
         latitude = $32, longitude = $33, map_location_label = $34, map_place_id = $35, map_address = $36,
         updated_by = $37::uuid
       WHERE id = $1::uuid AND org_id = $2::uuid
       RETURNING *`, [
            eventId, actor.org_id, merged.title, merged.address, merged.type, merged.event_date,
            merged.start_time, merged.end_time, merged.description, merged.image_url,
            JSON.stringify(merged.extra_data), merged.status, merged.setup_status, merged.setup_completed_at,
            merged.hosting_organization, merged.visibility, merged.is_public, merged.completed_at,
            merged.actual_collected_bags, merged.actual_donors, merged.wastage_units,
            merged.post_event_notes, JSON.stringify(merged.post_event_attachments ?? []),
            matchedCoverageId, merged.coverage_area_psgc_code, merged.coverage_area_boundary_id,
            merged.coverage_area_name, merged.coverage_area_province, merged.coverage_area_municipality,
            merged.coverage_area_barangay, merged.coverage_area_normalized_key,
            merged.latitude, merged.longitude, merged.map_location_label, merged.map_place_id, merged.map_address,
            actor.id,
        ]);
        if (!res.rows[0]) {
            return { data: null, error: (0, event_types_1.toServiceError)('EVENT_UPDATE_FAILED', 'Failed to update event.') };
        }
        const updated = mapEventRow(res.rows[0]);
        activity_log_service_1.ActivityLogService.recordActivityLog({
            orgId: updated.org_id,
            actorUserId: actor.id,
            action: 'event.updated',
            entityType: 'event',
            entityId: updated.id,
            entityLabel: updated.title,
            description: `Event "${updated.title}" was updated.`,
            metadata: { status: updated.status },
        });
        return { data: updated, error: null };
    }
    async deleteEvent(actor, eventId) {
        const existingResult = await this.getEventById(eventId, actor);
        if (existingResult.error || !existingResult.data)
            return { data: null, error: existingResult.error };
        const existing = existingResult.data;
        if (existing.org_id !== actor.org_id) {
            return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'Cannot delete events from a different organization.') };
        }
        const canDelete = (0, event_types_1.hasRoleAtLeast)(actor, 'admin') ||
            (0, event_types_1.hasPermission)(actor, 'events.delete') ||
            (0, event_types_1.hasPermission)(actor, 'events.update');
        if (!canDelete) {
            return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'You do not have permission to delete this event.') };
        }
        if (!['draft', 'plotted', 'needs_details', 'cancelled'].includes(existing.status)) {
            return {
                data: null,
                error: (0, event_types_1.toServiceError)('INVALID_STATUS_TRANSITION', 'Only draft, plotted, needs details, or cancelled events can be deleted.'),
            };
        }
        const pool = (0, pg_client_1.getPostgresPool)();
        await pool.query(`DELETE FROM public.events WHERE id = $1::uuid AND org_id = $2::uuid`, [eventId, actor.org_id]);
        activity_log_service_1.ActivityLogService.recordActivityLog({
            orgId: existing.org_id,
            actorUserId: actor.id,
            action: 'event.deleted',
            entityType: 'event',
            entityId: existing.id,
            entityLabel: existing.title,
            description: `Event "${existing.title}" was deleted.`,
            metadata: { status: existing.status, event_date: existing.event_date },
        });
        return { data: null, error: null };
    }
    async listMyEvents(actor, filter = {}) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const isAdminScope = (0, event_types_1.hasRoleAtLeast)(actor, 'admin');
            const params = [actor.org_id];
            const conditions = [];
            if (actor.role.type !== 'donor') {
                conditions.push('e.org_id = $1');
            }
            else {
                conditions.push('TRUE');
            }
            if (!isAdminScope) {
                params.push(actor.id);
                const actorIdx = params.length;
                conditions.push(`(e.requested_by_user_id = $${actorIdx}::uuid
            OR EXISTS (SELECT 1 FROM public.event_staff es WHERE es.event_id = e.id AND es.user_id = $${actorIdx}::uuid)
            OR EXISTS (SELECT 1 FROM public.event_participants ep WHERE ep.event_id = e.id AND (ep.participant_user_id = $${actorIdx}::uuid OR ep.participant_donor_id = $${actorIdx}::uuid)))`);
            }
            if (filter.statuses?.length) {
                params.push(filter.statuses);
                conditions.push(`e.status = ANY($${params.length}::text[])`);
            }
            if (filter.types?.length) {
                params.push(filter.types);
                conditions.push(`e.type = ANY($${params.length}::text[])`);
            }
            if (filter.from_date) {
                params.push(filter.from_date);
                conditions.push(`e.event_date >= $${params.length}::date`);
            }
            if (filter.to_date) {
                params.push(filter.to_date);
                conditions.push(`e.event_date <= $${params.length}::date`);
            }
            if (filter.search?.trim()) {
                params.push(`%${filter.search.trim()}%`);
                conditions.push(`(e.title ILIKE $${params.length}
            OR COALESCE(e.address, '') ILIKE $${params.length}
            OR COALESCE(e.description, '') ILIKE $${params.length})`);
            }
            const limit = Math.max(1, Math.min(200, filter.limit ?? 50));
            const offset = Math.max(0, filter.offset ?? 0);
            params.push(limit, offset);
            const res = await pool.query(`SELECT e.*,
                u.first_name AS req_first_name,
                u.last_name AS req_last_name,
                COALESCE(p_agg.applicants_count, 0)::int AS applicants_count,
                COALESCE(p_agg.donated_count, 0)::int AS donated_count,
                COALESCE(p_agg.no_show_count, 0)::int AS no_show_count,
                COALESCE(s_agg.staff_assigned_count, 0)::int AS staff_assigned_count
         FROM public.events e
         LEFT JOIN public.users u ON u.id = e.requested_by_user_id
         LEFT JOIN LATERAL (
           SELECT
             COUNT(*) FILTER (WHERE ep.status <> 'cancelled')::int AS applicants_count,
             COUNT(*) FILTER (WHERE ep.status = 'donated')::int AS donated_count,
             COUNT(*) FILTER (WHERE ep.status = 'no_show')::int AS no_show_count
           FROM public.event_participants ep
           WHERE ep.event_id = e.id
         ) p_agg ON TRUE
         LEFT JOIN LATERAL (
           SELECT COUNT(*)::int AS staff_assigned_count
           FROM public.event_staff es
           WHERE es.event_id = e.id
         ) s_agg ON TRUE
         WHERE ${conditions.join(' AND ')}
         ORDER BY e.event_date DESC, e.start_time DESC NULLS LAST
         LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
            const records = res.rows.map((row) => {
                const event = mapEventRow(row);
                const targetBags = getTargetDonation(event.extra_data);
                const actualCollected = event.actual_collected_bags ?? 0;
                const donatedCount = Number(row.donated_count ?? 0);
                const stats = {
                    target_bags: targetBags,
                    actual_collected_bags: actualCollected,
                    actual_donors: event.actual_donors ?? donatedCount,
                    applicants_count: Number(row.applicants_count ?? 0),
                    donated_count: donatedCount,
                    no_show_count: Number(row.no_show_count ?? 0),
                    staff_assigned_count: Number(row.staff_assigned_count ?? 0),
                    completion_rate: targetBags > 0 ? Math.round((actualCollected / targetBags) * 100) : 0,
                };
                return { event, stats };
            });
            return { data: records, error: null };
        }
        catch {
            return { data: null, error: (0, event_types_1.toServiceError)('MY_EVENTS_LIST_FAILED', 'Failed to fetch my events.') };
        }
    }
    async getEventStats(actor, eventId) {
        const eventResult = await this.getEventById(eventId, actor);
        if (eventResult.error || !eventResult.data)
            return { data: null, error: eventResult.error };
        const event = eventResult.data;
        const pool = (0, pg_client_1.getPostgresPool)();
        const [participantsRes, staffRes] = await Promise.all([
            pool.query(`SELECT ep.*,
                COALESCE(u_user.first_name, u_donor.first_name) AS participant_first_name,
                COALESCE(u_user.last_name, u_donor.last_name) AS participant_last_name,
                COALESCE(u_user.email, u_donor.email) AS participant_email
         FROM public.event_participants ep
         LEFT JOIN public.users u_user ON u_user.id = ep.participant_user_id
         LEFT JOIN public.users u_donor ON u_donor.id = ep.participant_donor_id
         WHERE ep.event_id = $1::uuid AND ep.org_id = $2::uuid
         ORDER BY ep.applied_at DESC`, [eventId, actor.org_id]),
            pool.query(`SELECT es.*, u.first_name, u.last_name, u.email
         FROM public.event_staff es
         LEFT JOIN public.users u ON u.id = es.user_id
         WHERE es.event_id = $1::uuid AND es.org_id = $2::uuid
         ORDER BY es.created_at ASC`, [eventId, actor.org_id]),
        ]);
        const participants = participantsRes.rows.map((row) => {
            const base = mapParticipantRow(row);
            const first = row.participant_first_name ? String(row.participant_first_name).trim() : null;
            const last = row.participant_last_name ? String(row.participant_last_name).trim() : null;
            const email = row.participant_email ? String(row.participant_email) : null;
            return {
                ...base,
                participant_first_name: first,
                participant_last_name: last,
                participant_name: [first, last].filter(Boolean).join(' ').trim() || email || null,
                participant_email: email,
            };
        });
        const staff = staffRes.rows.map((row) => {
            const base = mapStaffRow(row);
            const first = row.first_name ? String(row.first_name).trim() : '';
            const last = row.last_name ? String(row.last_name).trim() : '';
            const email = row.email ? String(row.email) : '';
            return {
                ...base,
                staff_name: [first, last].filter(Boolean).join(' ').trim() || email || 'Unknown staff',
                staff_email: email,
            };
        });
        const activeParticipants = participants.filter((p) => p.status !== 'cancelled');
        const donated = activeParticipants.filter((p) => p.status === 'donated').length;
        const noShow = activeParticipants.filter((p) => p.status === 'no_show').length;
        const targetBags = getTargetDonation(event.extra_data);
        const actualCollected = event.actual_collected_bags ?? 0;
        return {
            data: {
                event,
                stats: {
                    target_bags: targetBags,
                    actual_collected_bags: actualCollected,
                    actual_donors: event.actual_donors ?? donated,
                    applicants_count: activeParticipants.length,
                    donated_count: donated,
                    no_show_count: noShow,
                    staff_assigned_count: staff.length,
                    completion_rate: targetBags > 0 ? Math.round((actualCollected / targetBags) * 100) : 0,
                },
                participants,
                staff,
            },
            error: null,
        };
    }
    async updateEventResults(actor, eventId, input) {
        const eventResult = await this.getEventById(eventId, actor);
        if (eventResult.error || !eventResult.data)
            return { data: null, error: eventResult.error };
        const event = eventResult.data;
        if (event.org_id !== actor.org_id) {
            return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'Cannot update results for events from another organization.') };
        }
        const pool = (0, pg_client_1.getPostgresPool)();
        const staffCheck = await pool.query(`SELECT 1 FROM public.event_staff WHERE event_id = $1::uuid AND org_id = $2::uuid AND user_id = $3::uuid LIMIT 1`, [eventId, actor.org_id, actor.id]);
        const isAssigned = staffCheck.rows.length > 0;
        const canManage = (0, event_types_1.hasRoleAtLeast)(actor, 'coordinator') ||
            (0, event_types_1.hasPermission)(actor, 'events.update') ||
            event.requested_by_user_id === actor.id ||
            isAssigned;
        if (!canManage) {
            return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'You do not have permission to update event results.') };
        }
        if (event.type !== 'blood_drive') {
            return {
                data: null,
                error: (0, event_types_1.toServiceError)('EVENT_RESULTS_NOT_SUPPORTED', 'Post-event donation and inventory updates are only supported for blood drive events.'),
            };
        }
        const shouldMarkCompleted = input.mark_as_completed !== false;
        const nextExtra = {
            ...normalizeExtraData(event.extra_data),
            collected_blood: input.actual_collected_bags,
        };
        const updateRes = await pool.query(`UPDATE public.events
       SET actual_collected_bags = $3,
           actual_donors = $4,
           wastage_units = $5,
           post_event_notes = $6,
           post_event_attachments = $7::jsonb,
           extra_data = $8::jsonb,
           status = CASE WHEN $9 THEN 'completed' ELSE status END,
           completed_at = CASE WHEN $9 AND completed_at IS NULL THEN NOW() ELSE completed_at END,
           updated_by = $10::uuid
       WHERE id = $1::uuid AND org_id = $2::uuid
       RETURNING *`, [
            eventId,
            actor.org_id,
            input.actual_collected_bags,
            input.actual_donors,
            input.wastage_units ?? 0,
            input.post_event_notes ?? null,
            JSON.stringify(input.post_event_attachments ?? event.post_event_attachments ?? []),
            JSON.stringify(nextExtra),
            shouldMarkCompleted,
            actor.id,
        ]);
        if (!updateRes.rows[0]) {
            return { data: null, error: (0, event_types_1.toServiceError)('EVENT_RESULTS_UPDATE_FAILED', 'Failed to update event results.') };
        }
        await safeInsertSystemLog(pool, {
            org_id: actor.org_id,
            user_id: actor.id,
            category: 'events',
            action_type: 'event_updated',
            entity_type: 'event',
            entity_id: eventId,
            payload: {
                before_status: event.status,
                after_status: shouldMarkCompleted ? 'completed' : event.status,
                actual_collected_bags: input.actual_collected_bags,
                actual_donors: input.actual_donors,
                wastage_units: input.wastage_units ?? 0,
            },
            notes: input.post_event_notes ?? null,
            status: shouldMarkCompleted ? 'completed' : event.status,
        });
        await safeInsertNotification(pool, {
            org_id: actor.org_id,
            user_id: null,
            actor_user_id: actor.id,
            type: 'event.completed',
            title: 'Event results updated',
            message: `${event.title} was updated with post-event results.`,
            data: {
                event_id: eventId,
                status: shouldMarkCompleted ? 'completed' : event.status,
                actual_collected_bags: input.actual_collected_bags,
                actual_donors: input.actual_donors,
            },
        });
        return this.getEventStats(actor, eventId);
    }
    async assignStaff(actor, input) {
        if (!(0, event_types_1.hasPermission)(actor, 'events.update') && !(0, event_types_1.hasRoleAtLeast)(actor, 'coordinator')) {
            return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'You do not have permission to assign event staff.') };
        }
        const pool = (0, pg_client_1.getPostgresPool)();
        const [eventRes, userRes] = await Promise.all([
            pool.query(`SELECT id, org_id, title FROM public.events WHERE id = $1::uuid LIMIT 1`, [input.event_id]),
            pool.query(`SELECT id, org_id, is_active, role, geographic_area FROM public.users WHERE id = $1::uuid LIMIT 1`, [
                input.user_id,
            ]),
        ]);
        const event = eventRes.rows[0];
        const staffUser = userRes.rows[0];
        if (!event)
            return { data: null, error: (0, event_types_1.toServiceError)('EVENT_NOT_FOUND', 'Event was not found.') };
        if (!staffUser)
            return { data: null, error: (0, event_types_1.toServiceError)('USER_NOT_FOUND', 'User was not found.') };
        if (String(event.org_id) !== actor.org_id || String(staffUser.org_id) !== actor.org_id) {
            return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'Cross-organization staff assignment is not allowed.') };
        }
        if (!staffUser.is_active) {
            return { data: null, error: (0, event_types_1.toServiceError)('INVALID_STAFF_STATE', 'Inactive users cannot be assigned to events.') };
        }
        const res = await pool.query(`INSERT INTO public.event_staff (org_id, event_id, user_id, assignment_role, notes)
       VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5)
       ON CONFLICT (event_id, user_id) DO UPDATE SET
         assignment_role = EXCLUDED.assignment_role,
         notes = EXCLUDED.notes,
         updated_at = NOW()
       RETURNING *`, [actor.org_id, input.event_id, input.user_id, input.assignment_role, input.notes ?? null]);
        const assigned = mapStaffRow(res.rows[0]);
        await safeInsertNotification(pool, {
            org_id: actor.org_id,
            user_id: input.user_id,
            actor_user_id: actor.id,
            type: 'event.staff_assigned',
            title: 'Assigned to event',
            message: `You were assigned as ${assigned.assignment_role} for ${String(event.title)}.`,
            data: { event_id: input.event_id, assignment_role: assigned.assignment_role },
        });
        return { data: assigned, error: null };
    }
    async applyParticipant(actor, input) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const eventRes = await pool.query(`SELECT id, org_id, title, status, is_public, visibility FROM public.events WHERE id = $1::uuid LIMIT 1`, [input.event_id]);
        const event = eventRes.rows[0];
        if (!event)
            return { data: null, error: (0, event_types_1.toServiceError)('EVENT_NOT_FOUND', 'Event was not found.') };
        const isSameOrg = String(event.org_id) === actor.org_id;
        const isPublic = Boolean(event.is_public) || event.visibility === 'public';
        if (!isSameOrg && !isPublic) {
            return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'This event is not open for your organization context.') };
        }
        if (!['scheduled', 'published', 'ongoing'].includes(String(event.status))) {
            return { data: null, error: (0, event_types_1.toServiceError)('INVALID_EVENT_STATE', 'Cannot apply to this event in its current status.') };
        }
        const userId = input.participant_type === 'user' ? (input.participant_user_id ?? actor.id) : null;
        const donorId = input.participant_type === 'donor' ? (input.participant_donor_id ?? null) : null;
        const existingRes = await pool.query(`SELECT * FROM public.event_participants
       WHERE event_id = $1::uuid
         AND participant_type = $2
         AND participant_user_id IS NOT DISTINCT FROM $3::uuid
         AND participant_donor_id IS NOT DISTINCT FROM $4::uuid
       LIMIT 1`, [input.event_id, input.participant_type, userId, donorId]);
        if (existingRes.rows[0]) {
            const existing = existingRes.rows[0];
            if (['donated', 'participated'].includes(String(existing.status))) {
                return { data: mapParticipantRow(existing), error: null };
            }
            const updateRes = await pool.query(`UPDATE public.event_participants
         SET status = CASE WHEN status = 'confirmed' THEN 'confirmed' ELSE 'applied' END,
             notes = COALESCE($2, notes)
         WHERE id = $1::uuid
         RETURNING *`, [existing.id, input.notes ?? null]);
            return { data: mapParticipantRow(updateRes.rows[0]), error: null };
        }
        const insertRes = await pool.query(`INSERT INTO public.event_participants (
         org_id, event_id, participant_type, participant_user_id, participant_donor_id, status, notes
       ) VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5::uuid, 'applied', $6)
       RETURNING *`, [event.org_id, input.event_id, input.participant_type, userId, donorId, input.notes ?? null]);
        return { data: mapParticipantRow(insertRes.rows[0]), error: null };
    }
    async updateParticipantStatus(actor, input) {
        if (!(0, event_types_1.hasPermission)(actor, 'events.update') && !(0, event_types_1.hasRoleAtLeast)(actor, 'coordinator')) {
            return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'You do not have permission to manage event participants.') };
        }
        const pool = (0, pg_client_1.getPostgresPool)();
        const res = await pool.query(`SELECT ep.*, e.org_id AS event_org_id, e.title AS event_title
       FROM public.event_participants ep
       JOIN public.events e ON e.id = ep.event_id
       WHERE ep.id = $1::uuid AND ep.event_id = $2::uuid
       LIMIT 1`, [input.participant_id, input.event_id]);
        const existing = res.rows[0];
        if (!existing) {
            return { data: null, error: (0, event_types_1.toServiceError)('PARTICIPANT_NOT_FOUND', 'Participant record was not found.') };
        }
        if (String(existing.event_org_id) !== actor.org_id) {
            return { data: null, error: (0, event_types_1.toServiceError)('PERMISSION_DENIED', 'Cross-organization participant updates are not allowed.') };
        }
        const currentStatus = String(existing.status);
        if (currentStatus !== input.status) {
            const allowed = VALID_PARTICIPANT_FLOW[currentStatus] ?? [];
            if (!allowed.includes(input.status)) {
                return {
                    data: null,
                    error: (0, event_types_1.toServiceError)('INVALID_PARTICIPANT_TRANSITION', `Invalid participant status transition: ${currentStatus} -> ${input.status}.`),
                };
            }
        }
        const updateRes = await pool.query(`UPDATE public.event_participants
       SET status = $3,
           notes = COALESCE($4, notes),
           confirmed_at = CASE WHEN $3 = 'confirmed' THEN NOW() ELSE confirmed_at END,
           participated_at = CASE WHEN $3 = 'participated' THEN NOW() ELSE participated_at END,
           donated_at = CASE WHEN $3 = 'donated' THEN NOW() ELSE donated_at END,
           cancelled_at = CASE WHEN $3 = 'cancelled' THEN NOW() ELSE cancelled_at END
       WHERE id = $1::uuid AND org_id = $2::uuid
       RETURNING *`, [input.participant_id, actor.org_id, input.status, input.notes ?? null]);
        const updated = mapParticipantRow(updateRes.rows[0]);
        if (updated.participant_user_id) {
            await safeInsertNotification(pool, {
                org_id: actor.org_id,
                user_id: updated.participant_user_id,
                actor_user_id: actor.id,
                type: 'event.participant_status_changed',
                title: 'Participant status updated',
                message: `Your status for ${String(existing.event_title)} is now ${updated.status}.`,
                data: { event_id: input.event_id, participant_id: updated.id, status: updated.status },
            });
        }
        return { data: updated, error: null };
    }
    async bulkUpdateParticipantStatus(actor, input) {
        const updated = [];
        const failed = [];
        for (const participantId of input.participant_ids) {
            const result = await this.updateParticipantStatus(actor, {
                event_id: input.event_id,
                participant_id: participantId,
                status: input.status,
                notes: input.notes ?? null,
            });
            if (result.data && !result.error) {
                updated.push(result.data);
            }
            else {
                failed.push({
                    participant_id: participantId,
                    error: {
                        code: result.error?.code ?? 'PARTICIPANT_UPDATE_FAILED',
                        message: result.error?.message ?? 'Failed to update participant.',
                    },
                });
            }
        }
        return {
            data: {
                updated,
                failed,
                updated_count: updated.length,
                failed_count: failed.length,
            },
            error: null,
        };
    }
}
exports.PostgresEventsRepository = PostgresEventsRepository;
