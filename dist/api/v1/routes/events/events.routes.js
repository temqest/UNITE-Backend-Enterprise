"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.eventsRouter = void 0;
const express_1 = require("express");
const multer_1 = __importDefault(require("multer"));
const approval_controller_1 = require("../../controllers/events/approval.controller");
const event_media_controller_1 = require("../../controllers/events/event-media.controller");
const event_controller_1 = require("../../controllers/events/event.controller");
const operations_controller_1 = require("../../controllers/events/operations.controller");
const participant_controller_1 = require("../../controllers/events/participant.controller");
const events_validator_1 = require("../../validators/events/events.validator");
const auth_middleware_1 = require("../../../../middelware/auth.middleware");
const authorization_middleware_1 = require("../../../../middelware/authorization.middleware");
const validate_middleware_1 = require("../../../../middelware/validate.middleware");
const async_handler_1 = require("../../../../lib/async-handler");
const eventsRouter = (0, express_1.Router)();
exports.eventsRouter = eventsRouter;
const uploadBanner = (0, multer_1.default)({
    storage: multer_1.default.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024 },
});
const uploadAttachment = (0, multer_1.default)({
    storage: multer_1.default.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
});
const paramsValidator = (0, events_validator_1.toValidator)(events_validator_1.uuidParamSchema);
const participantStatusParamsValidator = (0, events_validator_1.toValidator)(events_validator_1.participantParamSchema);
const listQueryValidator = (0, events_validator_1.toValidator)(events_validator_1.eventsListQuerySchema);
const forbidRoles = (roles) => {
    return (req, res, next) => {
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
eventsRouter.post('/quick-create', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.create'), (0, async_handler_1.asyncHandler)(event_controller_1.quickCreateEventController));
eventsRouter.post('/manual', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.create'), (0, async_handler_1.asyncHandler)(event_controller_1.createManualEventController));
eventsRouter.post('/', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.create'), (0, async_handler_1.asyncHandler)(event_controller_1.createEventController));
eventsRouter.get('/public', (0, validate_middleware_1.validateMiddleware)(listQueryValidator, 'query'), (0, async_handler_1.asyncHandler)(event_controller_1.getPublicEventsController));
eventsRouter.get('/', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.read'), (0, validate_middleware_1.validateMiddleware)(listQueryValidator, 'query'), (0, async_handler_1.asyncHandler)(event_controller_1.getEventsController));
eventsRouter.get('/my-events', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.read'), (0, validate_middleware_1.validateMiddleware)(listQueryValidator, 'query'), (0, async_handler_1.asyncHandler)(operations_controller_1.listMyEventsController));
eventsRouter.get('/:id', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.read'), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(event_controller_1.getEventByIdController));
eventsRouter.get('/:id/stats', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.read'), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(operations_controller_1.getEventStatsController));
eventsRouter.patch('/:id/results', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.update'), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(operations_controller_1.patchEventResultsController));
eventsRouter.patch('/:id/complete-details', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.update'), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(event_controller_1.completeEventDetailsController));
eventsRouter.patch('/:id/status', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.update'), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(event_controller_1.patchEventStatusController));
eventsRouter.patch('/:id/publish', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.update'), forbidRoles(['stakeholder', 'volunteer']), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(event_controller_1.publishEventController));
eventsRouter.patch('/:id/cancel', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.update'), forbidRoles(['stakeholder', 'volunteer']), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(approval_controller_1.cancelEventController));
eventsRouter.patch('/:id', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.update'), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(event_controller_1.updateEventController));
eventsRouter.post('/:id/image', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.update'), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), uploadBanner.single('image'), (0, async_handler_1.asyncHandler)(event_media_controller_1.uploadEventImageController));
eventsRouter.delete('/:id/image', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.update'), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(event_media_controller_1.deleteEventImageController));
eventsRouter.post('/:id/attachments', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.update'), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), uploadAttachment.single('file'), (0, async_handler_1.asyncHandler)(event_media_controller_1.uploadEventAttachmentController));
eventsRouter.delete('/:id/attachments', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.update'), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(event_media_controller_1.deleteEventAttachmentController));
eventsRouter.delete('/:id', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.update'), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(event_controller_1.deleteEventController));
eventsRouter.post('/:id/approve', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.approve'), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(event_controller_1.deprecatedEventWorkflowController));
eventsRouter.post('/:id/reject', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.approve'), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(event_controller_1.deprecatedEventWorkflowController));
eventsRouter.post('/:id/reschedule', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.update'), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(event_controller_1.deprecatedEventWorkflowController));
eventsRouter.post('/:id/cancel', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.update'), forbidRoles(['stakeholder', 'volunteer']), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(approval_controller_1.cancelEventController));
eventsRouter.post('/:id/staff', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.update'), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(participant_controller_1.assignStaffController));
eventsRouter.post('/:id/apply', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(participant_controller_1.applyAsParticipantController));
eventsRouter.patch('/:id/participants/status', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.update'), (0, validate_middleware_1.validateMiddleware)(paramsValidator, 'params'), (0, async_handler_1.asyncHandler)(participant_controller_1.bulkUpdateParticipantStatusController));
eventsRouter.patch('/:id/participants/:participantId/status', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('events.update'), (0, validate_middleware_1.validateMiddleware)(participantStatusParamsValidator, 'params'), (0, async_handler_1.asyncHandler)(participant_controller_1.updateParticipantStatusController));
exports.default = eventsRouter;
