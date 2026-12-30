"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.refreshController = refreshController;
const database_config_1 = require("../../../../config/database.config");
const http_session_service_1 = require("../../../../services/auth/http-session.service");
const local_auth_service_1 = require("../../../../services/auth/local-auth.service");
function sendError(res, statusCode, error) {
    res.status(statusCode).json({ success: false, error });
}
async function refreshController(req, res) {
    try {
        const dbConfig = (0, database_config_1.getDatabaseConfig)();
        if (dbConfig.authProvider === 'local_jwt' || dbConfig.provider === 'aws_postgres') {
            const token = (0, http_session_service_1.getRefreshTokenFromRequest)(req);
            if (!token) {
                (0, http_session_service_1.clearRefreshCookie)(res);
                sendError(res, 401, {
                    code: 'SESSION_EXPIRED',
                    message: 'Your session expired. Please sign in again.',
                });
                return;
            }
            const localAuth = new local_auth_service_1.LocalAuthService();
            const meta = (0, http_session_service_1.getRequestSessionMetadata)(req);
            const localRes = await localAuth.refresh(token, {
                userAgent: meta.userAgent,
                ipAddress: meta.ipAddress,
            });
            if (localRes.error || !localRes.data) {
                (0, http_session_service_1.clearRefreshCookie)(res);
                sendError(res, 401, {
                    code: localRes.error?.code ?? 'SESSION_EXPIRED',
                    message: localRes.error?.message ?? 'Your session expired. Please sign in again.',
                });
                return;
            }
            (0, http_session_service_1.setRefreshCookie)(res, localRes.data.refreshToken);
            const { refreshToken: _rt, ...publicSession } = localRes.data;
            res.status(200).json({ success: true, data: publicSession });
            return;
        }
        const result = await (0, http_session_service_1.refreshAppSessionFromRequest)(req);
        (0, http_session_service_1.setRefreshCookie)(res, result.refreshToken);
        res.status(200).json({ success: true, data: result.session });
    }
    catch (error) {
        const authError = error;
        (0, http_session_service_1.clearRefreshCookie)(res);
        sendError(res, 401, {
            code: authError.code ?? 'SESSION_EXPIRED',
            message: 'Your session expired. Please sign in again.',
            details: process.env.NODE_ENV === 'production' ? undefined : authError.details,
        });
    }
}
exports.default = refreshController;
