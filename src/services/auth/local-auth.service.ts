import { randomInt, randomUUID } from 'crypto';
import type { Pool } from 'pg';
import { getDatabaseConfig } from '../../config/database.config';
import { getPostgresPool } from '../../lib/postgres/pg.client';
import { generateRefreshToken, hashRefreshToken, signAccessToken, verifyAccessToken } from './jwt.service';
import { hashPassword, verifyPassword } from './password-hash';

const REFRESH_TTL_DAYS = Number(process.env.SESSION_MAX_AGE_DAYS || 7);

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function resolveRedirectTo(roleType?: string): string {
  return (roleType ?? '').toLowerCase() === 'donor' ? '/donor/dashboard' : '/dashboard';
}

function generateOtpCode(): string {
  return String(randomInt(100000, 1000000));
}

export interface LocalAuthError {
  code: string;
  message: string;
  statusCode: number;
}

export interface LocalUserRecord {
  id: string;
  auth_id: string;
  org_id: string | null;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  role: { type: string; permissions: string[] };
  geographic_area: Record<string, unknown> | null;
  is_active: boolean;
  force_password_change: boolean;
  email_verified: boolean;
}

export interface LocalSessionResponse {
  user: LocalUserRecord;
  organization: {
    id: string;
    name: string;
    code?: string;
    is_active: boolean;
  } | null;
  accessToken: string;
  refreshToken: string;
  redirectTo: string;
}

function mapUserRow(row: Record<string, unknown>): LocalUserRecord {
  const firstName = String(row.first_name ?? '');
  const lastName = String(row.last_name ?? '');
  const roleObj =
    row.role && typeof row.role === 'object'
      ? (row.role as { type?: string; permissions?: string[] })
      : { type: 'donor', permissions: [] };

  return {
    id: String(row.id),
    auth_id: String(row.auth_id ?? row.id),
    org_id: row.org_id ? String(row.org_id) : null,
    email: String(row.email),
    first_name: firstName,
    last_name: lastName,
    full_name: `${firstName} ${lastName}`.trim() || String(row.email),
    role: {
      type: roleObj.type ?? 'donor',
      permissions: Array.isArray(roleObj.permissions) ? roleObj.permissions : [],
    },
    geographic_area:
      row.geographic_area && typeof row.geographic_area === 'object'
        ? (row.geographic_area as Record<string, unknown>)
        : null,
    is_active: row.is_active !== false,
    force_password_change: row.force_password_change === true,
    email_verified: Boolean(row.email_verified_at),
  };
}

export class LocalAuthService {
  constructor(private readonly pool: Pool = getPostgresPool()) {}

  private async ensureDefaultPublicOrgId(): Promise<string | null> {
    const existing = await this.pool.query(
      `SELECT id FROM public.organizations WHERE lower(code) = 'unite_public' LIMIT 1`
    );
    if (existing.rows[0]?.id) {
      return String(existing.rows[0].id);
    }

    const created = await this.pool.query(
      `INSERT INTO public.organizations (name, code, contact_email, is_active, metadata)
       VALUES ('UNITE Public Donors', 'UNITE_PUBLIC', 'donors@unite.local', true, '{"system_default": true}'::jsonb)
       ON CONFLICT DO NOTHING
       RETURNING id`
    );
    if (created.rows[0]?.id) {
      return String(created.rows[0].id);
    }

    const retry = await this.pool.query(
      `SELECT id FROM public.organizations WHERE lower(code) = 'unite_public' LIMIT 1`
    );
    return retry.rows[0]?.id ? String(retry.rows[0].id) : null;
  }

