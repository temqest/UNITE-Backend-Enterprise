"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RequisitionIdParamSchema = exports.ReferenceCodeParamSchema = exports.TransitionRequisitionSchema = exports.ListRequisitionsQuerySchema = exports.CreateStaffRequisitionSchema = exports.CreatePublicRequisitionSchema = void 0;
const zod_1 = require("zod");
const types_1 = require("../../../../models/inventory/types");
const types_2 = require("../../../../models/requisitions/types");
const BaseRequisitionSchema = zod_1.z.object({
    urgency: zod_1.z.enum(types_2.REQUISITION_URGENCIES),
    requesterCategory: zod_1.z.enum(types_2.REQUESTER_CATEGORIES),
    bloodType: zod_1.z.enum(types_1.BLOOD_TYPES),
    component: zod_1.z.enum(types_2.BLOOD_COMPONENTS),
    unitsRequested: zod_1.z.coerce.number().int().min(1).max(20),
    facilityId: zod_1.z.string().trim().min(1).max(100),
    facilityName: zod_1.z.string().trim().min(1).max(200).optional(),
    patientName: zod_1.z.string().trim().min(2, 'Patient name is required').max(160),
    patientAgeSex: zod_1.z.string().trim().max(32).optional(),
    wardOrDepartment: zod_1.z.string().trim().min(1, 'Ward or department is required').max(160),
    hospitalOrFacilityName: zod_1.z.string().trim().max(160).optional(),
    clinicalIndication: zod_1.z.string().trim().min(2, 'Clinical indication is required').max(1000),
    doctorOrderRef: zod_1.z.string().trim().max(80).optional(),
    attendingPhysician: zod_1.z.string().trim().max(120).optional(),
    requesterName: zod_1.z.string().trim().min(2, 'Requester name is required').max(120),
    requesterRoleOrRelation: zod_1.z.string().trim().max(120).optional(),
    contactPhone: zod_1.z.string().trim().min(5, 'Contact phone is required').max(40),
    contactEmail: zod_1.z
        .string()
        .trim()
        .email('Invalid email address')
        .max(160)
        .optional()
        .or(zod_1.z.literal('')),
});
exports.CreatePublicRequisitionSchema = BaseRequisitionSchema.extend({
    paymentMethod: zod_1.z.enum(types_2.PAYMENT_METHODS).default('onsite'),
    website: zod_1.z.string().max(0, 'Invalid submission').optional(),
});
exports.CreateStaffRequisitionSchema = BaseRequisitionSchema.extend({
    initialStatus: zod_1.z.enum(['pending_review', 'approved_reserved']).default('pending_review'),
    staffNote: zod_1.z.string().trim().max(500).optional(),
    paymentMethod: zod_1.z.enum(types_2.PAYMENT_METHODS).optional(),
});
exports.ListRequisitionsQuerySchema = zod_1.z.object({
    page: zod_1.z.coerce.number().int().min(1).default(1),
    limit: zod_1.z.coerce.number().int().min(1).max(100).default(50),
    status: zod_1.z.enum([...types_2.REQUISITION_STATUSES, 'active']).optional(),
    urgency: zod_1.z.enum(types_2.REQUISITION_URGENCIES).optional(),
    blood_type: zod_1.z.enum(types_1.BLOOD_TYPES).optional(),
    requester_category: zod_1.z.enum(types_2.REQUESTER_CATEGORIES).optional(),
    search: zod_1.z.string().trim().max(100).optional(),
});
exports.TransitionRequisitionSchema = zod_1.z.object({
    nextStatus: zod_1.z.enum(types_2.REQUISITION_STATUSES),
    note: zod_1.z.string().trim().max(500).optional(),
    storageLocation: zod_1.z.string().trim().max(120).optional(),
    releaseInstructions: zod_1.z.string().trim().max(500).optional(),
    declineReason: zod_1.z.string().trim().max(500).optional(),
    dispatchedBloodType: zod_1.z.enum(types_1.BLOOD_TYPES).optional(),
    dispatchedUnits: zod_1.z.coerce.number().int().min(1).max(20).optional(),
    deductFromInventory: zod_1.z.boolean().optional(),
});
exports.ReferenceCodeParamSchema = zod_1.z.object({
    referenceCode: zod_1.z
        .string()
        .trim()
        .regex(/^REQ-\d{4}-[A-Z0-9]{4,8}$/i, 'Invalid requisition reference code format'),
});
exports.RequisitionIdParamSchema = zod_1.z.object({
    id: zod_1.z.string().uuid('Invalid requisition ID'),
});
