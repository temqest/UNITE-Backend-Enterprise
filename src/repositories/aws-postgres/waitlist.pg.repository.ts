import { getPostgresPool } from '../../lib/postgres/pg.client';
import type { WaitlistRepository } from '../types';

export class PostgresWaitlistRepository implements WaitlistRepository {
  async insert(input: { email: string; source: string }) {
    try {
      const pool = getPostgresPool();
      const result = await pool.query(
        `INSERT INTO public.waitlist (email, source) VALUES ($1, $2) RETURNING id, created_at`,
        [input.email, input.source]
      );
      const row = result.rows[0];
      return {
        status: 'created' as const,
        record: {
          id: String(row.id),
          created_at: row.created_at,
        },
      };
    } catch (error: any) {
      if (error?.code === '23505') {
        return { status: 'duplicate' as const };
      }
      return {
        status: 'error' as const,
        message: 'Failed to insert waitlist record',
        details: error,
      };
    }
  }
}
