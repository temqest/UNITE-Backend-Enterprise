import { getDatabaseConfig } from '../../../../config/database.config';
import { createStaffRepository } from '../../../../repositories/factory';
import { shapePgStaffRow } from '../../../../repositories/aws-postgres/staff.pg.repository';
import { supabaseServer } from '../../../../lib/supabase/supabase.client';
import { ActivityLogService } from '../../../../services/activity-logs/activity-log.service';
import { UserService } from '../../../../services/users/user.service';
import { notificationService } from '../../../../services/notifications/notification.service';
import {
  resolveCanonicalRole,
  ROLE_DEFAULT_PERMISSIONS,
} from '../../../../services/auth/rbac.constants';
import { attachSignedProfileUrls } from '../../../../services/users/profile-picture.service';

interface UserRole {
  type?: string;
  permissions?: string[];
}

interface AuthenticatedUser {
  id: string;
  auth_id?: string;
  org_id?: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  is_active?: boolean;
  role?: UserRole;
}

interface Request {
  params?: Record<string, string | undefined>;
  query?: Record<string, unknown>;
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

interface UserRowLike {
  id: string;
  auth_id?: string | null;
  org_id: string | null;
  role?: { type?: string; permissions?: string[] } | string | null;
  geographic_area?: Record<string, unknown> | null;
  [key: string]: unknown;
}

const userService = new UserService(supabaseServer, notificationService);

function sendError(res: Response, statusCode: number, error: ApiError): void {
  res.status(statusCode).json({ success: false, error });
}

function isAdminLike(user: AuthenticatedUser): boolean {
  const roleType = user.role?.type ?? '';
  return roleType === 'admin' || roleType === 'super_admin';
}

function hasManageUsersPermission(user: AuthenticatedUser): boolean {
  const permissions = user.role?.permissions ?? [];
  return (
    permissions.includes('*') ||
    permissions.includes('users.invite') ||
    permissions.includes('manage_staff')
  );
}

function normalizeOptionalText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function buildRoleFromInput(roleTypeRaw: string): { type: string; permissions: string[] } {
  const roleType = roleTypeRaw.trim();
  const canonical = resolveCanonicalRole(roleType);
  const defaultPermissions = ROLE_DEFAULT_PERMISSIONS[canonical] ?? [];

  if (roleType === canonical || roleType === 'super_admin') {
    return { type: roleType, permissions: [...defaultPermissions] };
  }
  return { type: roleType, permissions: [] };
}

function toGeographicAreaObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return { ...(value as Record<string, unknown>) };
}

function hasOwnKeys(value: Record<string, unknown>): boolean {
  return Object.keys(value).length > 0;
}

function shapeStaffResponse(user: UserRowLike): Record<string, unknown> {
  const geographic = toGeographicAreaObject(user.geographic_area);
  const resolvedRole =
    typeof user.role === 'string'
      ? user.role
      : typeof user.role === 'object' && user.role
        ? String((user.role as { type?: string }).type ?? '')
        : '';

  return {
    ...user,
    role: resolvedRole || null,
    status: user.is_active === true ? 'active' : 'pending',
    sector: geographic.sector ?? null,
    province: geographic.province ?? null,
    district: geographic.district ?? null,
    municipality: geographic.municipality ?? null,
  };
}

