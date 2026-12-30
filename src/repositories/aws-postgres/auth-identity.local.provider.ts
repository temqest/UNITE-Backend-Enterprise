import { randomUUID } from 'crypto';
import { getPostgresPool } from '../../lib/postgres/pg.client';
import type { AuthIdentityProvider } from '../types';

export class LocalPostgresAuthIdentityProvider implements AuthIdentityProvider {
  async createPendingUser() {
    // Passwords for facility applicants are verified & activated upon admin review.
    return { ok: true as const, authUserId: randomUUID() };
  }

  async confirmUserEmail(authUserId: string) {
    try {
      const pool = getPostgresPool();
      await pool.query(
        `UPDATE public.users SET email_verified_at = NOW(), is_active = true WHERE auth_id = $1`,
        [authUserId]
      );
      return { ok: true };
    } catch (error) {
      return { ok: false, error };
    }
  }

  async deleteUser(authUserId: string) {
    try {
      const pool = getPostgresPool();
      await pool.query(`DELETE FROM public.users WHERE auth_id = $1`, [authUserId]);
      return { ok: true };
    } catch (error) {
      return { ok: false, error };
    }
  }
}
