import type { SupabaseClient } from '@supabase/supabase-js';
import { CreateWaitlistRecordInput, WaitlistRecord } from '../../models/waitlist/types';
import { SupabaseWaitlistRepository } from '../../repositories/supabase/waitlist.supabase.repository';
import type { WaitlistRepository } from '../../repositories/types';

export interface WaitlistAddResult {
  data?: {
    status: 'registered';
    alreadyRegistered?: boolean;
    record?: Pick<WaitlistRecord, 'id' | 'created_at'>;
  };
  error?: {
    code: string;
    message: string;
  };
}

function isWaitlistRepository(candidate: unknown): candidate is WaitlistRepository {
  return Boolean(candidate && typeof (candidate as WaitlistRepository).insert === 'function');
}

async function sendWaitlistConfirmationEmailBestEffort(email: string): Promise<void> {
  if (process.env.NODE_ENV === 'test') {
    return;
  }
  const hasSmtp =
    Boolean(process.env.BREVO_SMPT_Login?.trim()) &&
    Boolean(process.env.BREVO_SMPT_Password?.trim() || process.env.BREVO_SMPT_KEY?.trim());

  if (!hasSmtp) {
    return;
  }

  try {
    // Lazy-load brevo service so missing SMTP env vars do not crash startup/tests
    const brevo = require('../email/brevo.service') as {
      sendEmail: (opts: { to: string; subject: string; text?: string; html?: string }) => Promise<unknown>;
    };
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
  } catch (err) {
    console.warn('[waitlist] Confirmation email skipped/failed:', err instanceof Error ? err.message : String(err));
  }
}

export class WaitlistService {
  private readonly repository: WaitlistRepository;

  constructor(repositoryOrSupabase: WaitlistRepository | SupabaseClient) {
    this.repository = isWaitlistRepository(repositoryOrSupabase)
      ? repositoryOrSupabase
      : new SupabaseWaitlistRepository(repositoryOrSupabase);
  }

  async addToWaitlist(input: CreateWaitlistRecordInput): Promise<WaitlistAddResult> {
    try {
      const normalizedEmail = input.email.toLowerCase().trim();
      const source = (input.source ?? 'web_waitlist').trim().slice(0, 64) || 'web_waitlist';

      const result = await this.repository.insert({ email: normalizedEmail, source });

      if (result.status === 'duplicate') {
        // Idempotent success prevents email enumeration on public waitlist forms.
        return {
          data: {
            status: 'registered',
            alreadyRegistered: true,
          },
        };
      }

      if (result.status === 'error') {
        console.error('[waitlist] Database error inserting waitlist record:', result.details);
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
          record: result.record,
        },
      };
    } catch (err) {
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
