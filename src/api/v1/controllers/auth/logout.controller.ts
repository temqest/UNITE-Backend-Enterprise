import type { Request, Response } from 'express';
import { getDatabaseConfig } from '../../../../config/database.config';
import {
  clearRefreshCookie,
  getRefreshTokenFromRequest,
  revokeRefreshSessionFromRequest,
  revokeSupabaseSessionFromRequest,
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

export async function logoutController(req: Request, res: Response): Promise<void> {
  try {
    const dbConfig = getDatabaseConfig();
    if (dbConfig.authProvider === 'local_jwt' || dbConfig.provider === 'aws_postgres') {
      const token = getRefreshTokenFromRequest(req);
      const localAuth = new LocalAuthService();
      await localAuth.logout(token ?? undefined);
      clearRefreshCookie(res);
      res.status(200).json({
        success: true,
        data: { success: true, message: 'Logged out successfully' },
      });
      return;
    }

    await revokeRefreshSessionFromRequest(req, 'logout');
    await revokeSupabaseSessionFromRequest(req);
    clearRefreshCookie(res);
    res.status(200).json({
      success: true,
      data: {
        success: true,
        message: 'Logged out successfully',
      },
    });
  } catch (error) {
    const authError = error as Partial<ApiError>;
    clearRefreshCookie(res);
    sendError(res, 500, {
      code: authError.code ?? 'LOGOUT_FAILED',
      message: authError.message ?? 'Failed to logout.',
      details: process.env.NODE_ENV === 'production' ? undefined : authError.details,
    });
  }
}
