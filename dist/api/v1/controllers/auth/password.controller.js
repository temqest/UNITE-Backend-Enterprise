"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.forgotPasswordController = forgotPasswordController;
exports.changePasswordController = changePasswordController;
const database_config_1 = require("../../../../config/database.config");
const pg_client_1 = require("../../../../lib/postgres/pg.client");
const supabase_client_1 = require("../../../../lib/supabase/supabase.client");
const password_hash_1 = require("../../../../services/auth/password-hash");
const auth_1 = require("../../validators/auth");
function sendError(res, statusCode, error) {
    res.status(statusCode).json({ success: false, error });
}
function isLocalPostgresAuth() {
    const cfg = (0, database_config_1.getDatabaseConfig)();
    return cfg.authProvider === 'local_jwt' || cfg.provider === 'aws_postgres';
}
async function forgotPasswordController(req, res) {
    try {
        const validation = (0, auth_1.validateForgotPassword)(req.body ?? {});
        if (validation.error) {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'Invalid forgot password payload.',
                details: validation.error.issues,
            });
            return;
        }
        if (isLocalPostgresAuth()) {
            // Return generic success response to prevent account enumeration.
            // Email reset token delivery can be wired to Brevo when configured.
            res.status(200).json({
                success: true,
                data: {
                    message: 'If the email exists, a password reset link has been sent.',
                },
            });
            return;
        }
        const appUrl = process.env.FRONTEND_BASE_URL || process.env.APP_URL;
        await supabase_client_1.supabaseServer.auth.resetPasswordForEmail(validation.data.email, {
            redirectTo: appUrl ? `${appUrl.replace(/\/$/, '')}/auth/login` : undefined,
        });
        res.status(200).json({
            success: true,
            data: {
                message: 'If the email exists, a password reset link has been sent.',
            },
        });
    }
    catch (error) {
        sendError(res, 500, {
            code: 'FORGOT_PASSWORD_FAILED',
            message: 'Failed to process forgot password request.',
            details: process.env.NODE_ENV === 'production' ? undefined : error,
        });
    }
}
async function changePasswordController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false) {
            sendError(res, 401, {
                code: 'UNAUTHORIZED',
                message: 'Active authenticated user required.',
            });
            return;
        }
        const validation = (0, auth_1.validateChangePassword)(req.body ?? {});
        if (validation.error) {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'Invalid change password payload.',
                details: validation.error.issues,
            });
            return;
        }
        if (isLocalPostgresAuth()) {
            const pool = (0, pg_client_1.getPostgresPool)();
            const userRes = await pool.query(`SELECT id, password_hash, force_password_change
         FROM public.users
         WHERE id = $1 AND is_active = true
         LIMIT 1`, [req.user.id]);
            const userRow = userRes.rows[0];
            if (!userRow) {
                sendError(res, 404, {
                    code: 'USER_NOT_FOUND',
                    message: 'Active user account not found.',
                });
                return;
            }
            const isForceChange = userRow.force_password_change === true;
            if (!validation.data.currentPassword && !isForceChange) {
                sendError(res, 400, {
                    code: 'CURRENT_PASSWORD_REQUIRED',
                    message: 'Current password is required to change password.',
                });
                return;
            }
            if (validation.data.currentPassword && !(0, password_hash_1.verifyPassword)(validation.data.currentPassword, userRow.password_hash)) {
                sendError(res, 401, {
                    code: 'INVALID_CURRENT_PASSWORD',
                    message: 'The current password provided is incorrect.',
                });
                return;
            }
            const nextHash = (0, password_hash_1.hashPassword)(validation.data.newPassword);
            await pool.query(`UPDATE public.users
         SET password_hash = $1,
             force_password_change = false,
             updated_at = NOW()
         WHERE id = $2`, [nextHash, req.user.id]);
            res.status(200).json({
                success: true,
                data: {
                    message: 'Password updated successfully.',
                },
            });
            return;
        }
        const authUserId = req.user.auth_id ?? req.user.id;
        const { data: authUserData } = await supabase_client_1.supabaseServer.auth.admin.getUserById(authUserId);
        const userEmail = authUserData?.user?.email;
        const isForceChange = authUserData?.user?.user_metadata?.force_password_change === true;
        if (!validation.data.currentPassword && !isForceChange) {
            sendError(res, 400, {
                code: 'CURRENT_PASSWORD_REQUIRED',
                message: 'Current password is required to change password.',
            });
            return;
        }
        if (validation.data.currentPassword && userEmail) {
            const { error: signInError } = await supabase_client_1.supabaseServer.auth.signInWithPassword({
                email: userEmail,
                password: validation.data.currentPassword,
            });
            if (signInError) {
                sendError(res, 401, {
                    code: 'INVALID_CURRENT_PASSWORD',
                    message: 'The current password provided is incorrect.',
                });
                return;
            }
        }
        const updateResult = await supabase_client_1.supabaseServer.auth.admin.updateUserById(authUserId, {
            password: validation.data.newPassword,
            user_metadata: {
                force_password_change: false,
            },
        });
        if (updateResult.error) {
            sendError(res, 400, {
                code: 'CHANGE_PASSWORD_FAILED',
                message: 'Failed to update password.',
                details: process.env.NODE_ENV === 'production' ? undefined : updateResult.error,
            });
            return;
        }
        res.status(200).json({
            success: true,
            data: {
                message: 'Password updated successfully.',
            },
        });
    }
    catch (error) {
        sendError(res, 500, {
            code: 'CHANGE_PASSWORD_ERROR',
            message: 'Unexpected error while changing password.',
            details: process.env.NODE_ENV === 'production' ? undefined : error,
        });
    }
}
