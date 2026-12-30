import type { SupabaseClient } from '@supabase/supabase-js';
import type { WaitlistRepository } from '../types';

export class SupabaseWaitlistRepository implements WaitlistRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async insert(input: { email: string; source: string }) {
    const { data, error } = await this.supabase
      .from('waitlist')
      .insert([{ email: input.email, source: input.source }])
      .select('id, created_at')
      .single();

    if (error) {
      if (error.code === '23505') {
        return { status: 'duplicate' as const };
      }
      return {
        status: 'error' as const,
        message: 'Failed to insert waitlist record',
        details: error,
      };
    }

    return {
      status: 'created' as const,
      record: {
        id: String(data.id),
        created_at: data.created_at,
      },
    };
  }
}