export async function listStaffController(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
      sendError(res, 401, {
        code: 'UNAUTHORIZED',
        message: 'Active authenticated user with organization scope required.',
      });
      return;
    }

    const roleFilter = normalizeOptionalText(req.query?.role);
    const search = normalizeOptionalText(req.query?.search);

    if (getDatabaseConfig().provider === 'aws_postgres') {
      const repo = createStaffRepository();
      const pgResult = await repo.listStaff({
        orgId: req.user.org_id,
        excludeUserId: req.user.id,
        requesterRole: req.user.role?.type,
        roleFilter: roleFilter ?? undefined,
        search: search ?? undefined,
      });

      if (pgResult.error || !pgResult.data) {
        sendError(res, 400, {
          code: pgResult.error?.code ?? 'STAFF_LIST_FAILED',
          message: pgResult.error?.message ?? 'Failed to list staff users.',
          details: process.env.NODE_ENV === 'production' ? undefined : pgResult.error?.details,
        });
        return;
      }

      res.status(200).json({ success: true, data: pgResult.data });
      return;
    }

    let query = supabaseServer
      .from('users')
      .select('*')
      .eq('org_id', req.user.org_id)
      .neq('id', req.user.id)
      .order('created_at', { ascending: false });

    if (roleFilter) {
      query = query.eq('role->>type', roleFilter);
    }

    if (req.user.role?.type !== 'super_admin') {
      query = query.neq('role->>type', 'super_admin');
    }

    if (search) {
      const escaped = search.replace(/[%_]/g, '\\$&');
      query = query.or(
        `first_name.ilike.%${escaped}%,last_name.ilike.%${escaped}%,email.ilike.%${escaped}%`
      );
    }

    const { data, error } = await query;
    if (error) {
      sendError(res, 400, {
        code: 'STAFF_LIST_FAILED',
        message: 'Failed to list staff users.',
        details: process.env.NODE_ENV === 'production' ? undefined : error,
      });
      return;
    }

    const users = Array.isArray(data) ? data.map((user) => shapeStaffResponse(user as UserRowLike)) : [];
    const usersWithUrls = await attachSignedProfileUrls(users as any);
    res.status(200).json({ success: true, data: usersWithUrls });
  } catch (error) {
    sendError(res, 500, {
      code: 'STAFF_LIST_ERROR',
      message: 'Unexpected error while listing staff users.',
      details: process.env.NODE_ENV === 'production' ? undefined : error,
    });
  }
}

export async function createStaffManagementController(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
      sendError(res, 401, {
        code: 'UNAUTHORIZED',
        message: 'Active authenticated user with organization scope required.',
      });
      return;
    }

    if (!isAdminLike(req.user) && !hasManageUsersPermission(req.user)) {
      sendError(res, 403, {
        code: 'FORBIDDEN',
        message: 'You do not have permission to create staff users.',
      });
      return;
    }

    const body = req.body ?? {};
    const options = Array.isArray(body.options)
      ? body.options.filter((item): item is string => typeof item === 'string')
      : [];
    const shouldSpecifyLocation = options.includes('specify_location');

    const geographicArea: Record<string, unknown> = {
      sector: normalizeOptionalText(body.sector) ?? 'none',
      options,
    };

    const incomingProvince = normalizeOptionalText(body.province);
    const incomingDistrict = normalizeOptionalText(body.district);
    const incomingMunicipality = normalizeOptionalText(body.municipality);
    if (incomingProvince) geographicArea.province = incomingProvince;
    if (incomingDistrict) geographicArea.district = incomingDistrict;
    if (incomingMunicipality) geographicArea.municipality = incomingMunicipality;

    if (shouldSpecifyLocation) {
      const incomingDesignations = body.geographic_designations;
      if (Array.isArray(incomingDesignations) && incomingDesignations.length > 0) {
        geographicArea.assigned_areas = incomingDesignations;
      }
    }

    const roleType = normalizeOptionalText(body.role);
    if (!roleType) {
      sendError(res, 400, {
        code: 'VALIDATION_ERROR',
        message: 'Role is required.',
      });
      return;
    }

    // Prevent privilege escalation on creation
    if (roleType === 'super_admin' && req.user.role?.type !== 'super_admin') {
      sendError(res, 403, {
        code: 'FORBIDDEN',
        message: 'Only super admins can create super admin accounts.',
      });
      return;
    }
    if (roleType === 'admin' && req.user.role?.type !== 'super_admin') {
      sendError(res, 403, {
        code: 'FORBIDDEN',
        message: 'Only super admins can create admin accounts.',
      });
      return;
    }

    if (getDatabaseConfig().provider === 'aws_postgres') {
      const repo = createStaffRepository();
      const created = await repo.createStaff({
        orgId: req.user.org_id,
        email: String(body.email ?? ''),
        firstName: String(body.first_name ?? ''),
        lastName: String(body.last_name ?? ''),
        password: String(body.password ?? ''),
        role: roleType,
        geographicArea: hasOwnKeys(geographicArea) ? geographicArea : null,
        phoneNumber: normalizeOptionalText(body.phone_number) ?? null,
        forcePasswordChange: body.force_password_change === true,
      });

      if (created.error || !created.data) {
        const status = created.error?.code === 'EMAIL_EXISTS' ? 409 : 400;
        sendError(res, status, {
          code: created.error?.code ?? 'CREATE_STAFF_FAILED',
          message: created.error?.message ?? 'Failed to create staff user.',
          details: process.env.NODE_ENV === 'production' ? undefined : created.error?.details,
        });
        return;
      }

      void ActivityLogService.recordActivityLog({
        orgId: req.user.org_id,
        actorUserId: req.user.id,
        actorName: `${req.user.first_name ?? ''} ${req.user.last_name ?? ''}`.trim() || undefined,
        actorEmail: req.user.email,
        action: 'staff.created',
        entityType: 'staff',
        entityId: String(created.data.id ?? ''),
        entityLabel: String(created.data.full_name ?? created.data.email ?? ''),
        description: `Created staff account for ${String(created.data.email ?? '')} with role ${roleType}.`,
        metadata: { role: roleType },
      });

      res.status(201).json({ success: true, data: created.data });
      return;
    }

    const result = await userService.adminCreateStaff({
      requester_auth_id: req.user.auth_id ?? req.user.id,
      org_id: req.user.org_id,
      email: String(body.email ?? ''),
      first_name: String(body.first_name ?? ''),
      last_name: String(body.last_name ?? ''),
      role: buildRoleFromInput(roleType),
      geographic_area: hasOwnKeys(geographicArea) ? geographicArea : null,
      send_invite_email: false,
      temporary_password: String(body.password ?? ''),
    });

    if (result.error || !result.data?.user) {
      sendError(res, 400, {
        code: result.error?.code ?? 'CREATE_STAFF_FAILED',
        message: result.error?.message ?? 'Failed to create staff user.',
        details: process.env.NODE_ENV === 'production' ? undefined : result.error?.details,
      });
      return;
    }

    if (body.force_password_change === true && result.data.auth_user_id) {
      await supabaseServer.auth.admin.updateUserById(result.data.auth_user_id, {
        user_metadata: { force_password_change: true },
      });
    }

    const finalUser = await attachSignedProfileUrls(
      shapeStaffResponse(result.data.user as unknown as UserRowLike) as any
    );
    res.status(201).json({ success: true, data: finalUser });
  } catch (error) {
    sendError(res, 500, {
      code: 'CREATE_STAFF_ERROR',
      message: 'Unexpected error while creating staff user.',
      details: process.env.NODE_ENV === 'production' ? undefined : error,
    });
  }
}

