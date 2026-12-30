"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getProfileController = getProfileController;
exports.updateProfileController = updateProfileController;
const database_config_1 = require("../../../../config/database.config");
const factory_1 = require("../../../../repositories/factory");
const staff_pg_repository_1 = require("../../../../repositories/aws-postgres/staff.pg.repository");
const supabase_client_1 = require("../../../../lib/supabase/supabase.client");
const rbac_constants_1 = require("../../../../services/auth/rbac.constants");
const profile_picture_service_1 = require("../../../../services/users/profile-picture.service");
const users_1 = require("../../validators/users");
function sendError(res, statusCode, error) {
    res.status(statusCode).json({ success: false, error });
}
function isAdminLike(user) {
    const roleType = user.role?.type ?? '';
    return roleType === 'admin' || roleType === 'super_admin';
}
async function getProfileController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false) {
            sendError(res, 401, {
                code: 'UNAUTHORIZED',
                message: 'Active authenticated user required.',
            });
            return;
        }
        const userIdFromRequest = req.params?.userId ??
            (typeof req.query?.userId === 'string' ? req.query.userId : undefined);
        const validation = (0, users_1.validateGetProfile)({ userId: userIdFromRequest });
        if (!validation.success || !validation.data) {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'Invalid profile request.',
                details: validation.success ? undefined : validation.error,
            });
            return;
        }
        const targetUserId = validation.data.userId ?? req.user.id;
        if (targetUserId !== req.user.id && !isAdminLike(req.user)) {
            sendError(res, 403, {
                code: 'FORBIDDEN',
                message: 'You can only access your own profile.',
            });
            return;
        }
        if ((0, database_config_1.getDatabaseConfig)().provider === 'aws_postgres') {
            const repo = (0, factory_1.createStaffRepository)();
            const result = await repo.findUserById(targetUserId, req.user.org_id);
            if (result.error || !result.data) {
                sendError(res, 404, {
                    code: 'PROFILE_NOT_FOUND',
                    message: 'Profile not found.',
                });
                return;
            }
            const signed = await (0, profile_picture_service_1.attachSignedProfileUrls)((0, staff_pg_repository_1.shapePgStaffRow)(result.data));
            res.status(200).json({ success: true, data: signed });
            return;
        }
        let query = supabase_client_1.supabaseServer.from('users').select('*').eq('id', targetUserId);
        if (req.user.org_id) {
            query = query.eq('org_id', req.user.org_id);
        }
        const { data, error } = await query.single();
        if (error || !data) {
            sendError(res, 404, {
                code: 'PROFILE_NOT_FOUND',
                message: 'Profile not found.',
                details: process.env.NODE_ENV === 'production' ? undefined : error,
            });
            return;
        }
        const finalData = await (0, profile_picture_service_1.attachSignedProfileUrls)(data);
        res.status(200).json({ success: true, data: finalData });
    }
    catch (error) {
        sendError(res, 500, {
            code: 'GET_PROFILE_ERROR',
            message: 'Unexpected error while fetching profile.',
            details: process.env.NODE_ENV === 'production' ? undefined : error,
        });
    }
}
async function updateProfileController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false) {
            sendError(res, 401, {
                code: 'UNAUTHORIZED',
                message: 'Active authenticated user required.',
            });
            return;
        }
        const validation = (0, users_1.validateProfileUpdate)(req.body ?? {});
        if (!validation.success || !validation.data) {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'Invalid profile update payload.',
                details: validation.success ? undefined : validation.error,
            });
            return;
        }
        const updateData = validation.data;
        const targetUserId = req.params?.userId ?? req.user.id;
        if (targetUserId !== req.user.id && !isAdminLike(req.user)) {
            sendError(res, 403, {
                code: 'FORBIDDEN',
                message: 'You can only update your own profile.',
            });
            return;
        }
        const patch = {};
        if (updateData.firstName !== undefined)
            patch.first_name = updateData.firstName;
        if (updateData.lastName !== undefined)
            patch.last_name = updateData.lastName;
        if (updateData.geographicArea !== undefined) {
            patch.geographic_area =
                updateData.geographicArea === null ? null : { city: updateData.geographicArea };
        }
        if (updateData.role !== undefined) {
            if (!isAdminLike(req.user)) {
                sendError(res, 403, {
                    code: 'FORBIDDEN',
                    message: 'Only admins can update user roles.',
                });
                return;
            }
            if (targetUserId === req.user.id) {
                sendError(res, 403, {
                    code: 'CANNOT_MODIFY_OWN_ROLE',
                    message: 'You cannot modify your own role.',
                });
                return;
            }
            const canonical = (0, rbac_constants_1.resolveCanonicalRole)(updateData.role);
            patch.role = {
                type: updateData.role,
                permissions: [...(rbac_constants_1.ROLE_DEFAULT_PERMISSIONS[canonical] ?? [])],
            };
        }
        if ((0, database_config_1.getDatabaseConfig)().provider === 'aws_postgres' && req.user.org_id) {
            const repo = (0, factory_1.createStaffRepository)();
            const result = await repo.updateStaff({
                targetUserId,
                orgId: req.user.org_id,
                patch: patch,
            });
            if (result.error || !result.data) {
                sendError(res, result.error?.code === 'USER_NOT_FOUND' ? 404 : 400, {
                    code: result.error?.code ?? 'PROFILE_UPDATE_FAILED',
                    message: result.error?.message ?? 'Failed to update profile.',
                });
                return;
            }
            res.status(200).json({ success: true, data: result.data });
            return;
        }
        const usersTable = supabase_client_1.supabaseServer.from('users');
        let query = usersTable.update(patch).eq('id', targetUserId);
        if (req.user.org_id) {
            query = query.eq('org_id', req.user.org_id);
        }
        const { data, error } = await query.select('*').single();
        if (error || !data) {
            sendError(res, 400, {
                code: 'PROFILE_UPDATE_FAILED',
                message: 'Failed to update profile.',
                details: process.env.NODE_ENV === 'production' ? undefined : error,
            });
            return;
        }
        const finalData = await (0, profile_picture_service_1.attachSignedProfileUrls)(data);
        res.status(200).json({ success: true, data: finalData });
    }
    catch (error) {
        sendError(res, 500, {
            code: 'UPDATE_PROFILE_ERROR',
            message: 'Unexpected error while updating profile.',
            details: process.env.NODE_ENV === 'production' ? undefined : error,
        });
    }
}
