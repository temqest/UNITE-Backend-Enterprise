import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthIdentityProvider } from '../types';

export class SupabaseAuthIdentityProvider implements AuthIdentityProvider {
  constructor(private readonly supabase: SupabaseClient) {}

  async createPendingUser(input: {
    email: string;
    password: string;
    metadata: Record<string, unknown>;
  }) {
    const result = await this.supabase.auth.admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: false,
      user_metadata: input.metadata,
    });

    if (result.error || !result.data?.user?.id) {
      const msg = String(result.error?.message ?? '').toLowerCase();
      if (msg.includes('already') || msg.includes('registered') || msg.includes('exists')) {
        return {
          ok: false as const,
          code: 'EMAIL_EXISTS' as const,
          message: 'An account already exists for this email address.',
        };
      }
      return {
        ok: false as const,
        code: 'AUTH_ERROR' as const,
        message: 'Unable to create applicant authentication account.',
        details: result.error,
      };
    }

    return { ok: true as const, authUserId: result.data.user.id };
  }

  async confirmUserEmail(authUserId: string) {
    const result = await this.supabase.auth.admin.updateUserById(authUserId, {
      email_confirm: true,
    });
    return { ok: !result.error, error: result.error };
  }

  async deleteUser(authUserId: string) {
    const result = await this.supabase.auth.admin.deleteUser(authUserId);
    return { ok: !result.error, error: result.error };
  }
}
