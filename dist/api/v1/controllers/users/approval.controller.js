"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.approveStaffController = approveStaffController;
const database_config_1 = require("../../../../config/database.config");
const factory_1 = require("../../../../repositories/factory");
const supabase_client_1 = require("../../../../lib/supabase/supabase.client");
const activity_log_service_1 = require("../../../../services/activity-logs/activity-log.service");
const user_service_1 = require("../../../../services/users/user.service");
const notification_service_1 = require("../../../../services/notifications/notification.service");
const users_1 = require("../../validators/users");
const userService = new user_service_1.UserService(supabase_client_1.supabaseServer, notification_service_1.notificationService);
function sendError(res, statusCode, error) {
    res.status(statusCode).json({ success: false, error });
}
function canApproveStaff(user) {
    const roleType = user.role?.type ?? '';
    const permissions = user.role?.permissions ?? [];
    return (roleType === 'super_admin' ||
        roleType === 'admin' ||
        permissions.includes('*') ||
        permissions.includes('users.approve') ||
        permissions.includes('approve_staff'));
}
async function approveStaffController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
            sendError(res, 401, {
                code: 'UNAUTHORIZED',
                message: 'Active authenticated user with organization scope required.',
            });
            return;
        }
        if (!canApproveStaff(req.user)) {
            sendError(res, 403, {
                code: 'FORBIDDEN',
                message: 'You do not have permission to approve staff.',
            });
            return;
        }
        const validation = (0, users_1.validateStaffApproval)(req.body ?? {});
        if (!validation.success || !validation.data) {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'Invalid staff approval payload.',
                details: validation.success ? undefined : validation.error,
            });
            return;
        }
        const approvalData = validation.data;
        const requestedRole = typeof approvalData.roleType === 'string' ? approvalData.roleType : undefined;
        // Prevent privilege escalation on approval
        if (requestedRole === 'super_admin' && req.user.role?.type !== 'super_admin') {
            sendError(res, 403, {
                code: 'FORBIDDEN',
                message: 'Only super admins can assign the super_admin role.',
            });
            return;
        }
        if (requestedRole === 'admin' && req.user.role?.type !== 'super_admin') {
            sendError(res, 403, {
                code: 'FORBIDDEN',
                message: 'Only super admins can approve users as administrators.',
            });
            return;
        }
        if ((0, database_config_1.getDatabaseConfig)().provider === 'aws_postgres') {
            const repo = (0, factory_1.createStaffRepository)();
            if (approvalData.status === 'approve') {
                const result = await repo.approvePendingUser({
                    userId: approvalData.userId,
                    orgId: req.user.org_id,
                    roleType: requestedRole,
                    sector: typeof approvalData.sector === 'string' ? approvalData.sector : undefined,
                });
                if (result.error || !result.data) {
                    sendError(res, result.error?.code === 'USER_NOT_FOUND' ? 404 : 400, {
                        code: result.error?.code ?? 'STAFF_APPROVAL_FAILED',
                        message: result.error?.message ?? 'Failed to approve staff user.',
                        details: process.env.NODE_ENV === 'production' ? undefined : result.error?.details,
                    });
                    return;
                }
                void activity_log_service_1.ActivityLogService.recordActivityLog({
                    orgId: req.user.org_id,
                    actorUserId: req.user.id,
                    actorName: `${req.user.first_name ?? ''} ${req.user.last_name ?? ''}`.trim() || undefined,
                    actorEmail: req.user.email,
                    action: 'staff.approved',
                    entityType: 'staff',
                    entityId: approvalData.userId,
                    entityLabel: String(result.data.full_name ?? result.data.email ?? approvalData.userId),
                    description: `Approved pending staff signup for ${String(result.data.email ?? approvalData.userId)}.`,
                    metadata: { role: result.data.role, sector: result.data.sector },
                });
                res.status(200).json({ success: true, data: result.data });
                return;
            }
            const rejectResult = await repo.rejectPendingUser({
                userId: approvalData.userId,
                orgId: req.user.org_id,
            });
            if (rejectResult.error || !rejectResult.data) {
                sendError(res, rejectResult.error?.code === 'USER_NOT_FOUND' ? 404 : 400, {
                    code: rejectResult.error?.code ?? 'STAFF_REJECTION_FAILED',
                    message: rejectResult.error?.message ?? 'Failed to reject staff user.',
                    details: process.env.NODE_ENV === 'production' ? undefined : rejectResult.error?.details,
                });
                return;
            }
            void activity_log_service_1.ActivityLogService.recordActivityLog({
                orgId: req.user.org_id,
                actorUserId: req.user.id,
                actorName: `${req.user.first_name ?? ''} ${req.user.last_name ?? ''}`.trim() || undefined,
                actorEmail: req.user.email,
                action: 'staff.rejected',
                entityType: 'staff',
                entityId: approvalData.userId,
                entityLabel: approvalData.userId,
                description: `Rejected pending staff signup request.`,
                metadata: { reason: approvalData.reason ?? null },
            });
            res.status(200).json({ success: true, data: rejectResult.data });
            return;
        }
        if (approvalData.status === 'approve') {
            const result = await userService.approvePendingUser({
                requester_auth_id: req.user.auth_id ?? req.user.id,
                user_id: approvalData.userId,
                role_type: requestedRole,
                sector: (typeof approvalData.sector === 'string' ? approvalData.sector : undefined),
            });
            if (result.error || !result.data) {
                sendError(res, 400, {
                    code: result.error?.code ?? 'STAFF_APPROVAL_FAILED',
                    message: result.error?.message ?? 'Failed to approve staff user.',
                    details: process.env.NODE_ENV === 'production' ? undefined : result.error?.details,
                });
                return;
            }
            res.status(200).json({ success: true, data: result.data });
            return;
        }
        const { data: targetUserRaw, error: targetError } = await supabase_client_1.supabaseServer
            .from('users')
            .select('id, auth_id, is_active, org_id')
            .eq('id', approvalData.userId)
            .eq('org_id', req.user.org_id ?? '')
            .maybeSingle();
        const targetUser = targetUserRaw;
        if (targetError || !targetUser) {
            sendError(res, 400, {
                code: 'STAFF_REJECTION_FAILED',
                message: 'Failed to reject staff user.',
                details: process.env.NODE_ENV === 'production' ? undefined : targetError,
            });
            return;
        }
        if (targetUser.is_active) {
            sendError(res, 400, {
                code: 'INVALID_REJECTION_TARGET',
                message: 'Only pending signup accounts can be rejected from this flow.',
            });
            return;
        }
        const authId = typeof targetUser.auth_id === 'string' ? targetUser.auth_id : '';
        if (authId) {
            const authDelete = await supabase_client_1.supabaseServer.auth.admin.deleteUser(authId);
            if (authDelete.error) {
                sendError(res, 400, {
                    code: 'STAFF_REJECTION_FAILED',
                    message: 'Failed to reject staff user.',
                    details: process.env.NODE_ENV === 'production' ? undefined : authDelete.error,
                });
                return;
            }
        }
        else {
            await supabase_client_1.supabaseServer.from('users').delete().eq('id', approvalData.userId);
        }
        res.status(200).json({
            success: true,
            data: {
                userId: approvalData.userId,
                status: 'rejected',
            },
        });
    }
    catch (error) {
        sendError(res, 500, {
            code: 'STAFF_APPROVAL_ERROR',
            message: 'Unexpected error while processing staff approval action.',
            details: process.env.NODE_ENV === 'production' ? undefined : error,
        });
    }
}
