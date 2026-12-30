import type { Request, Response } from 'express';
import { getDatabaseConfig } from '../../../../config/database.config';
import {
  clearRefreshCookie,
  getRefreshTokenFromRequest,
  getRequestSessionMetadata,
  refreshAppSessionFromRequest,
  setRefreshCookie,
} from '../../../../services/auth/http-session.service';
import { LocalAuthService } from '../../../../services/auth/local-auth.service';

interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

function sendError(res: Response, statusCode: number, error: ApiError): void {
  res.status(statusCode).json({ success: false, error });
}

export async function refreshController(req: Request, res: Response): Promise<void> {
  try {
    const dbConfig = getDatabaseConfig();
    if (dbConfig.authProvider === 'local_jwt' || dbConfig.provider === 'aws_postgres') {
      const token = getRefreshTokenFromRequest(req);
      if (!token) {
        clearRefreshCookie(res);
        sendError(res, 401, {
          code: 'SESSION_EXPIRED',
          message: 'Your session expired. Please sign in again.',
        });
        return;
      }

      const localAuth = new LocalAuthService();
      const meta = getRequestSessionMetadata(req);
      const localRes = await localAuth.refresh(token, {
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
      });

      if (localRes.error || !localRes.data) {
        clearRefreshCookie(res);
        sendError(res, 401, {
          code: localRes.error?.code ?? 'SESSION_EXPIRED',
          message: localRes.error?.message ?? 'Your session expired. Please sign in again.',
        });
        return;
      }

      setRefreshCookie(res, localRes.data.refreshToken);
      const { refreshToken: _rt, ...publicSession } = localRes.data;
      res.status(200).json({ success: true, data: publicSession });
      return;
    }

    const result = await refreshAppSessionFromRequest(req);
    setRefreshCookie(res, result.refreshToken);
    res.status(200).json({ success: true, data: result.session });
  } catch (error) {
    const authError = error as Partial<ApiError>;
    clearRefreshCookie(res);
    sendError(res, 401, {
      code: authError.code ?? 'SESSION_EXPIRED',
      message: 'Your session expired. Please sign in again.',
      details: process.env.NODE_ENV === 'production' ? undefined : authError.details,
    });
  }
}

export default refreshController;
