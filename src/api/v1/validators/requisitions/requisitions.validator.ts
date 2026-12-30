import { z } from 'zod';
import { BLOOD_TYPES } from '../../../../models/inventory/types';
import {
  BLOOD_COMPONENTS,
  PAYMENT_METHODS,
  REQUESTER_CATEGORIES,
  REQUISITION_STATUSES,
  REQUISITION_URGENCIES,
} from '../../../../models/requisitions/types';

const BaseRequisitionSchema = z.object({
  urgency: z.enum(REQUISITION_URGENCIES),
  requesterCategory: z.enum(REQUESTER_CATEGORIES),
  bloodType: z.enum(BLOOD_TYPES),
  component: z.enum(BLOOD_COMPONENTS),
  unitsRequested: z.coerce.number().int().min(1).max(20),
  facilityId: z.string().trim().min(1).max(100),
  facilityName: z.string().trim().min(1).max(200).optional(),
  patientName: z.string().trim().min(2, 'Patient name is required').max(160),
  patientAgeSex: z.string().trim().max(32).optional(),
  wardOrDepartment: z.string().trim().min(1, 'Ward or department is required').max(160),
  hospitalOrFacilityName: z.string().trim().max(160).optional(),
  clinicalIndication: z.string().trim().min(2, 'Clinical indication is required').max(1000),
  doctorOrderRef: z.string().trim().max(80).optional(),
  attendingPhysician: z.string().trim().max(120).optional(),
  requesterName: z.string().trim().min(2, 'Requester name is required').max(120),
  requesterRoleOrRelation: z.string().trim().max(120).optional(),
  contactPhone: z.string().trim().min(5, 'Contact phone is required').max(40),
  contactEmail: z
    .string()
    .trim()
    .email('Invalid email address')
    .max(160)
    .optional()
    .or(z.literal('')),
});

export const CreatePublicRequisitionSchema = BaseRequisitionSchema.extend({
  paymentMethod: z.enum(PAYMENT_METHODS).default('onsite'),
  website: z.string().max(0, 'Invalid submission').optional(),
});

export const CreateStaffRequisitionSchema = BaseRequisitionSchema.extend({
  initialStatus: z.enum(['pending_review', 'approved_reserved']).default('pending_review'),
  staffNote: z.string().trim().max(500).optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
});

export const ListRequisitionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  status: z.enum([...REQUISITION_STATUSES, 'active']).optional(),
  urgency: z.enum(REQUISITION_URGENCIES).optional(),
  blood_type: z.enum(BLOOD_TYPES).optional(),
  requester_category: z.enum(REQUESTER_CATEGORIES).optional(),
  search: z.string().trim().max(100).optional(),
});

export const TransitionRequisitionSchema = z.object({
  nextStatus: z.enum(REQUISITION_STATUSES),
  note: z.string().trim().max(500).optional(),
  storageLocation: z.string().trim().max(120).optional(),
  releaseInstructions: z.string().trim().max(500).optional(),
  declineReason: z.string().trim().max(500).optional(),
  dispatchedBloodType: z.enum(BLOOD_TYPES).optional(),
  dispatchedUnits: z.coerce.number().int().min(1).max(20).optional(),
  deductFromInventory: z.boolean().optional(),
});

export const ReferenceCodeParamSchema = z.object({
  referenceCode: z
    .string()
    .trim()
    .regex(/^REQ-\d{4}-[A-Z0-9]{4,8}$/i, 'Invalid requisition reference code format'),
});

export const RequisitionIdParamSchema = z.object({
  id: z.string().uuid('Invalid requisition ID'),
});

export type CreatePublicRequisitionInput = z.infer<typeof CreatePublicRequisitionSchema>;
export type CreateStaffRequisitionInput = z.infer<typeof CreateStaffRequisitionSchema>;
export type ListRequisitionsQuery = z.infer<typeof ListRequisitionsQuerySchema>;
export type TransitionRequisitionInput = z.infer<typeof TransitionRequisitionSchema>;
