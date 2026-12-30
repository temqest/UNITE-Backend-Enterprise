"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RequisitionsService = void 0;
exports.toPublicRequisitionView = toPublicRequisitionView;
const crypto_1 = __importDefault(require("crypto"));
const types_1 = require("../../models/requisitions/types");
const factory_1 = require("../../repositories/factory");
function generateReferenceCode() {
    const year = new Date().getFullYear();
    const num = crypto_1.default.randomInt(1000, 10000);
    return `REQ-${year}-${num}`;
}
function generatePaymentRef() {
    const year = new Date().getFullYear();
    const num = crypto_1.default.randomInt(1000, 10000);
    return `PAY-${year}-${num}`;
}
function toPublicRequisitionView(record) {
    return {
        id: record.id,
        referenceCode: record.referenceCode,
        status: record.status,
        urgency: record.urgency,
        requesterCategory: record.requesterCategory,
        source: record.source,
        bloodType: record.bloodType,
        component: record.component,
        unitsRequested: record.unitsRequested,
        dispatchedBloodType: record.dispatchedBloodType ?? null,
        dispatchedUnits: record.dispatchedUnits ?? null,
        facilityId: record.facilityId,
        facilityName: record.facilityName,
        patientName: record.patientName,
        wardOrDepartment: record.wardOrDepartment,
        hospitalOrFacilityName: record.hospitalOrFacilityName,
        storageLocation: record.storageLocation,
        releaseInstructions: record.releaseInstructions,
        declineReason: record.declineReason,
        paymentMethod: record.paymentMethod,
        paymentStatus: record.paymentStatus,
        processingFeeTotal: record.processingFeeTotal,
        paymentRef: record.paymentRef,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        timeline: record.timeline,
    };
}
class RequisitionsService {
    repository;
    constructor(repository = (0, factory_1.createRequisitionRepository)()) {
        this.repository = repository;
    }
    async listPublicFacilities() {
        return this.repository.listPublicFacilities();
    }
    async createPublicRequisition(input) {
        const facility = await this.repository.resolveFacility(input.facilityId);
        if (!facility) {
            return {
                ok: false,
                statusCode: 400,
                code: 'INVALID_FACILITY',
                message: 'Selected blood center or facility was not found.',
            };
        }
        const paymentMethod = input.paymentMethod ?? 'onsite';
        const paymentStatus = paymentMethod === 'onsite' ? 'pay_onsite' : 'paid_online';
        const unitFee = types_1.PROCESSING_FEE_PER_UNIT_PHP[input.component] ?? 1800;
        const processingFeeTotal = unitFee * input.unitsRequested;
        const paymentRef = paymentStatus === 'paid_online' ? generatePaymentRef() : undefined;
        const requesterRole = input.requesterRoleOrRelation?.trim() ||
            (input.requesterCategory === 'hospital'
                ? 'Hospital Staff / Transfusion Desk'
                : 'Family / Representative');
        const actorLabel = input.requesterCategory === 'hospital' && input.hospitalOrFacilityName
            ? `${input.requesterName} (${input.hospitalOrFacilityName})`
            : `${input.requesterName} (${requesterRole})`;
        const paymentNote = paymentStatus === 'paid_online'
            ? ` Processing fee ₱${processingFeeTotal.toLocaleString()} settled via ${paymentMethod.toUpperCase()} (${paymentRef}).`
            : '';
        const record = await this.repository.createRequisition({
            orgId: facility.id,
            referenceCode: generateReferenceCode(),
            status: 'pending_review',
            urgency: input.urgency,
            requesterCategory: input.requesterCategory,
            source: 'public_portal',
            bloodType: input.bloodType,
            component: input.component,
            unitsRequested: input.unitsRequested,
            facilityId: facility.id,
            facilityName: facility.name,
            patientName: input.patientName,
            patientAgeSex: input.patientAgeSex || undefined,
            wardOrDepartment: input.wardOrDepartment,
            hospitalOrFacilityName: input.hospitalOrFacilityName || undefined,
            clinicalIndication: input.clinicalIndication,
            doctorOrderRef: input.doctorOrderRef || undefined,
            attendingPhysician: input.attendingPhysician || undefined,
            requesterName: input.requesterName,
            requesterRoleOrRelation: requesterRole,
            contactPhone: input.contactPhone,
            contactEmail: input.contactEmail || undefined,
            paymentMethod,
            paymentStatus,
            processingFeeTotal,
            paymentRef,
            initialTimeline: [
                {
                    status: 'pending_review',
                    label: input.urgency === 'stat'
                        ? 'STAT Requisition Submitted'
                        : 'Public Blood Request Submitted',
                    actor: actorLabel,
                    note: `Requested ${input.unitsRequested} unit(s) of ${input.bloodType} ${input.component}.${paymentNote}`,
                },
            ],
        });
        return { ok: true, data: toPublicRequisitionView(record) };
    }
    async trackByReferenceCode(referenceCode) {
        const record = await this.repository.findByReferenceCode(referenceCode);
        if (!record)
            return null;
        return toPublicRequisitionView(record);
    }
    async listStaffRequisitions(orgId, query) {
        const offset = (query.page - 1) * query.limit;
        const res = await this.repository.listByOrg({
            orgId,
            status: query.status,
            urgency: query.urgency,
            bloodType: query.blood_type,
            requesterCategory: query.requester_category,
            search: query.search,
            limit: query.limit,
            offset,
        });
        return {
            items: res.items,
            total: res.total,
            page: query.page,
            limit: query.limit,
            pending_count: res.pendingCount,
            active_stat_count: res.activeStatCount,
        };
    }
    async getSummaryCounts(orgId) {
        return this.repository.getSummaryCounts(orgId);
    }
    async createStaffRequisition(params) {
        const { orgId, actorId, actorName, input } = params;
        const facility = await this.repository.resolveFacility(orgId);
        const facilityName = input.facilityName?.trim() || facility?.name || 'Blood Center';
        const paymentMethod = input.paymentMethod ?? 'onsite';
        const paymentStatus = paymentMethod === 'onsite' ? 'pay_onsite' : 'paid_online';
        const unitFee = types_1.PROCESSING_FEE_PER_UNIT_PHP[input.component] ?? 1800;
        const processingFeeTotal = unitFee * input.unitsRequested;
        const initialStatus = input.initialStatus ?? 'pending_review';
        const initialTimeline = [
            {
                status: 'pending_review',
                label: 'Staff Requisition Created',
                actor: actorName,
                actorUserId: actorId,
                note: input.staffNote?.trim() ||
                    `Logged ${input.unitsRequested} unit(s) of ${input.bloodType} ${input.component}.`,
            },
        ];
        if (initialStatus === 'approved_reserved') {
            initialTimeline.push({
                status: 'approved_reserved',
                label: 'Approved & Units Reserved',
                actor: actorName,
                actorUserId: actorId,
                note: input.staffNote?.trim() || 'Immediately reserved upon staff creation.',
            });
        }
        return this.repository.createRequisition({
            orgId,
            referenceCode: generateReferenceCode(),
            status: initialStatus,
            urgency: input.urgency,
            requesterCategory: input.requesterCategory,
            source: 'staff_internal',
            bloodType: input.bloodType,
            component: input.component,
            unitsRequested: input.unitsRequested,
            facilityId: orgId,
            facilityName,
            patientName: input.patientName,
            patientAgeSex: input.patientAgeSex || undefined,
            wardOrDepartment: input.wardOrDepartment,
            hospitalOrFacilityName: input.hospitalOrFacilityName || undefined,
            clinicalIndication: input.clinicalIndication,
            doctorOrderRef: input.doctorOrderRef || undefined,
            attendingPhysician: input.attendingPhysician || undefined,
            requesterName: input.requesterName,
            requesterRoleOrRelation: input.requesterRoleOrRelation?.trim() || 'Internal / Partner Request',
            contactPhone: input.contactPhone,
            contactEmail: input.contactEmail || undefined,
            assignedStaffId: initialStatus === 'approved_reserved' ? actorId : undefined,
            assignedStaffName: initialStatus === 'approved_reserved' ? actorName : undefined,
            paymentMethod,
            paymentStatus,
            processingFeeTotal,
            createdByUserId: actorId,
            initialTimeline,
        });
    }
    async transitionStatus(params) {
        const labelByStatus = {
            pending_review: 'Returned to Pending Review',
            approved_reserved: 'Approved & Units Reserved',
            ready_for_release: 'Marked Ready for Release',
            dispatched_fulfilled: params.input.deductFromInventory
                ? 'Dispatched & Inventory Deducted'
                : 'Dispatched / Fulfilled',
            declined: 'Requisition Declined',
        };
        return this.repository.transitionStatus({
            id: params.id,
            orgId: params.orgId,
            nextStatus: params.input.nextStatus,
            actorName: params.actorName,
            actorUserId: params.actorId,
            note: params.input.note,
            storageLocation: params.input.storageLocation,
            releaseInstructions: params.input.releaseInstructions,
            declineReason: params.input.declineReason,
            dispatchedBloodType: params.input.dispatchedBloodType,
            dispatchedUnits: params.input.dispatchedUnits,
            deductFromInventory: params.input.deductFromInventory,
            timelineLabel: labelByStatus[params.input.nextStatus],
        });
    }
}
exports.RequisitionsService = RequisitionsService;
