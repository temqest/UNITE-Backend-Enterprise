"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RequisitionsController = void 0;
const requisitions_service_1 = require("../../../../services/requisitions/requisitions.service");
const requisitions_validator_1 = require("../../validators/requisitions/requisitions.validator");
const requisitionsService = new requisitions_service_1.RequisitionsService();
function getActorName(user) {
    if (!user)
        return 'Blood Center Staff';
    const combined = `${user.first_name ?? ''} ${user.last_name ?? ''}`.trim();
    return user.full_name?.trim() || combined || user.email || 'Blood Center Staff';
}
class RequisitionsController {
    async listPublicFacilities(_req, res, next) {
        try {
            const facilities = await requisitionsService.listPublicFacilities();
            res.status(200).json({ success: true, data: facilities });
        }
        catch (error) {
            next(error);
        }
    }
    async createPublic(req, res, next) {
        try {
            if (typeof req.body?.website === 'string' && req.body.website.trim().length > 0) {
                res.status(400).json({
                    success: false,
                    error: { code: 'SPAM_DETECTED', message: 'Invalid submission.' },
                });
                return;
            }
            const input = requisitions_validator_1.CreatePublicRequisitionSchema.parse(req.body);
            const result = await requisitionsService.createPublicRequisition(input);
            if (!result.ok) {
                res.status(result.statusCode).json({
                    success: false,
                    error: { code: result.code, message: result.message },
                });
                return;
            }
            res.status(201).json({ success: true, data: result.data });
        }
        catch (error) {
            next(error);
        }
    }
    async trackPublic(req, res, next) {
        try {
            const { referenceCode } = requisitions_validator_1.ReferenceCodeParamSchema.parse(req.params);
            const record = await requisitionsService.trackByReferenceCode(referenceCode.toUpperCase());
            if (!record) {
                res.status(404).json({
                    success: false,
                    error: {
                        code: 'NOT_FOUND',
                        message: `Requisition ${referenceCode.toUpperCase()} was not found.`,
                    },
                });
                return;
            }
            res.status(200).json({ success: true, data: record });
        }
        catch (error) {
            next(error);
        }
    }
    async listStaff(req, res, next) {
        try {
            const orgId = req.user?.org_id;
            if (!orgId) {
                res.status(401).json({
                    success: false,
                    error: { code: 'UNAUTHORIZED', message: 'Missing organization context.' },
                });
                return;
            }
            const query = requisitions_validator_1.ListRequisitionsQuerySchema.parse(req.query);
            const result = await requisitionsService.listStaffRequisitions(orgId, query);
            res.status(200).json({ success: true, data: result });
        }
        catch (error) {
            next(error);
        }
    }
    async getSummary(req, res, next) {
        try {
            const orgId = req.user?.org_id;
            if (!orgId) {
                res.status(401).json({
                    success: false,
                    error: { code: 'UNAUTHORIZED', message: 'Missing organization context.' },
                });
                return;
            }
            const summary = await requisitionsService.getSummaryCounts(orgId);
            res.status(200).json({ success: true, data: summary });
        }
        catch (error) {
            next(error);
        }
    }
    async createStaff(req, res, next) {
        try {
            const orgId = req.user?.org_id;
            const actorId = req.user?.id;
            if (!orgId || !actorId) {
                res.status(401).json({
                    success: false,
                    error: { code: 'UNAUTHORIZED', message: 'Missing organization context.' },
                });
                return;
            }
            const input = requisitions_validator_1.CreateStaffRequisitionSchema.parse(req.body);
            const record = await requisitionsService.createStaffRequisition({
                orgId,
                actorId,
                actorName: getActorName(req.user),
                input,
            });
            res.status(201).json({ success: true, data: record });
        }
        catch (error) {
            next(error);
        }
    }
    async transition(req, res, next) {
        try {
            const orgId = req.user?.org_id;
            const actorId = req.user?.id;
            if (!orgId || !actorId) {
                res.status(401).json({
                    success: false,
                    error: { code: 'UNAUTHORIZED', message: 'Missing organization context.' },
                });
                return;
            }
            const { id } = requisitions_validator_1.RequisitionIdParamSchema.parse(req.params);
            const input = requisitions_validator_1.TransitionRequisitionSchema.parse(req.body);
            const result = await requisitionsService.transitionStatus({
                id,
                orgId,
                actorId,
                actorName: getActorName(req.user),
                input,
            });
            if (!result.ok) {
                const status = result.code === 'NOT_FOUND'
                    ? 404
                    : result.code === 'INSUFFICIENT_STOCK'
                        ? 409
                        : 400;
                res.status(status).json({
                    success: false,
                    error: { code: result.code, message: result.message },
                });
                return;
            }
            res.status(200).json({ success: true, data: result.record });
        }
        catch (error) {
            next(error);
        }
    }
}
exports.RequisitionsController = RequisitionsController;
