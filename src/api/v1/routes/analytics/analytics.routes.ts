import { Router } from 'express';
import { AnalyticsController } from '../../controllers/analytics/analytics.controller';
import { authMiddleware } from '../../../../middelware/auth.middleware';
import { authorize, requireActiveUser, requireOrgScope } from '../../../../middelware/authorization.middleware';
import { asyncHandler } from '../../../../lib/async-handler';

const router = Router();
const analyticsController = new AnalyticsController();

// Enforce granular RBAC permission for analytics/reports
router.get(
  '/dashboard',
  authMiddleware,
  requireActiveUser,
  requireOrgScope,
  authorize('reports.read'),
  asyncHandler(analyticsController.getDashboard.bind(analyticsController))
);

export const analyticsRoutes = router;