  async donorSignup(input: {
    email: string;
    password: string;
    first_name: string;
    last_name: string;
    blood_type?: string;
    phone_number?: string;
    province?: string;
    city?: string;
  }): Promise<{
    data: {
      auth_user_id: string;
      pending_verification: boolean;
      silently_approved: boolean;
      verification_mode: 'silent_approve' | 'otp';
    } | null;
    error: LocalAuthError | null;
  }> {
    const email = normalizeEmail(input.email);
    const firstName = input.first_name.trim();
    const lastName = input.last_name.trim();

    if (!email || !email.includes('@')) {
      return { data: null, error: { code: 'VALIDATION_ERROR', message: 'A valid email address is required.', statusCode: 400 } };
    }
    if (!input.password || input.password.length < 8) {
      return { data: null, error: { code: 'VALIDATION_ERROR', message: 'Password must be at least 8 characters long.', statusCode: 400 } };
    }
    if (!firstName || !lastName) {
      return { data: null, error: { code: 'VALIDATION_ERROR', message: 'First name and last name are required.', statusCode: 400 } };
    }

    const verificationMode = getDatabaseConfig().emailVerificationMode;
    const isSilentApprove = verificationMode === 'silent_approve';
    const passwordHash = hashPassword(input.password);
    const authUserId = randomUUID();
    const otpCode = generateOtpCode();
    const orgId = await this.ensureDefaultPublicOrgId();

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const existing = await client.query(
        `SELECT id FROM public.users WHERE lower(email) = lower($1) LIMIT 1`,
        [email]
      );
      if (existing.rows.length > 0) {
        await client.query('ROLLBACK');
        return {
          data: null,
          error: {
            code: 'EMAIL_EXISTS',
            message: 'An account already exists for this email address.',
            statusCode: 409,
          },
        };
      }

      const geo =
        input.province || input.city
          ? { province: input.province ?? null, city: input.city ?? null }
          : null;

      const userRes = await client.query(
        `INSERT INTO public.users
          (auth_id, org_id, email, password_hash, first_name, last_name, role, geographic_area, is_active, email_verified_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10)
         RETURNING id`,
        [
          authUserId,
          orgId,
          email,
          passwordHash,
          firstName,
          lastName,
          JSON.stringify({ type: 'donor', permissions: [] }),
          geo ? JSON.stringify(geo) : null,
          isSilentApprove,
          isSilentApprove ? new Date().toISOString() : null,
        ]
      );

      const userId = String(userRes.rows[0].id);

      await client.query(
        `INSERT INTO public.donor_profiles
          (user_id, blood_type, phone_number, province, city, health_info)
         VALUES ($1, $2, $3, $4, $5, '{}'::jsonb)`,
        [
          userId,
          input.blood_type ?? null,
          input.phone_number ?? null,
          input.province ?? null,
          input.city ?? null,
        ]
      );

      // Always keep the email verification / OTP audit record intact.
      // In silent_approve mode it is immediately marked used/verified.
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      await client.query(
        `INSERT INTO public.email_verification_codes
          (auth_user_id, email, code, expires_at, attempts, max_attempts, is_used, verification_mode, verified_at)
         VALUES ($1, $2, $3, $4, 0, 5, $5, $6, $7)`,
        [
          authUserId,
          email,
          otpCode,
          expiresAt,
          isSilentApprove,
          verificationMode,
          isSilentApprove ? new Date().toISOString() : null,
        ]
      );

      await client.query('COMMIT');

      return {
        data: {
          auth_user_id: authUserId,
          pending_verification: !isSilentApprove,
          silently_approved: isSilentApprove,
          verification_mode: verificationMode,
        },
        error: null,
      };
    } catch (error: any) {
      await client.query('ROLLBACK').catch(() => {});
      if (error?.code === '23505') {
        return {
          data: null,
          error: {
            code: 'EMAIL_EXISTS',
            message: 'An account already exists for this email address.',
            statusCode: 409,
          },
        };
      }
      console.error('[local-auth] donorSignup error:', error);
      return {
        data: null,
        error: {
          code: 'DONOR_SIGNUP_FAILED',
          message: 'Unable to create donor account right now.',
          statusCode: 500,
        },
      };
    } finally {
      client.release();
    }
  }

  async login(
    input: { email: string; password: string },
    meta?: { userAgent?: string; ipAddress?: string }
  ): Promise<{ data: LocalSessionResponse | null; error: LocalAuthError | null }> {
    const email = normalizeEmail(input.email);
    const res = await this.pool.query(
      `SELECT u.*, o.id AS _org_id, o.name AS _org_name, o.code AS _org_code, o.is_active AS _org_is_active
       FROM public.users u
       LEFT JOIN public.organizations o ON o.id = u.org_id
       WHERE lower(u.email) = lower($1)
       LIMIT 1`,
      [email]
    );

    const row = res.rows[0] as Record<string, unknown> | undefined;
    if (!row || !verifyPassword(input.password, row.password_hash as string | null)) {
      return {
        data: null,
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.',
          statusCode: 401,
        },
      };
    }

    if (!row.email_verified_at) {
      return {
        data: null,
        error: {
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Please verify your email address before signing in.',
          statusCode: 403,
        },
      };
    }

    if (row.is_active === false) {
      return {
        data: null,
        error: {
          code: 'ACCOUNT_INACTIVE',
          message: 'Your account is pending approval or inactive.',
          statusCode: 403,
        },
      };
    }

    const user = mapUserRow(row);
    const organization = row._org_id
      ? {
          id: String(row._org_id),
          name: String(row._org_name ?? ''),
          code: row._org_code ? String(row._org_code) : undefined,
          is_active: row._org_is_active !== false,
        }
      : null;

    if (organization && !organization.is_active) {
      return {
        data: null,
        error: {
          code: 'ORGANIZATION_INACTIVE',
          message: 'Your organization is currently inactive.',
          statusCode: 403,
        },
      };
    }

    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      role: user.role,
      org_id: user.org_id,
    });
    const refreshToken = generateRefreshToken();
    const tokenHash = hashRefreshToken(refreshToken);
    const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

    await this.pool.query(
      `INSERT INTO public.app_refresh_sessions (user_id, token_hash, user_agent, ip_address, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [user.id, tokenHash, meta?.userAgent ?? null, meta?.ipAddress ?? null, expiresAt]
    );

    return {
      data: {
        user,
        organization,
        accessToken,
        refreshToken,
        redirectTo: resolveRedirectTo(user.role.type),
      },
      error: null,
    };
  }

  async refresh(
    rawRefreshToken: string,
    meta?: { userAgent?: string; ipAddress?: string }
  ): Promise<{ data: LocalSessionResponse | null; error: LocalAuthError | null }> {
    const tokenHash = hashRefreshToken(rawRefreshToken);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const sessionRes = await client.query(
        `SELECT * FROM public.app_refresh_sessions WHERE token_hash = $1 LIMIT 1`,
        [tokenHash]
      );
      const session = sessionRes.rows[0] as Record<string, unknown> | undefined;
      if (!session || session.revoked_at || new Date(String(session.expires_at)).getTime() <= Date.now()) {
        await client.query('ROLLBACK');
        return {
          data: null,
          error: { code: 'SESSION_EXPIRED', message: 'Your session expired. Please sign in again.', statusCode: 401 },
        };
      }

      const userRes = await client.query(
        `SELECT u.*, o.id AS _org_id, o.name AS _org_name, o.code AS _org_code, o.is_active AS _org_is_active
         FROM public.users u
         LEFT JOIN public.organizations o ON o.id = u.org_id
         WHERE u.id = $1 AND u.is_active = true
         LIMIT 1`,
        [session.user_id]
      );
      const row = userRes.rows[0] as Record<string, unknown> | undefined;
      if (!row) {
        await client.query('ROLLBACK');
        return {
          data: null,
          error: { code: 'SESSION_EXPIRED', message: 'Account is unavailable.', statusCode: 401 },
        };
      }

      await client.query(
        `UPDATE public.app_refresh_sessions SET revoked_at = NOW(), revoked_reason = 'rotated' WHERE id = $1`,
        [session.id]
      );

      const user = mapUserRow(row);
      const newRefreshToken = generateRefreshToken();
      const newHash = hashRefreshToken(newRefreshToken);
      const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

      await client.query(
        `INSERT INTO public.app_refresh_sessions (user_id, token_hash, user_agent, ip_address, expires_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [user.id, newHash, meta?.userAgent ?? null, meta?.ipAddress ?? null, expiresAt]
      );

      await client.query('COMMIT');

      const accessToken = signAccessToken({
        sub: user.id,
        email: user.email,
        role: user.role,
        org_id: user.org_id,
      });

      return {
        data: {
          user,
          organization: row._org_id
            ? {
                id: String(row._org_id),
                name: String(row._org_name ?? ''),
                code: row._org_code ? String(row._org_code) : undefined,
                is_active: row._org_is_active !== false,
              }
            : null,
          accessToken,
          refreshToken: newRefreshToken,
          redirectTo: resolveRedirectTo(user.role.type),
        },
        error: null,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('[local-auth] refresh error:', error);
      return {
        data: null,
        error: { code: 'SESSION_EXPIRED', message: 'Unable to refresh session.', statusCode: 401 },
      };
    } finally {
      client.release();
    }
  }

  async logout(rawRefreshToken?: string): Promise<void> {
    if (!rawRefreshToken) return;
    const tokenHash = hashRefreshToken(rawRefreshToken);
    await this.pool.query(
      `UPDATE public.app_refresh_sessions SET revoked_at = NOW(), revoked_reason = 'logout'
       WHERE token_hash = $1 AND revoked_at IS NULL`,
      [tokenHash]
    );
  }

  async getUserFromAccessToken(token: string): Promise<{
    user: LocalUserRecord;
    organization: LocalSessionResponse['organization'];
  } | null> {
    const payload = verifyAccessToken(token);
    if (!payload) return null;

    const res = await this.pool.query(
      `SELECT u.*, o.id AS _org_id, o.name AS _org_name, o.code AS _org_code, o.is_active AS _org_is_active
       FROM public.users u
       LEFT JOIN public.organizations o ON o.id = u.org_id
       WHERE u.id = $1 AND u.is_active = true
       LIMIT 1`,
      [payload.sub]
    );
    const row = res.rows[0] as Record<string, unknown> | undefined;
    if (!row) return null;

    return {
      user: mapUserRow(row),
      organization: row._org_id
        ? {
            id: String(row._org_id),
            name: String(row._org_name ?? ''),
            code: row._org_code ? String(row._org_code) : undefined,
            is_active: row._org_is_active !== false,
          }
        : null,
    };
  }
}
