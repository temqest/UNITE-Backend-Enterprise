import { Router } from 'express';
import { RequisitionsController } from '../../controllers/requisitions/requisitions.controller';
import { authMiddleware } from '../../../../middelware/auth.middleware';
import {
  authorize,
  requireActiveUser,
  requireOrgScope,
} from '../../../../middelware/authorization.middleware';
import { optionalAuthMiddleware } from '../../../../middleware/optional-auth.middleware';
import {
  publicFormRateLimiter,
  publicRequisitionCreateRateLimiter,
  publicRequisitionOtpRateLimiter,
  publicRequisitionUploadRateLimiter,
} from '../../../../middleware/rate-limit.middleware';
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
  '/public/proof-upload-url',
  publicRequisitionUploadRateLimiter,
  asyncHandler(controller.requestProofUploadUrl.bind(controller))
);

requisitionsRouter.post(
  '/public',
  publicRequisitionCreateRateLimiter,
  optionalAuthMiddleware,
  asyncHandler(controller.createPublic.bind(controller))
);

requisitionsRouter.post(
  '/public/verify-otp',
  publicRequisitionOtpRateLimiter,
  asyncHandler(controller.verifyPublicOtp.bind(controller))
);

requisitionsRouter.post(
  '/public/resend-otp',
  publicRequisitionOtpRateLimiter,
  asyncHandler(controller.resendPublicOtp.bind(controller))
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

// Staff Blocklist Management Endpoints
requisitionsRouter.get(
  '/blocklist',
  authMiddleware,
  requireActiveUser,
  requireOrgScope,
  authorize('inventory.update'),
  asyncHandler(controller.listBlocklist.bind(controller))
);

requisitionsRouter.post(
  '/blocklist',
  authMiddleware,
  requireActiveUser,
  requireOrgScope,
  authorize('inventory.update'),
  asyncHandler(controller.addBlocklistEntry.bind(controller))
);

requisitionsRouter.delete(
  '/blocklist/:id',
  authMiddleware,
  requireActiveUser,
  requireOrgScope,
  authorize('inventory.update'),
  asyncHandler(controller.deleteBlocklistEntry.bind(controller))
);

export { requisitionsRouter };
export default requisitionsRouter;
