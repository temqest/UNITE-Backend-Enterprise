import { Router } from 'express';
import { RequisitionsController } from '../../controllers/requisitions/requisitions.controller';
import { authMiddleware } from '../../../../middelware/auth.middleware';
import {
  authorize,
  requireActiveUser,
  requireOrgScope,
} from '../../../../middelware/authorization.middleware';
import { publicFormRateLimiter } from '../../../../middelware/rate-limit.middleware';
import { asyncHandler } from '../../../../lib/async-handler';

const requisitionsRouter = Router();
const controller = new RequisitionsController();

// Public Portal Endpoints (rate-limited, PII-safe)
requisitionsRouter.get(
  '/public/facilities',
  publicFormRateLimiter,
  asyncHandler(controller.listPublicFacilities.bind(controller))
);

requisitionsRouter.post(
  '/public',
  publicFormRateLimiter,
  asyncHandler(controller.createPublic.bind(controller))
);

requisitionsRouter.get(
  '/public/track/:referenceCode',
  publicFormRateLimiter,
  asyncHandler(controller.trackPublic.bind(controller))
);

// Staff Operations Endpoints (authenticated + org-scoped + RBAC)
requisitionsRouter.get(
  '/summary',
  authMiddleware,
  requireActiveUser,
  requireOrgScope,
  authorize('inventory.read'),
  asyncHandler(controller.getSummary.bind(controller))
);

requisitionsRouter.get(
  '/',
  authMiddleware,
  requireActiveUser,
  requireOrgScope,
  authorize('inventory.read'),
  asyncHandler(controller.listStaff.bind(controller))
);

requisitionsRouter.post(
  '/',
  authMiddleware,
  requireActiveUser,
  requireOrgScope,
  authorize('inventory.update'),
  asyncHandler(controller.createStaff.bind(controller))
);

requisitionsRouter.patch(
  '/:id/transition',
  authMiddleware,
  requireActiveUser,
  requireOrgScope,
  authorize('inventory.update'),
  asyncHandler(controller.transition.bind(controller))
);

export { requisitionsRouter };
export default requisitionsRouter;
