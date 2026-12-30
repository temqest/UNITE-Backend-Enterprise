"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SupabaseWaitlistRepository = void 0;
class SupabaseWaitlistRepository {
    supabase;
    constructor(supabase) {
        this.supabase = supabase;
    }
    async insert(input) {
        const { data, error } = await this.supabase
            .from('waitlist')
            .insert([{ email: input.email, source: input.source }])
            .select('id, created_at')
            .single();
        if (error) {
            if (error.code === '23505') {
                return { status: 'duplicate' };
            }
            return {
                status: 'error',
                message: 'Failed to insert waitlist record',
                details: error,
            };
        }
        return {
            status: 'created',
            record: {
                id: String(data.id),
                created_at: data.created_at,
            },
        };
    }
}
exports.SupabaseWaitlistRepository = SupabaseWaitlistRepository;
