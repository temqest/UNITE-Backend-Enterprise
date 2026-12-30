"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.facilitiesRouter = void 0;
const express_1 = require("express");
const facility_registration_controller_1 = require("../../controllers/facilities/facility-registration.controller");
const facility_registration_validator_1 = require("../../validators/facilities/facility-registration.validator");
const auth_middleware_1 = require("../../../../middelware/auth.middleware");
const authorization_middleware_1 = require("../../../../middelware/authorization.middleware");
const rate_limit_middleware_1 = require("../../../../middelware/rate-limit.middleware");
const validate_middleware_1 = require("../../../../middelware/validate.middleware");
const async_handler_1 = require("../../../../lib/async-handler");
const facilitiesRouter = (0, express_1.Router)();
exports.facilitiesRouter = facilitiesRouter;
// Public facility onboarding submission (/facility/register)
facilitiesRouter.post('/register', rate_limit_middleware_1.authSignupRateLimiter, (0, validate_middleware_1.validateMiddleware)({ validate: facility_registration_validator_1.validateRegisterFacility }), (0, async_handler_1.asyncHandler)(facility_registration_controller_1.registerFacilityController));
// Admin verification review queue
facilitiesRouter.get('/registrations', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, (0, authorization_middleware_1.authorize)('users.approve'), (0, validate_middleware_1.validateMiddleware)({ validate: facility_registration_validator_1.validateListFacilityRegistrationsQuery }, 'query'), (0, async_handler_1.asyncHandler)(facility_registration_controller_1.listFacilityRegistrationsController));
facilitiesRouter.post('/registrations/:id/review', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, (0, authorization_middleware_1.authorize)('users.approve'), (0, validate_middleware_1.validateMiddleware)({ validate: facility_registration_validator_1.validateFacilityRegistrationIdParam }, 'params'), (0, validate_middleware_1.validateMiddleware)({ validate: facility_registration_validator_1.validateReviewFacilityRegistration }), (0, async_handler_1.asyncHandler)(facility_registration_controller_1.reviewFacilityRegistrationController));
exports.default = facilitiesRouter;
