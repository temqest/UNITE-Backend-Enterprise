"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requisitionsRouter = void 0;
const express_1 = require("express");
const requisitions_controller_1 = require("../../controllers/requisitions/requisitions.controller");
const auth_middleware_1 = require("../../../../middelware/auth.middleware");
const authorization_middleware_1 = require("../../../../middelware/authorization.middleware");
const rate_limit_middleware_1 = require("../../../../middelware/rate-limit.middleware");
const async_handler_1 = require("../../../../lib/async-handler");
const requisitionsRouter = (0, express_1.Router)();
exports.requisitionsRouter = requisitionsRouter;
const controller = new requisitions_controller_1.RequisitionsController();
// Public Portal Endpoints (rate-limited, PII-safe)
requisitionsRouter.get('/public/facilities', rate_limit_middleware_1.publicFormRateLimiter, (0, async_handler_1.asyncHandler)(controller.listPublicFacilities.bind(controller)));
requisitionsRouter.post('/public', rate_limit_middleware_1.publicFormRateLimiter, (0, async_handler_1.asyncHandler)(controller.createPublic.bind(controller)));
requisitionsRouter.get('/public/track/:referenceCode', rate_limit_middleware_1.publicFormRateLimiter, (0, async_handler_1.asyncHandler)(controller.trackPublic.bind(controller)));
// Staff Operations Endpoints (authenticated + org-scoped + RBAC)
requisitionsRouter.get('/summary', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('inventory.read'), (0, async_handler_1.asyncHandler)(controller.getSummary.bind(controller)));
requisitionsRouter.get('/', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('inventory.read'), (0, async_handler_1.asyncHandler)(controller.listStaff.bind(controller)));
requisitionsRouter.post('/', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('inventory.update'), (0, async_handler_1.asyncHandler)(controller.createStaff.bind(controller)));
requisitionsRouter.patch('/:id/transition', auth_middleware_1.authMiddleware, authorization_middleware_1.requireActiveUser, authorization_middleware_1.requireOrgScope, (0, authorization_middleware_1.authorize)('inventory.update'), (0, async_handler_1.asyncHandler)(controller.transition.bind(controller)));
exports.default = requisitionsRouter;
