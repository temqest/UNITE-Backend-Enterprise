"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.plottingCalendarsShareRouter = void 0;
const express_1 = require("express");
const plotting_calendar_share_controller_1 = require("../../controllers/events/plotting-calendar-share.controller");
const events_validator_1 = require("../../validators/events/events.validator");
const rate_limit_middleware_1 = require("../../../../middelware/rate-limit.middleware");
const validate_middleware_1 = require("../../../../middelware/validate.middleware");
const async_handler_1 = require("../../../../lib/async-handler");
const plottingCalendarsShareRouter = (0, express_1.Router)();
exports.plottingCalendarsShareRouter = plottingCalendarsShareRouter;
const shareTokenValidator = (0, events_validator_1.toValidator)(events_validator_1.shareTokenParamSchema);
// Public routes for share-link plotting calendars
plottingCalendarsShareRouter.get('/:shareToken', (0, validate_middleware_1.validateMiddleware)(shareTokenValidator, 'params'), (0, async_handler_1.asyncHandler)(plotting_calendar_share_controller_1.getSharedPlottingCalendarController));
plottingCalendarsShareRouter.post('/:shareToken/verify-access', rate_limit_middleware_1.calendarAccessRateLimiter, (0, validate_middleware_1.validateMiddleware)(shareTokenValidator, 'params'), (0, async_handler_1.asyncHandler)(plotting_calendar_share_controller_1.verifySharedPlottingCalendarAccessController));
plottingCalendarsShareRouter.get('/:shareToken/available-slots', (0, validate_middleware_1.validateMiddleware)(shareTokenValidator, 'params'), (0, async_handler_1.asyncHandler)(plotting_calendar_share_controller_1.getSharedPlottingCalendarAvailableSlotsController));
plottingCalendarsShareRouter.post('/:shareToken/plot-event', rate_limit_middleware_1.calendarAccessRateLimiter, (0, validate_middleware_1.validateMiddleware)(shareTokenValidator, 'params'), (0, async_handler_1.asyncHandler)(plotting_calendar_share_controller_1.plotEventFromSharedCalendarController));
exports.default = plottingCalendarsShareRouter;
