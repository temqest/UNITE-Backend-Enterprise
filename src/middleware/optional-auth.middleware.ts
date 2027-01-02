import type { NextFunction, Request, Response } from 'express';

type MaybeAuthRequest = Request & {
  user?: {
    id: string;
    auth_id?: string;
    org_id?: string;
    email?: string;
    full_name?: string;
    first_name?: string;
    last_name?: string;
    is_active?: boolean;
    canonical_role?: string;
    role?: {
      type?: string;
      permissions?: string[];
    };
  };
};

/**
 * Populates `req.user` when a valid Bearer token is supplied,
 * otherwise proceeds silently as an anonymous request.
 */
export async function optionalAuthMiddleware(
  req: MaybeAuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }

  try {
    const { getDatabaseConfig } = require('../config/database.config');
    const dbConfig = getDatabaseConfig();
    if (dbConfig.authProvider === 'local_jwt' || dbConfig.provider === 'aws_postgres') {
      const token = authHeader.slice(7).trim();
      if (token) {
        const { LocalAuthService } = require('../services/auth/local-auth.service');
        const localAuth = new LocalAuthService();
        const resolved = await localAuth.getUserFromAccessToken(token);
        if (resolved?.user?.id) {
          req.user = resolved.user;
        }
      }
    } else {
      const authService = require('../services/auth/session.service');
      const resolvedUser = await authService.getUserFromRequest(authHeader);
      if (resolvedUser?.id) {
        req.user = resolvedUser;
      }
    }
  } catch {
    // Invalid or expired optional token should not block public endpoints.
  }

  next();
}