export async function updateStaffManagementController(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
      sendError(res, 401, {
        code: 'UNAUTHORIZED',
        message: 'Active authenticated user with organization scope required.',
      });
      return;
    }

    const targetUserId = req.params?.id;
    if (!targetUserId) {
      sendError(res, 400, {
        code: 'VALIDATION_ERROR',
        message: 'User id is required.',
      });
      return;
    }

    const isPg = getDatabaseConfig().provider === 'aws_postgres';
    const pgRepo = isPg ? createStaffRepository() : null;

    let existingUser: UserRowLike | null = null;
    if (isPg && pgRepo) {
      const found = await pgRepo.findUserById(targetUserId);
      if (found.error || !found.data) {
        sendError(res, 404, { code: 'USER_NOT_FOUND', message: 'Staff user not found.' });
        return;
      }
      existingUser = found.data as unknown as UserRowLike;
    } else {
      const { data: existingUserRaw, error: existingError } = await supabaseServer
        .from('users')
        .select('*')
        .eq('id', targetUserId)
        .maybeSingle();

      if (existingError || !existingUserRaw) {
        sendError(res, 404, {
          code: 'USER_NOT_FOUND',
          message: 'Staff user not found.',
          details: process.env.NODE_ENV === 'production' ? undefined : existingError,
        });
        return;
      }
      existingUser = existingUserRaw as UserRowLike;
    }

    if (existingUser.org_id !== req.user.org_id) {
      sendError(res, 403, {
        code: 'UNAUTHORIZED_ACCESS',
        message: 'You do not have permission to access this resource. It belongs to another organization.',
      });
      return;
    }

    const actorRole = req.user.role?.type || '';
    const targetRoleObj = typeof existingUser.role === 'string' ? existingUser.role : existingUser.role?.type;
    const targetRole = String(targetRoleObj || '');
    const isSelf = targetUserId === req.user.id;

    if (targetRole === 'super_admin') {
      if (!isSelf) {
        sendError(res, 403, {
          code: 'PROTECTED_SUPER_ADMIN',
          message: 'You do not have permission to modify a super admin account.',
        });
        return;
      }
    } else {
      let allowed = false;
      if (isSelf) allowed = true;
      else if (actorRole === 'super_admin') allowed = true;
      else if (actorRole === 'admin') allowed = targetRole !== 'admin' && targetRole !== 'super_admin';
      else if (actorRole === 'coordinator') allowed = targetRole === 'stakeholder';

      if (!allowed) {
        sendError(res, 403, {
          code: 'FORBIDDEN',
          message: 'You do not have permission to update this user.',
        });
        return;
      }
    }

    const body = req.body ?? {};
    const patch: Record<string, unknown> = {};

    const firstName = normalizeOptionalText(body.first_name);
    if (firstName !== undefined) patch.first_name = firstName;

    const lastName = normalizeOptionalText(body.last_name);
    if (lastName !== undefined) patch.last_name = lastName;

    const incomingEmail = normalizeOptionalText(body.email);
    if (incomingEmail !== undefined && incomingEmail.toLowerCase() !== String(existingUser.email).toLowerCase()) {
      if (!isPg) {
        const authId = String(existingUser.auth_id ?? '');
        if (!authId) {
          sendError(res, 400, {
            code: 'USER_UPDATE_FAILED',
            message: 'Target user is missing auth_id and cannot update email.',
          });
          return;
        }
        const authResult = await supabaseServer.auth.admin.updateUserById(authId, {
          email: incomingEmail.toLowerCase(),
        });
        if (authResult.error) {
          sendError(res, 400, {
            code: 'AUTH_EMAIL_UPDATE_FAILED',
            message: 'Failed to update auth email.',
            details: process.env.NODE_ENV === 'production' ? undefined : authResult.error,
          });
          return;
        }
      }
      patch.email = incomingEmail.toLowerCase();
    }

    const incomingRole = normalizeOptionalText(body.role);
    if (incomingRole !== undefined && incomingRole !== targetRole) {
      if (isSelf) {
        sendError(res, 403, {
          code: 'CANNOT_MODIFY_OWN_ROLE',
          message: 'You cannot modify your own role.',
        });
        return;
      }
      if (actorRole !== 'super_admin' && actorRole !== 'admin') {
        sendError(res, 403, {
          code: 'FORBIDDEN',
          message: 'Only administrators can modify user roles.',
        });
        return;
      }
      if (
        actorRole === 'admin' &&
        (incomingRole === 'admin' || incomingRole === 'super_admin' || targetRole === 'admin')
      ) {
        sendError(res, 403, {
          code: 'FORBIDDEN',
          message: 'Admins cannot assign admin roles or modify other admins.',
        });
        return;
      }
      if (targetRole === 'super_admin') {
        sendError(res, 403, {
          code: 'CANNOT_MODIFY_SUPER_ADMIN_ROLE',
          message: 'Super admin role cannot be modified.',
        });
        return;
      }
      patch.role = buildRoleFromInput(incomingRole);
    }

    if (body.status !== undefined || body.is_active !== undefined) {
      if (isSelf) {
        sendError(res, 403, {
          code: 'CANNOT_MODIFY_OWN_STATUS',
          message: 'You cannot modify your own active status.',
        });
        return;
      }
      if (actorRole !== 'super_admin' && actorRole !== 'admin') {
        sendError(res, 403, {
          code: 'FORBIDDEN',
          message: 'Only administrators can modify user active status.',
        });
        return;
      }
      patch.is_active = body.status === 'active' || body.is_active === true;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'phone_number')) {
      patch.phone_number = normalizeOptionalText(body.phone_number) ?? null;
    }

    const geographic = toGeographicAreaObject(existingUser.geographic_area);
    let shouldPatchGeographic = false;

    const incomingSector = normalizeOptionalText(body.sector);
    if (incomingSector !== undefined) {
      geographic.sector = incomingSector;
      shouldPatchGeographic = true;
    }

    const incomingProvince = normalizeOptionalText(body.province);
    if (incomingProvince !== undefined) {
      geographic.province = incomingProvince;
      shouldPatchGeographic = true;
    }

    const incomingDistrict = normalizeOptionalText(body.district);
    if (incomingDistrict !== undefined) {
      geographic.district = incomingDistrict;
      shouldPatchGeographic = true;
    }

    const incomingMunicipality = normalizeOptionalText(body.municipality);
    if (incomingMunicipality !== undefined) {
      geographic.municipality = incomingMunicipality;
      shouldPatchGeographic = true;
    }

    const incomingArea = normalizeOptionalText(body.geographic_area);
    if (incomingArea !== undefined) {
      geographic.city = incomingArea;
      shouldPatchGeographic = true;
    }

    if (Array.isArray(body.geographic_designations)) {
      geographic.assigned_areas = body.geographic_designations;
      shouldPatchGeographic = true;
    }

    if (shouldPatchGeographic) {
      patch.geographic_area = hasOwnKeys(geographic) ? geographic : null;
    }

    if (isPg && pgRepo) {
      const updateRes = await pgRepo.updateStaff({
        targetUserId,
        orgId: req.user.org_id,
        patch: patch as any,
      });

      if (updateRes.error || !updateRes.data) {
        const status = updateRes.error?.code === 'EMAIL_EXISTS' ? 409 : 400;
        sendError(res, status, {
          code: updateRes.error?.code ?? 'USER_UPDATE_FAILED',
          message: updateRes.error?.message ?? 'Failed to update staff user.',
        });
        return;
      }

      if (Object.keys(patch).length > 0) {
        void ActivityLogService.recordActivityLog({
          orgId: req.user.org_id,
          actorUserId: req.user.id,
          actorName: `${req.user.first_name ?? ''} ${req.user.last_name ?? ''}`.trim() || undefined,
          actorEmail: req.user.email,
          action: 'staff.updated',
          entityType: 'staff',
          entityId: targetUserId,
          entityLabel: String(updateRes.data.full_name ?? updateRes.data.email ?? targetUserId),
          description: `Updated staff profile for ${String(updateRes.data.email ?? targetUserId)}.`,
          metadata: { updated_fields: Object.keys(patch) },
        });
      }

      res.status(200).json({ success: true, data: updateRes.data });
      return;
    }

    if (Object.keys(patch).length === 0) {
      const finalUser = await attachSignedProfileUrls(shapeStaffResponse(existingUser) as any);
      res.status(200).json({ success: true, data: finalUser });
      return;
    }

    const usersTable = supabaseServer.from('users') as any;
    const { data: updatedRaw, error: updateError } = await usersTable
      .update(patch)
      .eq('id', targetUserId)
      .eq('org_id', req.user.org_id)
      .select('*')
      .single();

    const updated = updatedRaw as UserRowLike | null;
    if (updateError || !updated) {
      sendError(res, 400, {
        code: 'USER_UPDATE_FAILED',
        message: 'Failed to update staff user.',
        details: process.env.NODE_ENV === 'production' ? undefined : updateError,
      });
      return;
    }

    const finalUser = await attachSignedProfileUrls(shapeStaffResponse(updated) as any);
    res.status(200).json({ success: true, data: finalUser });
  } catch (error) {
    sendError(res, 500, {
      code: 'USER_UPDATE_ERROR',
      message: 'Unexpected error while updating staff user.',
      details: process.env.NODE_ENV === 'production' ? undefined : error,
    });
  }
}

