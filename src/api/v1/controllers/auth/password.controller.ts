import { getDatabaseConfig } from '../../../../config/database.config';
import { getPostgresPool } from '../../../../lib/postgres/pg.client';
import { supabaseServer } from '../../../../lib/supabase/supabase.client';
import { hashPassword, verifyPassword } from '../../../../services/auth/password-hash';
import { validateChangePassword, validateForgotPassword } from '../../validators/auth';

interface AuthenticatedUser {
  id: string;
  auth_id?: string;
  is_active?: boolean;
}

interface Request {
  body?: unknown;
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

function sendError(res: Response, statusCode: number, error: ApiError): void {
  res.status(statusCode).json({ success: false, error });
}

function isLocalPostgresAuth(): boolean {
  const cfg = getDatabaseConfig();
  return cfg.authProvider === 'local_jwt' || cfg.provider === 'aws_postgres';
}

export async function forgotPasswordController(req: Request, res: Response): Promise<void> {
  try {
    const validation = validateForgotPassword(req.body ?? {});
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

    await supabaseServer.auth.resetPasswordForEmail(validation.data.email, {
      redirectTo: appUrl ? `${appUrl.replace(/\/$/, '')}/auth/login` : undefined,
    });

    res.status(200).json({
      success: true,
      data: {
        message: 'If the email exists, a password reset link has been sent.',
      },
    });
  } catch (error) {
    sendError(res, 500, {
      code: 'FORGOT_PASSWORD_FAILED',
      message: 'Failed to process forgot password request.',
      details: process.env.NODE_ENV === 'production' ? undefined : error,
    });
  }
}

export async function changePasswordController(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user?.id || req.user.is_active === false) {
      sendError(res, 401, {
        code: 'UNAUTHORIZED',
        message: 'Active authenticated user required.',
      });
      return;
    }

    const validation = validateChangePassword(req.body ?? {});
    if (validation.error) {
      sendError(res, 400, {
        code: 'VALIDATION_ERROR',
        message: 'Invalid change password payload.',
        details: validation.error.issues,
      });
      return;
    }

    if (isLocalPostgresAuth()) {
      const pool = getPostgresPool();
      const userRes = await pool.query(
        `SELECT id, password_hash, force_password_change
         FROM public.users
         WHERE id = $1 AND is_active = true
         LIMIT 1`,
        [req.user.id]
      );
      const userRow = userRes.rows[0] as
        | { id: string; password_hash: string | null; force_password_change: boolean }
        | undefined;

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

      if (validation.data.currentPassword && !verifyPassword(validation.data.currentPassword, userRow.password_hash)) {
        sendError(res, 401, {
          code: 'INVALID_CURRENT_PASSWORD',
          message: 'The current password provided is incorrect.',
        });
        return;
      }

      const nextHash = hashPassword(validation.data.newPassword);
      await pool.query(
        `UPDATE public.users
         SET password_hash = $1,
             force_password_change = false,
             updated_at = NOW()
         WHERE id = $2`,
        [nextHash, req.user.id]
      );

      res.status(200).json({
        success: true,
        data: {
          message: 'Password updated successfully.',
        },
      });
      return;
    }

    const authUserId = req.user.auth_id ?? req.user.id;
    const { data: authUserData } = await supabaseServer.auth.admin.getUserById(authUserId);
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
      const { error: signInError } = await supabaseServer.auth.signInWithPassword({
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

    const updateResult = await supabaseServer.auth.admin.updateUserById(authUserId, {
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
  } catch (error) {
    sendError(res, 500, {
      code: 'CHANGE_PASSWORD_ERROR',
      message: 'Unexpected error while changing password.',
      details: process.env.NODE_ENV === 'production' ? undefined : error,
    });
  }
}
