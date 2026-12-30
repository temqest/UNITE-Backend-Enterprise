import { z } from 'zod';
import { getDatabaseConfig } from '../../../../config/database.config';
import { createSettingsRepository } from '../../../../repositories/factory';
import { supabaseServer } from '../../../../lib/supabase/supabase.client';
import { ActivityLogService } from '../../../../services/activity-logs/activity-log.service';
import { OrganizationSettingsService } from '../../../../services/settings/organization-settings.service';
import { UserSettingsService } from '../../../../services/settings/user-settings.service';
import { validateSettingsUpdate } from '../../validators/users';

interface UserRole {
  type?: string;
  permissions?: string[];
}

interface AuthenticatedUser {
  id: string;
  org_id?: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  is_active?: boolean;
  role?: UserRole;
}

interface Request {
  params?: Record<string, string | undefined>;
  body?: Record<string, unknown>;
  user?: AuthenticatedUser;
}

interface Response {
  status: (code: number) => Response;
  json: (body: unknown) => void;
}

interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

const orgSettingsService = new OrganizationSettingsService(supabaseServer);
const userSettingsService = new UserSettingsService(supabaseServer);

const orgSettingsUpdateValidator = {
  validate: (payload: unknown) =>
    z
      .object({
        max_blood_bags_per_day: z.number().int().positive().optional(),
        max_events_per_day: z.number().int().positive().optional(),
        event_request_advance_days: z.number().int().nonnegative().optional(),
        prevent_double_booking_same_day: z.boolean().optional(),
        allow_weekend_events: z.boolean().optional(),
        banned_days_of_week: z.array(z.number().int().min(0).max(6)).optional(),
        banned_specific_dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
        config: z.record(z.string(), z.unknown()).optional(),
      })
      .safeParse(payload),
};

function sendError(res: Response, statusCode: number, error: ApiError): void {
  res.status(statusCode).json({ success: false, error });
}

function hasPermission(user: AuthenticatedUser, permission: string): boolean {
  const roleType = user.role?.type ?? '';
  const permissions = user.role?.permissions ?? [];
  return (
    roleType === 'super_admin' ||
    permissions.includes('*') ||
    permissions.includes(permission)
  );
}

function canReadOrgSettings(user: AuthenticatedUser): boolean {
  const roleType = user.role?.type ?? '';
  return (
    roleType === 'super_admin' ||
    roleType === 'admin' ||
    hasPermission(user, 'settings.read') ||
    hasPermission(user, 'settings.update') ||
    hasPermission(user, 'manage_org_settings')
  );
}

function canManageOrgSettings(user: AuthenticatedUser): boolean {
  const roleType = user.role?.type ?? '';
  return (
    roleType === 'super_admin' ||
    roleType === 'admin' ||
    hasPermission(user, 'settings.update') ||
    hasPermission(user, 'manage_org_settings')
  );
}

function asBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asDigestFrequency(
  value: unknown
): 'daily' | 'weekly' | 'monthly' | 'never' | undefined {
  if (value !== 'daily' && value !== 'weekly' && value !== 'monthly' && value !== 'never') {
    return undefined;
  }
  return value;
}

