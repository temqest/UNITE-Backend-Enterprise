import crypto from 'crypto';
import { getPostgresPool } from '../../lib/postgres/pg.client';
import { ROLE_DEFAULT_PERMISSIONS } from './rbac.constants';
import { generateRefreshToken, hashRefreshToken, signAccessToken } from './jwt.service';
import type { LocalSessionResponse } from './local-auth.service';
import type { UserRole } from './auth.types';

const REFRESH_TTL_DAYS = 14;

export interface CognitoOAuthConfig {
  issuer: string;
  domain: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export function getCognitoOAuthConfig(): CognitoOAuthConfig | null {
  const issuer = (process.env.COGNITO_ISSUER || '').trim().replace(/\/+$/, '');
  const domain = (process.env.COGNITO_DOMAIN || '').trim().replace(/\/+$/, '');
  const clientId = (process.env.COGNITO_CLIENT_ID || '').trim();
  const clientSecret = (process.env.COGNITO_CLIENT_SECRET || '').trim();
  const redirectUri = (
    process.env.COGNITO_REDIRECT_URI || 'http://localhost:3000/auth/google/callback'
  ).trim();

  if (!domain || !clientId || !clientSecret) {
    return null;
  }

  return { issuer, domain, clientId, clientSecret, redirectUri };
}

export function buildCognitoGoogleAuthorizeUrl(state?: string): {
  url: string;
  state: string;
} {
  const cfg = getCognitoOAuthConfig();
  if (!cfg) {
    const err = new Error(
      'Cognito Google OAuth is not configured on the server.'
    ) as Error & { code: string; statusCode: number };
    err.code = 'COGNITO_NOT_CONFIGURED';
    err.statusCode = 503;
    throw err;
  }

  const finalState = state?.trim() || crypto.randomBytes(16).toString('hex');
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    response_type: 'code',
    scope: 'openid email profile',
    redirect_uri: cfg.redirectUri,
    identity_provider: 'Google',
    prompt: 'select_account',
    state: finalState,
  });

  return {
    url: `${cfg.domain}/oauth2/authorize?${params.toString()}`,
    state: finalState,
  };
}

interface CognitoUserInfo {
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  given_name?: string;
  family_name?: string;
  name?: string;
}

function resolveRedirectTo(roleType: string): string {
  const normalized = roleType.toLowerCase();
  if (normalized === 'donor') return '/donor/dashboard';
  return '/dashboard';
}

