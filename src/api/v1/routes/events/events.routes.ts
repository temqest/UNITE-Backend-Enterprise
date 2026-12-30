import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { cancelEventController } from '../../controllers/events/approval.controller';
import {
  deleteEventAttachmentController,
  deleteEventImageController,
  uploadEventAttachmentController,
  uploadEventImageController,
} from '../../controllers/events/event-media.controller';
import {
  completeEventDetailsController,
  createEventController,
  createManualEventController,
  deleteEventController,
  deprecatedEventWorkflowController,
  getEventByIdController,
  getEventsController,
  getPublicEventsController,
  patchEventStatusController,
  publishEventController,
  quickCreateEventController,
  updateEventController,
} from '../../controllers/events/event.controller';
import {
  getEventStatsController,
  listMyEventsController,
  patchEventResultsController,
} from '../../controllers/events/operations.controller';
import {
  applyAsParticipantController,
  assignStaffController,
  bulkUpdateParticipantStatusController,
  updateParticipantStatusController,
} from '../../controllers/events/participant.controller';
import {
  eventsListQuerySchema,
  participantParamSchema,
  toValidator,
  uuidParamSchema,
} from '../../validators/events/events.validator';
import { authMiddleware } from '../../../../middelware/auth.middleware';
import { authorize, requireActiveUser, requireOrgScope } from '../../../../middelware/authorization.middleware';
import { validateMiddleware } from '../../../../middelware/validate.middleware';
import { asyncHandler } from '../../../../lib/async-handler';

interface UserRole {
  type?: string;
  permissions?: string[];
}

interface AuthenticatedUser {
  id: string;
  org_id?: string;
  role?: UserRole;
  geographic_area?: Record<string, unknown> | null;
  is_active?: boolean;
}

type AuthenticatedRequest = Request & {
  user?: AuthenticatedUser;
};

const eventsRouter = Router();
const uploadBanner = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});
const uploadAttachment = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});
const paramsValidator = toValidator(uuidParamSchema);
const participantStatusParamsValidator = toValidator(participantParamSchema);
const listQueryValidator = toValidator(eventsListQuerySchema);

const forbidRoles = (roles: string[]) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (req.user?.role?.type && roles.includes(req.user.role.type)) {
      res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Access denied for your role.',
        },
      });
      return;
    }
    next();
  };
};

eventsRouter.post('/quick-create', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.create'), asyncHandler(quickCreateEventController as any));
eventsRouter.post('/manual', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.create'), asyncHandler(createManualEventController as any));
eventsRouter.post('/', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.create'), asyncHandler(createEventController as any));
eventsRouter.get('/public', validateMiddleware(listQueryValidator, 'query'), asyncHandler(getPublicEventsController as any));
eventsRouter.get('/', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.read'), validateMiddleware(listQueryValidator, 'query'), asyncHandler(getEventsController as any));
eventsRouter.get('/my-events', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.read'), validateMiddleware(listQueryValidator, 'query'), asyncHandler(listMyEventsController as any));
eventsRouter.get('/:id', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.read'), validateMiddleware(paramsValidator, 'params'), asyncHandler(getEventByIdController as any));
eventsRouter.get('/:id/stats', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.read'), validateMiddleware(paramsValidator, 'params'), asyncHandler(getEventStatsController as any));
eventsRouter.patch('/:id/results', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.update'), validateMiddleware(paramsValidator, 'params'), asyncHandler(patchEventResultsController as any));
eventsRouter.patch('/:id/complete-details', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.update'), validateMiddleware(paramsValidator, 'params'), asyncHandler(completeEventDetailsController as any));
eventsRouter.patch('/:id/status', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.update'), validateMiddleware(paramsValidator, 'params'), asyncHandler(patchEventStatusController as any));
eventsRouter.patch('/:id/publish', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.update'), forbidRoles(['stakeholder', 'volunteer']), validateMiddleware(paramsValidator, 'params'), asyncHandler(publishEventController as any));
eventsRouter.patch('/:id/cancel', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.update'), forbidRoles(['stakeholder', 'volunteer']), validateMiddleware(paramsValidator, 'params'), asyncHandler(cancelEventController as any));
eventsRouter.patch('/:id', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.update'), validateMiddleware(paramsValidator, 'params'), asyncHandler(updateEventController as any));
eventsRouter.post('/:id/image', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.update'), validateMiddleware(paramsValidator, 'params'), uploadBanner.single('image'), asyncHandler(uploadEventImageController as any));
eventsRouter.delete('/:id/image', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.update'), validateMiddleware(paramsValidator, 'params'), asyncHandler(deleteEventImageController as any));
eventsRouter.post('/:id/attachments', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.update'), validateMiddleware(paramsValidator, 'params'), uploadAttachment.single('file'), asyncHandler(uploadEventAttachmentController as any));
eventsRouter.delete('/:id/attachments', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.update'), validateMiddleware(paramsValidator, 'params'), asyncHandler(deleteEventAttachmentController as any));
eventsRouter.delete('/:id', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.update'), validateMiddleware(paramsValidator, 'params'), asyncHandler(deleteEventController as any));

eventsRouter.post('/:id/approve', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.approve'), validateMiddleware(paramsValidator, 'params'), asyncHandler(deprecatedEventWorkflowController as any));
eventsRouter.post('/:id/reject', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.approve'), validateMiddleware(paramsValidator, 'params'), asyncHandler(deprecatedEventWorkflowController as any));
eventsRouter.post('/:id/reschedule', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.update'), validateMiddleware(paramsValidator, 'params'), asyncHandler(deprecatedEventWorkflowController as any));
eventsRouter.post('/:id/cancel', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.update'), forbidRoles(['stakeholder', 'volunteer']), validateMiddleware(paramsValidator, 'params'), asyncHandler(cancelEventController as any));
eventsRouter.post('/:id/staff', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.update'), validateMiddleware(paramsValidator, 'params'), asyncHandler(assignStaffController as any));
eventsRouter.post('/:id/apply', authMiddleware, requireActiveUser, validateMiddleware(paramsValidator, 'params'), asyncHandler(applyAsParticipantController as any));
eventsRouter.patch('/:id/participants/status', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.update'), validateMiddleware(paramsValidator, 'params'), asyncHandler(bulkUpdateParticipantStatusController as any));
eventsRouter.patch('/:id/participants/:participantId/status', authMiddleware, requireActiveUser, requireOrgScope, authorize('events.update'), validateMiddleware(participantStatusParamsValidator, 'params'), asyncHandler(updateParticipantStatusController as any));

export { eventsRouter };
export default eventsRouter;
