import type { Request, Response } from 'express';
import {
  buildCognitoGoogleAuthorizeUrl,
  exchangeCognitoCodeForSession,
} from '../../../../services/auth/cognito-oauth.service';
import {
  getRequestSessionMetadata,
  setRefreshCookie,
  stripRefreshToken,
} from '../../../../services/auth/http-session.service';

export async function getCognitoGoogleUrlController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const state = typeof req.query.state === 'string' ? req.query.state : undefined;
    const result = buildCognitoGoogleAuthorizeUrl(state);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    const err = error as { code?: string; message?: string; statusCode?: number };
    res.status(err.statusCode ?? 500).json({
      success: false,
      error: {
        code: err.code ?? 'COGNITO_URL_FAILED',
        message: err.message ?? 'Unable to initialize Google sign-in.',
      },
    });
  }
}

export async function cognitoGoogleCallbackController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const body = req.body ?? {};
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const redirectUri =
      typeof body.redirectUri === 'string' ? body.redirectUri.trim() : undefined;

    if (!code) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Authorization code is required.' },
      });
      return;
    }

    const session = await exchangeCognitoCodeForSession({
      code,
      redirectUri,
      meta: getRequestSessionMetadata(req),
    });

    if (session.refreshToken) {
      setRefreshCookie(res, session.refreshToken);
    }

    res.status(200).json({
      success: true,
      data: stripRefreshToken(session),
    });
  } catch (error) {
    const err = error as { code?: string; message?: string; statusCode?: number };
    res.status(err.statusCode ?? 400).json({
      success: false,
      error: {
        code: err.code ?? 'COGNITO_CALLBACK_FAILED',
        message: err.message ?? 'Failed to complete Google sign-in.',
      },
    });
  }
}
