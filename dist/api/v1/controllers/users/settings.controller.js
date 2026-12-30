"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getOrganizationSettingsController = getOrganizationSettingsController;
exports.updateOrganizationSettingsController = updateOrganizationSettingsController;
exports.getUserSettingsController = getUserSettingsController;
exports.updateUserSettingsController = updateUserSettingsController;
exports.verifyFeaturePinController = verifyFeaturePinController;
const zod_1 = require("zod");
const database_config_1 = require("../../../../config/database.config");
const factory_1 = require("../../../../repositories/factory");
const supabase_client_1 = require("../../../../lib/supabase/supabase.client");
const activity_log_service_1 = require("../../../../services/activity-logs/activity-log.service");
const organization_settings_service_1 = require("../../../../services/settings/organization-settings.service");
const user_settings_service_1 = require("../../../../services/settings/user-settings.service");
const users_1 = require("../../validators/users");
const orgSettingsService = new organization_settings_service_1.OrganizationSettingsService(supabase_client_1.supabaseServer);
const userSettingsService = new user_settings_service_1.UserSettingsService(supabase_client_1.supabaseServer);
const orgSettingsUpdateValidator = {
    validate: (payload) => zod_1.z
        .object({
        max_blood_bags_per_day: zod_1.z.number().int().positive().optional(),
        max_events_per_day: zod_1.z.number().int().positive().optional(),
        event_request_advance_days: zod_1.z.number().int().nonnegative().optional(),
        prevent_double_booking_same_day: zod_1.z.boolean().optional(),
        allow_weekend_events: zod_1.z.boolean().optional(),
        banned_days_of_week: zod_1.z.array(zod_1.z.number().int().min(0).max(6)).optional(),
        banned_specific_dates: zod_1.z.array(zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
        config: zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()).optional(),
    })
        .safeParse(payload),
};
function sendError(res, statusCode, error) {
    res.status(statusCode).json({ success: false, error });
}
function hasPermission(user, permission) {
    const roleType = user.role?.type ?? '';
    const permissions = user.role?.permissions ?? [];
    return (roleType === 'super_admin' ||
        permissions.includes('*') ||
        permissions.includes(permission));
}
function canReadOrgSettings(user) {
    const roleType = user.role?.type ?? '';
    return (roleType === 'super_admin' ||
        roleType === 'admin' ||
        hasPermission(user, 'settings.read') ||
        hasPermission(user, 'settings.update') ||
        hasPermission(user, 'manage_org_settings'));
}
function canManageOrgSettings(user) {
    const roleType = user.role?.type ?? '';
    return (roleType === 'super_admin' ||
        roleType === 'admin' ||
        hasPermission(user, 'settings.update') ||
        hasPermission(user, 'manage_org_settings'));
}
function asBoolean(value) {
    return typeof value === 'boolean' ? value : undefined;
}
function asString(value) {
    return typeof value === 'string' ? value : undefined;
}
function asDigestFrequency(value) {
    if (value !== 'daily' && value !== 'weekly' && value !== 'monthly' && value !== 'never') {
        return undefined;
    }
    return value;
}
function buildUserSettingsPatch(payload) {
    const nestedPrefs = payload.preferences && typeof payload.preferences === 'object' && !Array.isArray(payload.preferences)
        ? payload.preferences
        : {};
    const enableEmail = asBoolean(payload.enableEmail) ?? asBoolean(payload.enable_email_notifications);
    const enableInApp = asBoolean(payload.enableInApp) ?? asBoolean(payload.enable_in_app_notifications);
    const enableAll = asBoolean(payload.enableAll) ?? asBoolean(payload.enable_all_notifications);
    const enableSms = asBoolean(nestedPrefs.enableSms) ??
        asBoolean(payload.enableSms) ??
        asBoolean(payload.enable_sms_notifications);
    const enablePush = asBoolean(nestedPrefs.enablePushNotifications) ??
        asBoolean(payload.enablePushNotifications) ??
        asBoolean(payload.enable_push_notifications);
    const enableEventNotifications = asBoolean(nestedPrefs.enableEventNotifications) ??
        asBoolean(payload.enableEventNotifications) ??
        asBoolean(payload.enable_event_notifications);
    const enableOrgUpdates = asBoolean(nestedPrefs.enableOrgUpdates) ??
        asBoolean(payload.enableOrgUpdates) ??
        asBoolean(payload.enable_org_updates);
    const emailDigestFrequency = asDigestFrequency(nestedPrefs.emailDigestFrequency) ??
        asDigestFrequency(nestedPrefs.digest_frequency) ??
        asDigestFrequency(payload.emailDigestFrequency) ??
        asDigestFrequency(payload.email_digest_frequency);
    const timezone = asString(nestedPrefs.timezone) ?? asString(payload.timezone);
    const language = asString(nestedPrefs.language) ?? asString(payload.language);
    const compactTables = asBoolean(nestedPrefs.compact_tables);
    const preferences = {
        ...(enableSms !== undefined ? { enableSms } : {}),
        ...(enablePush !== undefined ? { enablePushNotifications: enablePush } : {}),
        ...(enableEventNotifications !== undefined ? { enableEventNotifications } : {}),
        ...(enableOrgUpdates !== undefined ? { enableOrgUpdates } : {}),
        ...(emailDigestFrequency !== undefined
            ? { emailDigestFrequency, digest_frequency: emailDigestFrequency }
            : {}),
        ...(timezone !== undefined ? { timezone } : {}),
        ...(language !== undefined ? { language } : {}),
        ...(compactTables !== undefined ? { compact_tables: compactTables } : {}),
    };
    return {
        ...(enableEmail !== undefined ? { enable_email_notifications: enableEmail } : {}),
        ...(enableInApp !== undefined ? { enable_in_app_notifications: enableInApp } : {}),
        ...(enableAll !== undefined ? { enable_all_notifications: enableAll } : {}),
        preferences: Object.keys(preferences).length > 0 ? preferences : undefined,
    };
}
async function getOrganizationSettingsController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
            sendError(res, 401, {
                code: 'UNAUTHORIZED',
                message: 'Active authenticated organization user required.',
            });
            return;
        }
        if (!canReadOrgSettings(req.user)) {
            sendError(res, 403, {
                code: 'FORBIDDEN',
                message: 'You do not have permission to view organization settings.',
            });
            return;
        }
        if ((0, database_config_1.getDatabaseConfig)().provider === 'aws_postgres') {
            const repo = (0, factory_1.createSettingsRepository)();
            const pgRes = await repo.getOrganizationSettings(req.user.org_id);
            if (pgRes.error || !pgRes.data) {
                sendError(res, 400, {
                    code: pgRes.error?.code ?? 'ORG_SETTINGS_FETCH_FAILED',
                    message: pgRes.error?.message ?? 'Failed to fetch organization settings.',
                    details: process.env.NODE_ENV === 'production' ? undefined : pgRes.error?.details,
                });
                return;
            }
            res.status(200).json({ success: true, data: pgRes.data });
            return;
        }
        const result = await orgSettingsService.getSettings(req.user.org_id);
        if (result.error || !result.data) {
            sendError(res, 400, {
                code: result.error?.code ?? 'ORG_SETTINGS_FETCH_FAILED',
                message: result.error?.message ?? 'Failed to fetch organization settings.',
                details: process.env.NODE_ENV === 'production' ? undefined : result.error?.details,
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch (error) {
        sendError(res, 500, {
            code: 'ORG_SETTINGS_FETCH_ERROR',
            message: 'Unexpected error while fetching organization settings.',
            details: process.env.NODE_ENV === 'production' ? undefined : error,
        });
    }
}
async function updateOrganizationSettingsController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
            sendError(res, 401, {
                code: 'UNAUTHORIZED',
                message: 'Active authenticated organization user required.',
            });
            return;
        }
        if (!canManageOrgSettings(req.user)) {
            sendError(res, 403, {
                code: 'FORBIDDEN',
                message: 'You do not have permission to update organization settings.',
            });
            return;
        }
        const parsed = orgSettingsUpdateValidator.validate(req.body ?? {});
        if (!parsed.success) {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'Invalid organization settings payload.',
                details: parsed.error.issues,
            });
            return;
        }
        if ((0, database_config_1.getDatabaseConfig)().provider === 'aws_postgres') {
            const repo = (0, factory_1.createSettingsRepository)();
            const pgRes = await repo.upsertOrganizationSettings(req.user.org_id, parsed.data);
            if (pgRes.error || !pgRes.data) {
                sendError(res, 400, {
                    code: pgRes.error?.code ?? 'ORG_SETTINGS_UPDATE_FAILED',
                    message: pgRes.error?.message ?? 'Failed to update organization settings.',
                    details: process.env.NODE_ENV === 'production' ? undefined : pgRes.error?.details,
                });
                return;
            }
            void activity_log_service_1.ActivityLogService.recordActivityLog({
                orgId: req.user.org_id,
                actorUserId: req.user.id,
                actorName: `${req.user.first_name ?? ''} ${req.user.last_name ?? ''}`.trim() || undefined,
                actorEmail: req.user.email,
                action: 'settings.updated',
                entityType: 'settings',
                entityId: req.user.org_id,
                entityLabel: 'Organization Settings',
                description: 'Updated organization scheduling rules and configuration.',
                metadata: { updated_fields: Object.keys(parsed.data) },
            });
            res.status(200).json({ success: true, data: pgRes.data });
            return;
        }
        const result = await orgSettingsService.updateSettings(req.user.org_id, parsed.data, req.user.id);
        if (result.error || !result.data) {
            sendError(res, 400, {
                code: result.error?.code ?? 'ORG_SETTINGS_UPDATE_FAILED',
                message: result.error?.message ?? 'Failed to update organization settings.',
                details: process.env.NODE_ENV === 'production' ? undefined : result.error?.details,
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch (error) {
        sendError(res, 500, {
            code: 'ORG_SETTINGS_UPDATE_ERROR',
            message: 'Unexpected error while updating organization settings.',
            details: process.env.NODE_ENV === 'production' ? undefined : error,
        });
    }
}
async function getUserSettingsController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
            sendError(res, 401, {
                code: 'UNAUTHORIZED',
                message: 'Active authenticated organization user required.',
            });
            return;
        }
        const targetUserId = req.params?.userId ?? req.user.id;
        if (targetUserId !== req.user.id && !canManageOrgSettings(req.user)) {
            sendError(res, 403, {
                code: 'FORBIDDEN',
                message: 'You do not have permission to access settings for this user.',
            });
            return;
        }
        if ((0, database_config_1.getDatabaseConfig)().provider === 'aws_postgres') {
            const repo = (0, factory_1.createSettingsRepository)();
            const pgRes = await repo.getUserSettings(req.user.org_id, targetUserId);
            if (pgRes.error || !pgRes.data) {
                sendError(res, 400, {
                    code: pgRes.error?.code ?? 'USER_SETTINGS_FETCH_FAILED',
                    message: pgRes.error?.message ?? 'Failed to fetch user settings.',
                    details: process.env.NODE_ENV === 'production' ? undefined : pgRes.error?.details,
                });
                return;
            }
            res.status(200).json({ success: true, data: pgRes.data });
            return;
        }
        const result = await userSettingsService.getSettingsByOrgAndUser(req.user.org_id, targetUserId);
        if (result.error || !result.data) {
            sendError(res, 400, {
                code: result.error?.code ?? 'USER_SETTINGS_FETCH_FAILED',
                message: result.error?.message ?? 'Failed to fetch user settings.',
                details: process.env.NODE_ENV === 'production' ? undefined : result.error?.details,
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch (error) {
        sendError(res, 500, {
            code: 'USER_SETTINGS_FETCH_ERROR',
            message: 'Unexpected error while fetching user settings.',
            details: process.env.NODE_ENV === 'production' ? undefined : error,
        });
    }
}
async function updateUserSettingsController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
            sendError(res, 401, {
                code: 'UNAUTHORIZED',
                message: 'Active authenticated organization user required.',
            });
            return;
        }
        const rawBody = req.body ?? {};
        const validation = (0, users_1.validateSettingsUpdate)(rawBody);
        if (!validation.success) {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'Invalid user settings payload.',
                details: validation.error,
            });
            return;
        }
        const targetUserId = req.params?.userId ?? req.user.id;
        if (targetUserId !== req.user.id && !canManageOrgSettings(req.user)) {
            sendError(res, 403, {
                code: 'FORBIDDEN',
                message: 'You do not have permission to update settings for this user.',
            });
            return;
        }
        const patch = buildUserSettingsPatch({
            ...rawBody,
            ...validation.data,
        });
        if ((0, database_config_1.getDatabaseConfig)().provider === 'aws_postgres') {
            const repo = (0, factory_1.createSettingsRepository)();
            const pgRes = await repo.upsertUserSettings(req.user.org_id, targetUserId, patch);
            if (pgRes.error || !pgRes.data) {
                sendError(res, 400, {
                    code: pgRes.error?.code ?? 'USER_SETTINGS_UPDATE_FAILED',
                    message: pgRes.error?.message ?? 'Failed to update user settings.',
                    details: process.env.NODE_ENV === 'production' ? undefined : pgRes.error?.details,
                });
                return;
            }
            res.status(200).json({ success: true, data: pgRes.data });
            return;
        }
        const result = await userSettingsService.updateSettings(targetUserId, patch);
        if (result.error || !result.data) {
            sendError(res, 400, {
                code: result.error?.code ?? 'USER_SETTINGS_UPDATE_FAILED',
                message: result.error?.message ?? 'Failed to update user settings.',
                details: process.env.NODE_ENV === 'production' ? undefined : result.error?.details,
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch (error) {
        sendError(res, 500, {
            code: 'USER_SETTINGS_UPDATE_ERROR',
            message: 'Unexpected error while updating user settings.',
            details: process.env.NODE_ENV === 'production' ? undefined : error,
        });
    }
}
async function verifyFeaturePinController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
            sendError(res, 401, {
                code: 'UNAUTHORIZED',
                message: 'Active authenticated organization user required.',
            });
            return;
        }
        if (!canManageOrgSettings(req.user)) {
            sendError(res, 403, {
                code: 'FORBIDDEN',
                message: 'You do not have permission to manage features.',
            });
            return;
        }
        const { pin } = req.body ?? {};
        if (!pin || typeof pin !== 'string') {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'PIN is required.',
            });
            return;
        }
        const configuredPin = process.env.FEATURE_MANAGEMENT_PIN?.trim();
        if (!configuredPin && process.env.NODE_ENV === 'production') {
            sendError(res, 503, {
                code: 'PIN_NOT_CONFIGURED',
                message: 'Feature management PIN is not configured on this environment.',
            });
            return;
        }
        const expectedPin = configuredPin || '123456';
        if (pin !== expectedPin) {
            sendError(res, 400, {
                code: 'INVALID_PIN',
                message: 'Invalid security code.',
            });
            return;
        }
        res.status(200).json({ success: true, data: { verified: true } });
    }
    catch (error) {
        sendError(res, 500, {
            code: 'VERIFY_PIN_ERROR',
            message: 'Unexpected error while verifying PIN.',
            details: process.env.NODE_ENV === 'production' ? undefined : error,
        });
    }
}