function buildUserSettingsPatch(payload: Record<string, unknown>): {
  enable_email_notifications?: boolean;
  enable_in_app_notifications?: boolean;
  enable_all_notifications?: boolean;
  preferences?: Record<string, unknown>;
} {
  const nestedPrefs =
    payload.preferences && typeof payload.preferences === 'object' && !Array.isArray(payload.preferences)
      ? (payload.preferences as Record<string, unknown>)
      : {};

  const enableEmail =
    asBoolean(payload.enableEmail) ?? asBoolean(payload.enable_email_notifications);
  const enableInApp =
    asBoolean(payload.enableInApp) ?? asBoolean(payload.enable_in_app_notifications);
  const enableAll =
    asBoolean(payload.enableAll) ?? asBoolean(payload.enable_all_notifications);

  const enableSms =
    asBoolean(nestedPrefs.enableSms) ??
    asBoolean(payload.enableSms) ??
    asBoolean(payload.enable_sms_notifications);
  const enablePush =
    asBoolean(nestedPrefs.enablePushNotifications) ??
    asBoolean(payload.enablePushNotifications) ??
    asBoolean(payload.enable_push_notifications);
  const enableEventNotifications =
    asBoolean(nestedPrefs.enableEventNotifications) ??
    asBoolean(payload.enableEventNotifications) ??
    asBoolean(payload.enable_event_notifications);
  const enableOrgUpdates =
    asBoolean(nestedPrefs.enableOrgUpdates) ??
    asBoolean(payload.enableOrgUpdates) ??
    asBoolean(payload.enable_org_updates);
  const emailDigestFrequency =
    asDigestFrequency(nestedPrefs.emailDigestFrequency) ??
    asDigestFrequency(nestedPrefs.digest_frequency) ??
    asDigestFrequency(payload.emailDigestFrequency) ??
    asDigestFrequency(payload.email_digest_frequency);
  const timezone = asString(nestedPrefs.timezone) ?? asString(payload.timezone);
  const language = asString(nestedPrefs.language) ?? asString(payload.language);
  const compactTables = asBoolean(nestedPrefs.compact_tables);

  const preferences: Record<string, unknown> = {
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

export async function getOrganizationSettingsController(
  req: Request,
  res: Response
): Promise<void> {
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

    if (getDatabaseConfig().provider === 'aws_postgres') {
      const repo = createSettingsRepository();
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
  } catch (error) {
    sendError(res, 500, {
      code: 'ORG_SETTINGS_FETCH_ERROR',
      message: 'Unexpected error while fetching organization settings.',
      details: process.env.NODE_ENV === 'production' ? undefined : error,
    });
  }
}

export async function updateOrganizationSettingsController(
  req: Request,
  res: Response
): Promise<void> {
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

    if (getDatabaseConfig().provider === 'aws_postgres') {
      const repo = createSettingsRepository();
      const pgRes = await repo.upsertOrganizationSettings(req.user.org_id, parsed.data);
      if (pgRes.error || !pgRes.data) {
        sendError(res, 400, {
          code: pgRes.error?.code ?? 'ORG_SETTINGS_UPDATE_FAILED',
          message: pgRes.error?.message ?? 'Failed to update organization settings.',
          details: process.env.NODE_ENV === 'production' ? undefined : pgRes.error?.details,
        });
        return;
      }

      void ActivityLogService.recordActivityLog({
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

    const result = await orgSettingsService.updateSettings(
      req.user.org_id,
      parsed.data,
      req.user.id
    );

    if (result.error || !result.data) {
      sendError(res, 400, {
        code: result.error?.code ?? 'ORG_SETTINGS_UPDATE_FAILED',
        message: result.error?.message ?? 'Failed to update organization settings.',
        details: process.env.NODE_ENV === 'production' ? undefined : result.error?.details,
      });
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch (error) {
    sendError(res, 500, {
      code: 'ORG_SETTINGS_UPDATE_ERROR',
      message: 'Unexpected error while updating organization settings.',
      details: process.env.NODE_ENV === 'production' ? undefined : error,
    });
  }
}

export async function getUserSettingsController(
  req: Request,
  res: Response
): Promise<void> {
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

    if (getDatabaseConfig().provider === 'aws_postgres') {
      const repo = createSettingsRepository();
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
  } catch (error) {
    sendError(res, 500, {
      code: 'USER_SETTINGS_FETCH_ERROR',
      message: 'Unexpected error while fetching user settings.',
      details: process.env.NODE_ENV === 'production' ? undefined : error,
    });
  }
}

export async function updateUserSettingsController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
      sendError(res, 401, {
        code: 'UNAUTHORIZED',
        message: 'Active authenticated organization user required.',
      });
      return;
    }

    const rawBody = req.body ?? {};
    const validation = validateSettingsUpdate(rawBody);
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
      ...(rawBody as Record<string, unknown>),
      ...(validation.data as unknown as Record<string, unknown>),
    });

    if (getDatabaseConfig().provider === 'aws_postgres') {
      const repo = createSettingsRepository();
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
  } catch (error) {
    sendError(res, 500, {
      code: 'USER_SETTINGS_UPDATE_ERROR',
      message: 'Unexpected error while updating user settings.',
      details: process.env.NODE_ENV === 'production' ? undefined : error,
    });
  }
}

export async function verifyFeaturePinController(
  req: Request,
  res: Response
): Promise<void> {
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
  } catch (error) {
    sendError(res, 500, {
      code: 'VERIFY_PIN_ERROR',
      message: 'Unexpected error while verifying PIN.',
      details: process.env.NODE_ENV === 'production' ? undefined : error,
    });
  }
}
