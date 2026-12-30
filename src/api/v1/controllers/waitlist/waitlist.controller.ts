import { Request, Response } from 'express';
import { createWaitlistRepository } from '../../../../repositories/factory';
import { WaitlistService } from '../../../../services/waitlist/waitlist.service';

let waitlistServiceInstance: WaitlistService | null = null;
function getWaitlistService(): WaitlistService {
  if (!waitlistServiceInstance) {
    waitlistServiceInstance = new WaitlistService(createWaitlistRepository());
  }
  return waitlistServiceInstance;
}

export async function joinWaitlistController(req: Request, res: Response): Promise<void> {
  try {
    const body = (req.body ?? {}) as { email?: string; source?: string };
    const email = typeof body.email === 'string' ? body.email : '';
    const source = typeof body.source === 'string' ? body.source : undefined;

    const result = await getWaitlistService().addToWaitlist({ email, source });

    if (result.error || !result.data) {
      res.status(500).json({
        success: false,
        error: {
          code: result.error?.code ?? 'INTERNAL_ERROR',
          message: result.error?.message ?? 'An unexpected error occurred.',
        },
      });
      return;
    }

    const statusCode = result.data.alreadyRegistered ? 200 : 201;
    res.status(statusCode).json({
      success: true,
      data: {
        status: result.data.status,
      },
      message: "You're on the list! We'll be in touch soon.",
    });
  } catch (error) {
    console.error('[waitlist] Controller error:', error);
    res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred.',
      },
    });
  }
}
