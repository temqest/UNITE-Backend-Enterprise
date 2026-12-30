"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WaitlistService = void 0;
async function sendWaitlistConfirmationEmailBestEffort(email) {
    if (process.env.NODE_ENV === 'test') {
        return;
    }
    const hasSmtp = Boolean(process.env.BREVO_SMPT_Login?.trim()) &&
        Boolean(process.env.BREVO_SMPT_Password?.trim() || process.env.BREVO_SMPT_KEY?.trim());
    if (!hasSmtp) {
        return;
    }
    try {
        // Lazy-load brevo service so missing SMTP env vars do not crash startup/tests
        const brevo = require('../email/brevo.service');
        await brevo.sendEmail({
            to: email,
            subject: "You're on the UNITE Early Access Waitlist",
            text: "Thank you for joining the UNITE Early Access Waitlist. We'll notify you as soon as early access opens in your area.",
            html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #0f172a; max-width: 560px; margin: 0 auto;">
          <h2 style="color: #ed1010; margin-bottom: 12px;">You're on the list!</h2>
          <p>Thank you for joining the <strong>UNITE</strong> Early Access Waitlist.</p>
          <p>One donation, infinite possibilities. We'll reach out as soon as early access opens for your community.</p>
          <p style="font-size: 12px; color: #64748b; margin-top: 24px;">UNITE Health Technologies</p>
        </div>
      `,
        });
    }
    catch (err) {
        console.warn('[waitlist] Confirmation email skipped/failed:', err instanceof Error ? err.message : String(err));
    }
}
class WaitlistService {
    supabase;
    constructor(supabase) {
        this.supabase = supabase;
    }
    async addToWaitlist(input) {
        try {
            const normalizedEmail = input.email.toLowerCase().trim();
            const source = (input.source ?? 'web_waitlist').trim().slice(0, 64) || 'web_waitlist';
            const { data, error } = await this.supabase
                .from('waitlist')
                .insert([{ email: normalizedEmail, source }])
                .select('id, created_at')
                .single();
            if (error) {
                if (error.code === '23505') {
                    // Idempotent success prevents email enumeration on public waitlist forms.
                    return {
                        data: {
                            status: 'registered',
                            alreadyRegistered: true,
                        },
                    };
                }
                console.error('[waitlist] Database error inserting waitlist record:', error);
                return {
                    error: {
                        code: 'DATABASE_ERROR',
                        message: 'Unable to join the waitlist right now. Please try again later.',
                    },
                };
            }
            // Best-effort confirmation email (non-blocking)
            void sendWaitlistConfirmationEmailBestEffort(normalizedEmail);
            return {
                data: {
                    status: 'registered',
                    alreadyRegistered: false,
                    record: data ? { id: String(data.id), created_at: data.created_at } : undefined,
                },
            };
        }
        catch (err) {
            console.error('[waitlist] Unexpected error:', err);
            return {
                error: {
                    code: 'INTERNAL_ERROR',
                    message: 'An unexpected error occurred.',
                },
            };
        }
    }
}
exports.WaitlistService = WaitlistService;
