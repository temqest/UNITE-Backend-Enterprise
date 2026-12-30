"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SupabaseAuthIdentityProvider = void 0;
class SupabaseAuthIdentityProvider {
    supabase;
    constructor(supabase) {
        this.supabase = supabase;
    }
    async createPendingUser(input) {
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
                    ok: false,
                    code: 'EMAIL_EXISTS',
                    message: 'An account already exists for this email address.',
                };
            }
            return {
                ok: false,
                code: 'AUTH_ERROR',
                message: 'Unable to create applicant authentication account.',
                details: result.error,
            };
        }
        return { ok: true, authUserId: result.data.user.id };
    }
    async confirmUserEmail(authUserId) {
        const result = await this.supabase.auth.admin.updateUserById(authUserId, {
            email_confirm: true,
        });
        return { ok: !result.error, error: result.error };
    }
    async deleteUser(authUserId) {
        const result = await this.supabase.auth.admin.deleteUser(authUserId);
        return { ok: !result.error, error: result.error };
    }
}
exports.SupabaseAuthIdentityProvider = SupabaseAuthIdentityProvider;
