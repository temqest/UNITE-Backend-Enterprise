import { Router } from 'express';
import {
  activateDonorAccountController,
  applyDonorToEventController,
  cancelDonorEventRegistrationController,
  donorSignupController,
  getDonorCertificateController,
  getDonorDashboardController,
  getDonorProfileController,
  listDonorDonationsController,
  listDonorRegistrationsController,
  listPublicDonorEventsController,
  updateDonorProfileController,
} from '../../controllers/donor/donor.controller';
import {
  validateActivateDonorAccountBody,
  validateApplyDonorEventBody,
  validateDonorDonationIdParam,
  validateDonorEventIdParam,
  validateDonorSignupBody,
  validateListDonorDonationsQuery,
  validateListPublicDonorEventsQuery,
  validateUpdateDonorProfileBody,
} from '../../validators/donor/donor.validator';
import { authMiddleware } from '../../../../middelware/auth.middleware';
import { requireActiveUser } from '../../../../middelware/authorization.middleware';
import {
  authSignupRateLimiter,
  publicReadRateLimiter,
} from '../../../../middelware/rate-limit.middleware';
import { validateMiddleware } from '../../../../middelware/validate.middleware';
import { asyncHandler } from '../../../../lib/async-handler';

const donorRouter = Router();

donorRouter.post(
  '/signup',
  authSignupRateLimiter,
  validateMiddleware({ validate: validateDonorSignupBody }),
  asyncHandler(donorSignupController as any)
);
donorRouter.get(
  '/events',
  publicReadRateLimiter,
  validateMiddleware({ validate: validateListPublicDonorEventsQuery }, 'query'),
  asyncHandler(listPublicDonorEventsController as any)
);
donorRouter.post(
  '/activate',
  authMiddleware,
  requireActiveUser,
  validateMiddleware({ validate: validateActivateDonorAccountBody }),
  asyncHandler(activateDonorAccountController as any)
);
donorRouter.get('/dashboard', authMiddleware, requireActiveUser, asyncHandler(getDonorDashboardController as any));
donorRouter.get('/profile', authMiddleware, requireActiveUser, asyncHandler(getDonorProfileController as any));
donorRouter.patch(
  '/profile',
  authMiddleware,
  requireActiveUser,
  validateMiddleware({ validate: validateUpdateDonorProfileBody }),
  asyncHandler(updateDonorProfileController as any)
);
donorRouter.get('/registrations', authMiddleware, requireActiveUser, asyncHandler(listDonorRegistrationsController as any));
donorRouter.get(
  '/donations',
  authMiddleware,
  requireActiveUser,
  validateMiddleware({ validate: validateListDonorDonationsQuery }, 'query'),
  asyncHandler(listDonorDonationsController as any)
);
donorRouter.get(
  '/donations/:id/certificate',
  authMiddleware,
  requireActiveUser,
  validateMiddleware({ validate: validateDonorDonationIdParam }, 'params'),
  asyncHandler(getDonorCertificateController as any)
);
donorRouter.post(
  '/events/:id/apply',
  authMiddleware,
  requireActiveUser,
  validateMiddleware({ validate: validateDonorEventIdParam }, 'params'),
  validateMiddleware({ validate: validateApplyDonorEventBody }),
  asyncHandler(applyDonorToEventController as any)
);
donorRouter.delete(
  '/events/:id/apply',
  authMiddleware,
  requireActiveUser,
  validateMiddleware({ validate: validateDonorEventIdParam }, 'params'),
  asyncHandler(cancelDonorEventRegistrationController as any)
);

export { donorRouter };
export default donorRouter;
