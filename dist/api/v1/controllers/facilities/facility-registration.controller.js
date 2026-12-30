"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerFacilityController = registerFacilityController;
exports.listFacilityRegistrationsController = listFacilityRegistrationsController;
exports.reviewFacilityRegistrationController = reviewFacilityRegistrationController;
const factory_1 = require("../../../../repositories/factory");
const facility_registration_service_1 = require("../../../../services/facilities/facility-registration.service");
let facilityServiceInstance = null;
function getFacilityService() {
    if (!facilityServiceInstance) {
        facilityServiceInstance = new facility_registration_service_1.FacilityRegistrationService({
            repository: (0, factory_1.createFacilityRegistrationRepository)(),
            authProvider: (0, factory_1.createAuthIdentityProvider)(),
        });
    }
    return facilityServiceInstance;
}
async function registerFacilityController(req, res) {
    const body = (req.body ?? {});
    const result = await getFacilityService().registerFacility({
        facilityName: body.facilityName,
        facilityType: body.facilityType,
        representativeName: body.representativeName,
        email: body.email,
        password: body.password,
        licenseId: body.licenseId,
    });
    if (result.error || !result.data) {
        res.status(result.error?.statusCode ?? 400).json({
            success: false,
            error: {
                code: result.error?.code ?? 'FACILITY_REGISTRATION_FAILED',
                message: result.error?.message ?? 'Unable to register facility.',
            },
        });
        return;
    }
    res.status(201).json({
        success: true,
        data: result.data,
        message: 'Facility registration received and queued for verification.',
    });
}
async function listFacilityRegistrationsController(req, res) {
    const query = (req.query ?? {});
    const result = await getFacilityService().listRegistrations({
        status: query.status,
        limit: query.limit !== undefined ? Number(query.limit) : undefined,
        offset: query.offset !== undefined ? Number(query.offset) : undefined,
    });
    if (result.error || !result.data) {
        res.status(result.error?.statusCode ?? 500).json({
            success: false,
            error: {
                code: result.error?.code ?? 'FACILITY_REGISTRATIONS_FETCH_FAILED',
                message: result.error?.message ?? 'Unable to load facility registrations.',
            },
        });
        return;
    }
    res.status(200).json({
        success: true,
        data: result.data,
    });
}
async function reviewFacilityRegistrationController(req, res) {
    if (!req.user?.id) {
        res.status(401).json({
            success: false,
            error: { code: 'UNAUTHORIZED', message: 'Authentication is required.' },
        });
        return;
    }
    const registrationId = String(req.params?.id ?? '');
    const body = (req.body ?? {});
    const result = await getFacilityService().reviewRegistration(registrationId, req.user.id, {
        decision: body.decision,
        rejectionReason: body.rejectionReason,
        organizationCode: body.organizationCode,
    });
    if (result.error || !result.data) {
        res.status(result.error?.statusCode ?? 400).json({
            success: false,
            error: {
                code: result.error?.code ?? 'FACILITY_REVIEW_FAILED',
                message: result.error?.message ?? 'Unable to review facility registration.',
            },
        });
        return;
    }
    res.status(200).json({
        success: true,
        data: result.data,
    });
}
