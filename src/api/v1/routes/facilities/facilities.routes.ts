import { Router } from 'express';
import {
  listFacilityRegistrationsController,
  registerFacilityController,
  reviewFacilityRegistrationController,
} from '../../controllers/facilities/facility-registration.controller';
import {
  validateFacilityRegistrationIdParam,
  validateListFacilityRegistrationsQuery,
  validateRegisterFacility,
  validateReviewFacilityRegistration,
} from '../../validators/facilities/facility-registration.validator';
import { authMiddleware } from '../../../../middelware/auth.middleware';
import { authorize, requireActiveUser } from '../../../../middelware/authorization.middleware';
import { authSignupRateLimiter } from '../../../../middelware/rate-limit.middleware';
import { validateMiddleware } from '../../../../middelware/validate.middleware';
import { asyncHandler } from '../../../../lib/async-handler';

const facilitiesRouter = Router();

// Public facility onboarding submission (/facility/register)
facilitiesRouter.post(
  '/register',
  authSignupRateLimiter,
  validateMiddleware({ validate: validateRegisterFacility }),
  asyncHandler(registerFacilityController as any)
);

// Admin verification review queue
facilitiesRouter.get(
  '/registrations',
  authMiddleware,
  requireActiveUser,
  authorize('users.approve'),
  validateMiddleware({ validate: validateListFacilityRegistrationsQuery }, 'query'),
  asyncHandler(listFacilityRegistrationsController as any)
);

facilitiesRouter.post(
  '/registrations/:id/review',
  authMiddleware,
  requireActiveUser,
  authorize('users.approve'),
  validateMiddleware({ validate: validateFacilityRegistrationIdParam }, 'params'),
  validateMiddleware({ validate: validateReviewFacilityRegistration }),
  asyncHandler(reviewFacilityRegistrationController as any)
);

export { facilitiesRouter };
export default facilitiesRouter;