export async function deleteStaffManagementController(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
      sendError(res, 401, {
        code: 'UNAUTHORIZED',
        message: 'Active authenticated user with organization scope required.',
      });
      return;
    }

    const targetUserId = req.params?.id;
    if (!targetUserId) {
      sendError(res, 400, {
        code: 'VALIDATION_ERROR',
        message: 'User id is required.',
      });
      return;
    }

    if (targetUserId === req.user.id) {
      sendError(res, 400, {
        code: 'INVALID_OPERATION',
        message: 'You cannot delete your own account.',
      });
      return;
    }

    const actorRole = req.user.role?.type || '';
    if (actorRole !== 'super_admin' && actorRole !== 'admin') {
      sendError(res, 403, {
        code: 'FORBIDDEN',
        message: 'Only administrators can delete staff accounts.',
      });
      return;
    }

    if (getDatabaseConfig().provider === 'aws_postgres') {
      const repo = createStaffRepository();
      const targetRes = await repo.findUserById(targetUserId);
      if (targetRes.error || !targetRes.data) {
        sendError(res, 404, { code: 'USER_NOT_FOUND', message: 'Staff user not found.' });
        return;
      }

      if (targetRes.data.org_id !== req.user.org_id) {
        sendError(res, 403, {
          code: 'UNAUTHORIZED_ACCESS',
          message: 'You do not have permission to access this resource. It belongs to another organization.',
        });
        return;
      }

      const targetRole =
        typeof targetRes.data.role === 'string'
          ? targetRes.data.role
          : String(targetRes.data.role?.type ?? '');

      if (targetRole === 'super_admin') {
        sendError(res, 403, {
          code: 'CANNOT_DELETE_SUPER_ADMIN',
          message: 'Super admin accounts cannot be deleted.',
        });
        return;
      }
      if (actorRole === 'admin' && targetRole === 'admin') {
        sendError(res, 403, {
          code: 'FORBIDDEN',
          message: 'Admins cannot delete other admin accounts.',
        });
        return;
      }

      const delRes = await repo.deleteStaff({
        targetUserId,
        orgId: req.user.org_id,
      });

      if (delRes.error || !delRes.data) {
        sendError(res, 400, {
          code: delRes.error?.code ?? 'USER_DELETE_FAILED',
          message: delRes.error?.message ?? 'Failed to delete staff user.',
        });
        return;
      }

      void ActivityLogService.recordActivityLog({
        orgId: req.user.org_id,
        actorUserId: req.user.id,
        actorName: `${req.user.first_name ?? ''} ${req.user.last_name ?? ''}`.trim() || undefined,
        actorEmail: req.user.email,
        action: 'staff.deleted',
        entityType: 'staff',
        entityId: targetUserId,
        entityLabel: targetRes.data.email,
        description: `Deleted staff account ${targetRes.data.email}.`,
      });

      res.status(200).json({ success: true, data: delRes.data });
      return;
    }

    const { data: targetUserRaw, error: targetError } = await supabaseServer
      .from('users')
      .select('id, auth_id, org_id, role')
      .eq('id', targetUserId)
      .maybeSingle();

    const targetUser = targetUserRaw as { auth_id?: string; role?: unknown; org_id: string } | null;

    if (targetError || !targetUser) {
      sendError(res, 404, {
        code: 'USER_NOT_FOUND',
        message: 'Staff user not found.',
        details: process.env.NODE_ENV === 'production' ? undefined : targetError,
      });
      return;
    }

    if (targetUser.org_id !== req.user.org_id) {
      sendError(res, 403, {
        code: 'UNAUTHORIZED_ACCESS',
        message: 'You do not have permission to access this resource. It belongs to another organization.',
      });
      return;
    }

    const targetRoleObj =
      typeof targetUser.role === 'string' ? targetUser.role : (targetUser.role as { type?: string })?.type;
    const targetRole = String(targetRoleObj || '');

    if (targetRole === 'super_admin') {
      sendError(res, 403, {
        code: 'CANNOT_DELETE_SUPER_ADMIN',
        message: 'Super admin accounts cannot be deleted.',
      });
      return;
    }

    if (actorRole === 'admin' && targetRole === 'admin') {
      sendError(res, 403, {
        code: 'FORBIDDEN',
        message: 'Admins cannot delete other admin accounts.',
      });
      return;
    }

    const authId = String(targetUser.auth_id ?? '');
    if (!authId) {
      sendError(res, 400, {
        code: 'USER_DELETE_FAILED',
        message: 'Target user is missing auth_id and cannot be deleted safely.',
      });
      return;
    }

    const authDelete = await supabaseServer.auth.admin.deleteUser(authId);
    if (authDelete.error) {
      sendError(res, 400, {
        code: 'AUTH_DELETE_FAILED',
        message: 'Failed to delete auth user.',
        details: process.env.NODE_ENV === 'production' ? undefined : authDelete.error,
      });
      return;
    }

    res.status(200).json({ success: true, data: null });
  } catch (error) {
    sendError(res, 500, {
      code: 'USER_DELETE_ERROR',
      message: 'Unexpected error while deleting staff user.',
      details: process.env.NODE_ENV === 'production' ? undefined : error,
    });
  }
}

export { shapePgStaffRow };
