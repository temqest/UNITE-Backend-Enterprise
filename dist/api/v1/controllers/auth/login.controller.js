"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loginController = loginController;
const database_config_1 = require("../../../../config/database.config");
const auth_1 = require("../../../../services/auth");
const http_session_service_1 = require("../../../../services/auth/http-session.service");
const local_auth_service_1 = require("../../../../services/auth/local-auth.service");
const auth_2 = require("../../validators/auth");
function sendError(res, statusCode, error) {
    res.status(statusCode).json({ success: false, error });
}
async function loginController(req, res) {
    try {
        const validation = (0, auth_2.validateLogin)(req.body ?? {});
        if (validation.error) {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'Invalid login payload.',
                details: validation.error.issues,
            });
            return;
        }
        const dbConfig = (0, database_config_1.getDatabaseConfig)();
        if (dbConfig.authProvider === 'local_jwt' || dbConfig.provider === 'aws_postgres') {
            const localAuth = new local_auth_service_1.LocalAuthService();
            const meta = (0, http_session_service_1.getRequestSessionMetadata)(req);
            const localRes = await localAuth.login(validation.data, {
                userAgent: meta.userAgent,
                ipAddress: meta.ipAddress,
            });
            if (localRes.error || !localRes.data) {
                sendError(res, localRes.error?.statusCode ?? 401, {
                    code: localRes.error?.code ?? 'INVALID_CREDENTIALS',
                    message: localRes.error?.message ?? 'Invalid email or password.',
                });
                return;
            }
            (0, http_session_service_1.setRefreshCookie)(res, localRes.data.refreshToken);
            const { refreshToken: _rt, ...publicSession } = localRes.data;
            res.status(200).json({
                success: true,
                data: publicSession,
            });
            return;
        }
        const result = await (0, auth_1.loginWithEmailPassword)(validation.data);
        let refreshWarning;
        if (result.refreshToken) {
            const persistence = await (0, http_session_service_1.tryCreateAppRefreshSession)(result.user, result.refreshToken, result.accessToken, (0, http_session_service_1.getRequestSessionMetadata)(req));
            if (persistence.ok) {
                (0, http_session_service_1.setRefreshCookie)(res, result.refreshToken);
            }
            else {
                refreshWarning = persistence.warning;
            }
        }
        res.status(200).json({
            success: true,
            data: {
                ...(0, http_session_service_1.stripRefreshToken)(result),
                ...(refreshWarning ? { refreshWarning } : {}),
            },
        });
    }
    catch (error) {
        const authError = error;
        sendError(res, 401, {
            code: authError.code ?? 'LOGIN_FAILED',
            message: authError.message ?? 'Failed to login.',
            details: process.env.NODE_ENV === 'production' ? undefined : authError.details,
        });
    }
}
