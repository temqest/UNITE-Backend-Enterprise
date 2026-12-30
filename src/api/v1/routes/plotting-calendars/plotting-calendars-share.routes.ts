import { Router } from 'express';
import {
  getSharedPlottingCalendarAvailableSlotsController,
  getSharedPlottingCalendarController,
  plotEventFromSharedCalendarController,
  verifySharedPlottingCalendarAccessController,
} from '../../controllers/events/plotting-calendar-share.controller';
import { shareTokenParamSchema, toValidator } from '../../validators/events/events.validator';
import { calendarAccessRateLimiter } from '../../../../middelware/rate-limit.middleware';
import { validateMiddleware } from '../../../../middelware/validate.middleware';
import { asyncHandler } from '../../../../lib/async-handler';

const plottingCalendarsShareRouter = Router();
const shareTokenValidator = toValidator(shareTokenParamSchema);

// Public routes for share-link plotting calendars
plottingCalendarsShareRouter.get('/:shareToken', validateMiddleware(shareTokenValidator, 'params'), asyncHandler(getSharedPlottingCalendarController as any));
plottingCalendarsShareRouter.post('/:shareToken/verify-access', calendarAccessRateLimiter, validateMiddleware(shareTokenValidator, 'params'), asyncHandler(verifySharedPlottingCalendarAccessController as any));
plottingCalendarsShareRouter.get('/:shareToken/available-slots', validateMiddleware(shareTokenValidator, 'params'), asyncHandler(getSharedPlottingCalendarAvailableSlotsController as any));
plottingCalendarsShareRouter.post('/:shareToken/plot-event', calendarAccessRateLimiter, validateMiddleware(shareTokenValidator, 'params'), asyncHandler(plotEventFromSharedCalendarController as any));

export { plottingCalendarsShareRouter };
export default plottingCalendarsShareRouter;