export async function exchangeCognitoCodeForSession(input: {
  code: string;
  redirectUri?: string;
  meta?: { userAgent?: string; ipAddress?: string };
}): Promise<LocalSessionResponse> {
  const cfg = getCognitoOAuthConfig();
  if (!cfg) {
    const err = new Error(
      'Cognito Google OAuth is not configured on the server.'
    ) as Error & { code: string; statusCode: number };
    err.code = 'COGNITO_NOT_CONFIGURED';
    err.statusCode = 503;
    throw err;
  }

  const redirectUri = input.redirectUri?.trim() || cfg.redirectUri;
  const basicAuth = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');

  const tokenBody = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: cfg.clientId,
    code: input.code.trim(),
    redirect_uri: redirectUri,
  });

  const tokenRes = await fetch(`${cfg.domain}/oauth2/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${basicAuth}`,
    },
    body: tokenBody.toString(),
  });

  if (!tokenRes.ok) {
    const text = await tokenRes.text().catch(() => '');
    const err = new Error(
      `Failed to exchange Google authorization code with Cognito.${text ? ` (${tokenRes.status})` : ''}`
    ) as Error & { code: string; statusCode: number };
    err.code = 'COGNITO_TOKEN_EXCHANGE_FAILED';
    err.statusCode = 401;
    throw err;
  }

  const tokenPayload = (await tokenRes.json()) as {
    access_token?: string;
    id_token?: string;
  };

  if (!tokenPayload.access_token) {
    const err = new Error('Cognito did not return an access token.') as Error & {
      code: string;
      statusCode: number;
    };
    err.code = 'COGNITO_TOKEN_MISSING';
    err.statusCode = 401;
    throw err;
  }

  const userInfoRes = await fetch(`${cfg.domain}/oauth2/userInfo`, {
    headers: {
      Authorization: `Bearer ${tokenPayload.access_token}`,
    },
  });

  if (!userInfoRes.ok) {
    const err = new Error('Failed to fetch Google profile from Cognito.') as Error & {
      code: string;
      statusCode: number;
    };
    err.code = 'COGNITO_USERINFO_FAILED';
    err.statusCode = 401;
    throw err;
  }

  const userInfo = (await userInfoRes.json()) as CognitoUserInfo;
  const email = (userInfo.email || '').trim().toLowerCase();
  if (!email) {
    const err = new Error('Google account did not provide an email address.') as Error & {
      code: string;
      statusCode: number;
    };
    err.code = 'GOOGLE_EMAIL_MISSING';
    err.statusCode = 400;
    throw err;
  }

  const firstName =
    userInfo.given_name?.trim() ||
    (userInfo.name?.trim() ? userInfo.name.trim().split(/\s+/)[0] : '') ||
    'Donor';
  const lastName =
    userInfo.family_name?.trim() ||
    (userInfo.name?.trim() ? userInfo.name.trim().split(/\s+/).slice(1).join(' ') : '') ||
    'User';

  const pool = getPostgresPool();
  const existingRes = await pool.query(
    `SELECT u.*, o.id AS _org_id, o.name AS _org_name, o.code AS _org_code, o.is_active AS _org_is_active
     FROM public.users u
     LEFT JOIN public.organizations o ON o.id = u.org_id
     WHERE LOWER(u.email) = LOWER($1)
     LIMIT 1`,
    [email]
  );

  let row = existingRes.rows[0];

  if (!row) {
    // Auto-provision as a voluntary donor linked to the default active org
    const orgCode = (process.env.DEFAULT_DONOR_ORG_CODE || '').trim().toUpperCase();
    const orgRes = orgCode
      ? await pool.query(
          `SELECT id, name, code, is_active FROM public.organizations WHERE is_active = true AND UPPER(code) = $1 LIMIT 1`,
          [orgCode]
        )
      : await pool.query(
          `SELECT id, name, code, is_active FROM public.organizations WHERE is_active = true ORDER BY created_at ASC LIMIT 1`
        );

    const org = orgRes.rows[0];
    if (!org?.id) {
      const err = new Error('No active organization available for donor signup.') as Error & {
        code: string;
        statusCode: number;
      };
      err.code = 'ORG_NOT_FOUND';
      err.statusCode = 400;
      throw err;
    }

    const donorRole: UserRole = {
      type: 'donor',
      permissions: [...(ROLE_DEFAULT_PERMISSIONS.donor ?? [])],
    };

    const insertUserRes = await pool.query(
      `INSERT INTO public.users (
         org_id, email, first_name, last_name, role, is_active
       )
       VALUES ($1::uuid, $2, $3, $4, $5::jsonb, true)
       RETURNING *`,
      [org.id, email, firstName, lastName, JSON.stringify(donorRole)]
    );

    const createdUser = insertUserRes.rows[0];

    await pool.query(
      `INSERT INTO public.donor_profiles (user_id, health_info)
       VALUES ($1::uuid, '{}'::jsonb)
       ON CONFLICT (user_id) DO NOTHING`,
      [createdUser.id]
    );

    row = {
      ...createdUser,
      _org_id: org.id,
      _org_name: org.name,
      _org_code: org.code,
      _org_is_active: org.is_active,
    };
  }

  if (row.is_active === false) {
    const err = new Error('Your account is pending approval by an administrator.') as Error & {
      code: string;
      statusCode: number;
    };
    err.code = 'PENDING_APPROVAL';
    err.statusCode = 403;
    throw err;
  }

  const parsedRole = (
    typeof row.role === 'string' ? JSON.parse(row.role) : row.role
  ) as UserRole;

  const user = {
    id: String(row.id),
    auth_id: String(row.auth_id ?? row.id),
    email: String(row.email),
    first_name: String(row.first_name ?? firstName),
    last_name: String(row.last_name ?? lastName),
    full_name:
      String(row.full_name ?? `${row.first_name ?? firstName} ${row.last_name ?? lastName}`.trim()),
    org_id: row.org_id ? String(row.org_id) : null,
    role: parsedRole,
    is_active: Boolean(row.is_active),
    force_password_change: false,
    geographic_area: (row.geographic_area ?? null) as Record<string, unknown> | null,
    email_verified: true,
    created_at:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updated_at:
      row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };

  const organization = row._org_id
    ? {
        id: String(row._org_id),
        name: String(row._org_name ?? ''),
        code: row._org_code ? String(row._org_code) : undefined,
        is_active: row._org_is_active !== false,
      }
    : undefined;

  const accessToken = signAccessToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    org_id: user.org_id,
  });
  const refreshToken = generateRefreshToken();
  const tokenHash = hashRefreshToken(refreshToken);
  const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  await pool.query(
    `INSERT INTO public.app_refresh_sessions (user_id, token_hash, user_agent, ip_address, expires_at)
     VALUES ($1::uuid, $2, $3, $4, $5)`,
    [user.id, tokenHash, input.meta?.userAgent ?? null, input.meta?.ipAddress ?? null, expiresAt]
  );

  return {
    user,
    organization: organization ?? null,
    accessToken,
    refreshToken,
    redirectTo: resolveRedirectTo(user.role?.type ?? 'donor'),
  };
}
