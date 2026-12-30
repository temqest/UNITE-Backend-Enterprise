"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PostgresSettingsRepository = void 0;
const pg_client_1 = require("../../lib/postgres/pg.client");
const types_1 = require("../../services/settings/types");
function applyOrgDefaults(row, orgId) {
    const now = new Date().toISOString();
    return {
        id: typeof row.id === 'string' ? row.id : '',
        org_id: typeof row.org_id === 'string' ? row.org_id : orgId,
        max_blood_bags_per_day: typeof row.max_blood_bags_per_day === 'number'
            ? row.max_blood_bags_per_day
            : types_1.DEFAULT_ORG_SETTINGS.max_blood_bags_per_day,
        max_events_per_day: typeof row.max_events_per_day === 'number'
            ? row.max_events_per_day
            : types_1.DEFAULT_ORG_SETTINGS.max_events_per_day,
        event_request_advance_days: typeof row.event_request_advance_days === 'number'
            ? row.event_request_advance_days
            : types_1.DEFAULT_ORG_SETTINGS.event_request_advance_days,
        prevent_double_booking_same_day: typeof row.prevent_double_booking_same_day === 'boolean'
            ? row.prevent_double_booking_same_day
            : types_1.DEFAULT_ORG_SETTINGS.prevent_double_booking_same_day,
        allow_weekend_events: typeof row.allow_weekend_events === 'boolean'
            ? row.allow_weekend_events
            : types_1.DEFAULT_ORG_SETTINGS.allow_weekend_events,
        banned_days_of_week: Array.isArray(row.banned_days_of_week)
            ? row.banned_days_of_week
            : [...types_1.DEFAULT_ORG_SETTINGS.banned_days_of_week],
        banned_specific_dates: Array.isArray(row.banned_specific_dates)
            ? row.banned_specific_dates
            : [...types_1.DEFAULT_ORG_SETTINGS.banned_specific_dates],
        config: row.config && typeof row.config === 'object' && !Array.isArray(row.config)
            ? row.config
            : { ...types_1.DEFAULT_ORG_SETTINGS.config },
        created_at: row.created_at ? String(row.created_at) : now,
        updated_at: row.updated_at ? String(row.updated_at) : now,
    };
}
function applyUserDefaults(row, orgId, userId) {
    const now = new Date().toISOString();
    return {
        id: typeof row.id === 'string' ? row.id : '',
        org_id: typeof row.org_id === 'string' ? row.org_id : orgId,
        user_id: typeof row.user_id === 'string' ? row.user_id : userId,
        enable_email_notifications: typeof row.enable_email_notifications === 'boolean'
            ? row.enable_email_notifications
            : types_1.DEFAULT_USER_SETTINGS.enable_email_notifications,
        enable_in_app_notifications: typeof row.enable_in_app_notifications === 'boolean'
            ? row.enable_in_app_notifications
            : types_1.DEFAULT_USER_SETTINGS.enable_in_app_notifications,
        enable_all_notifications: typeof row.enable_all_notifications === 'boolean'
            ? row.enable_all_notifications
            : types_1.DEFAULT_USER_SETTINGS.enable_all_notifications,
        preferences: row.preferences && typeof row.preferences === 'object' && !Array.isArray(row.preferences)
            ? row.preferences
            : { ...types_1.DEFAULT_USER_SETTINGS.preferences },
        created_at: row.created_at ? String(row.created_at) : now,
        updated_at: row.updated_at ? String(row.updated_at) : now,
    };
}
class PostgresSettingsRepository {
    pool;
    constructor(pool = (0, pg_client_1.getPostgresPool)()) {
        this.pool = pool;
    }
    async getOrganizationSettings(orgId) {
        try {
            const res = await this.pool.query(`SELECT * FROM public.organization_settings WHERE org_id = $1 LIMIT 1`, [orgId]);
            if (!res.rows[0]) {
                return { data: applyOrgDefaults({}, orgId), error: null };
            }
            return { data: applyOrgDefaults(res.rows[0], orgId), error: null };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'ORG_SETTINGS_FETCH_FAILED',
                    message: 'Failed to fetch organization settings.',
                    details: error,
                },
            };
        }
    }
    async upsertOrganizationSettings(orgId, patch) {
        try {
            const existing = await this.getOrganizationSettings(orgId);
            const base = existing.data ?? applyOrgDefaults({}, orgId);
            const nextMaxBags = patch.max_blood_bags_per_day ?? base.max_blood_bags_per_day;
            const nextMaxEvents = patch.max_events_per_day ?? base.max_events_per_day;
            const nextAdvanceDays = patch.event_request_advance_days ?? base.event_request_advance_days;
            const nextPreventDouble = patch.prevent_double_booking_same_day ?? base.prevent_double_booking_same_day;
            const nextAllowWeekend = patch.allow_weekend_events ?? base.allow_weekend_events;
            const nextBannedDays = patch.banned_days_of_week ?? base.banned_days_of_week;
            const nextBannedDates = patch.banned_specific_dates ?? base.banned_specific_dates;
            const nextConfig = patch.config !== undefined ? { ...(base.config ?? {}), ...patch.config } : base.config ?? {};
            const res = await this.pool.query(`INSERT INTO public.organization_settings (
           org_id, max_blood_bags_per_day, max_events_per_day, event_request_advance_days,
           prevent_double_booking_same_day, allow_weekend_events, banned_days_of_week,
           banned_specific_dates, config
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::int[], $8::text[], $9::jsonb)
         ON CONFLICT (org_id) DO UPDATE SET
           max_blood_bags_per_day = EXCLUDED.max_blood_bags_per_day,
           max_events_per_day = EXCLUDED.max_events_per_day,
           event_request_advance_days = EXCLUDED.event_request_advance_days,
           prevent_double_booking_same_day = EXCLUDED.prevent_double_booking_same_day,
           allow_weekend_events = EXCLUDED.allow_weekend_events,
           banned_days_of_week = EXCLUDED.banned_days_of_week,
           banned_specific_dates = EXCLUDED.banned_specific_dates,
           config = EXCLUDED.config,
           updated_at = NOW()
         RETURNING *`, [
                orgId,
                nextMaxBags,
                nextMaxEvents,
                nextAdvanceDays,
                nextPreventDouble,
                nextAllowWeekend,
                nextBannedDays,
                nextBannedDates,
                JSON.stringify(nextConfig),
            ]);
            return { data: applyOrgDefaults(res.rows[0], orgId), error: null };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'ORG_SETTINGS_UPDATE_FAILED',
                    message: 'Failed to update organization settings.',
                    details: error,
                },
            };
        }
    }
    async getUserSettings(orgId, userId) {
        try {
            const res = await this.pool.query(`SELECT * FROM public.user_settings WHERE user_id = $1 AND org_id = $2 LIMIT 1`, [userId, orgId]);
            if (!res.rows[0]) {
                return { data: applyUserDefaults({}, orgId, userId), error: null };
            }
            return { data: applyUserDefaults(res.rows[0], orgId, userId), error: null };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'USER_SETTINGS_FETCH_FAILED',
                    message: 'Failed to fetch user settings.',
                    details: error,
                },
            };
        }
    }
    async upsertUserSettings(orgId, userId, patch) {
        try {
            const existing = await this.getUserSettings(orgId, userId);
            const base = existing.data ?? applyUserDefaults({}, orgId, userId);
            const nextEmail = patch.enable_email_notifications !== undefined
                ? patch.enable_email_notifications
                : base.enable_email_notifications;
            const nextInApp = patch.enable_in_app_notifications !== undefined
                ? patch.enable_in_app_notifications
                : base.enable_in_app_notifications;
            const nextAll = patch.enable_all_notifications !== undefined
                ? patch.enable_all_notifications
                : base.enable_all_notifications;
            const cleanIncomingPrefs = {};
            if (patch.preferences && typeof patch.preferences === 'object') {
                for (const [key, value] of Object.entries(patch.preferences)) {
                    if (value !== undefined) {
                        cleanIncomingPrefs[key] = value;
                    }
                }
            }
            const mergedPrefs = {
                ...(base.preferences ?? {}),
                ...cleanIncomingPrefs,
            };
            const res = await this.pool.query(`INSERT INTO public.user_settings (
           org_id, user_id, enable_email_notifications, enable_in_app_notifications,
           enable_all_notifications, preferences
         )
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         ON CONFLICT (user_id) DO UPDATE SET
           org_id = EXCLUDED.org_id,
           enable_email_notifications = EXCLUDED.enable_email_notifications,
           enable_in_app_notifications = EXCLUDED.enable_in_app_notifications,
           enable_all_notifications = EXCLUDED.enable_all_notifications,
           preferences = COALESCE(public.user_settings.preferences, '{}'::jsonb) || EXCLUDED.preferences,
           updated_at = NOW()
         RETURNING *`, [orgId, userId, nextEmail, nextInApp, nextAll, JSON.stringify(mergedPrefs)]);
            return { data: applyUserDefaults(res.rows[0], orgId, userId), error: null };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'USER_SETTINGS_UPDATE_FAILED',
                    message: 'Failed to update user settings.',
                    details: error,
                },
            };
        }
    }
}
exports.PostgresSettingsRepository = PostgresSettingsRepository;
