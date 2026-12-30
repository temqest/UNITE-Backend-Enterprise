import { Router } from 'express';
import { joinWaitlistController } from '../../controllers/waitlist/waitlist.controller';
import { validateJoinWaitlist } from '../../validators/waitlist/waitlist.validator';
import { publicFormRateLimiter } from '../../../../middelware/rate-limit.middleware';
import { validateMiddleware } from '../../../../middelware/validate.middleware';
import { asyncHandler } from '../../../../lib/async-handler';

const router = Router();

router.post(
  '/',
  publicFormRateLimiter,
  validateMiddleware({ validate: validateJoinWaitlist }),
  asyncHandler(joinWaitlistController as any)
);

export { router as waitlistRouter };
export default router;
