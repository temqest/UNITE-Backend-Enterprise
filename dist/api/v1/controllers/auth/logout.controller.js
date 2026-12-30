"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.logoutController = logoutController;
const database_config_1 = require("../../../../config/database.config");
const http_session_service_1 = require("../../../../services/auth/http-session.service");
const local_auth_service_1 = require("../../../../services/auth/local-auth.service");
function sendError(res, statusCode, error) {
    res.status(statusCode).json({ success: false, error });
}
async function logoutController(req, res) {
    try {
        const dbConfig = (0, database_config_1.getDatabaseConfig)();
        if (dbConfig.authProvider === 'local_jwt' || dbConfig.provider === 'aws_postgres') {
            const token = (0, http_session_service_1.getRefreshTokenFromRequest)(req);
            const localAuth = new local_auth_service_1.LocalAuthService();
            await localAuth.logout(token ?? undefined);
            (0, http_session_service_1.clearRefreshCookie)(res);
            res.status(200).json({
                success: true,
                data: { success: true, message: 'Logged out successfully' },
            });
            return;
        }
        await (0, http_session_service_1.revokeRefreshSessionFromRequest)(req, 'logout');
        await (0, http_session_service_1.revokeSupabaseSessionFromRequest)(req);
        (0, http_session_service_1.clearRefreshCookie)(res);
        res.status(200).json({
            success: true,
            data: {
                success: true,
                message: 'Logged out successfully',
            },
        });
    }
    catch (error) {
        const authError = error;
        (0, http_session_service_1.clearRefreshCookie)(res);
        sendError(res, 500, {
            code: authError.code ?? 'LOGOUT_FAILED',
            message: authError.message ?? 'Failed to logout.',
            details: process.env.NODE_ENV === 'production' ? undefined : authError.details,
        });
    }
}
