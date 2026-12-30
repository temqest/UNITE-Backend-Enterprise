import type { BloodType } from '../inventory/types';

export const REQUISITION_STATUSES = [
  'pending_review',
  'approved_reserved',
  'ready_for_release',
  'dispatched_fulfilled',
  'declined',
] as const;
export type RequisitionStatus = (typeof REQUISITION_STATUSES)[number];

export const REQUISITION_URGENCIES = ['stat', 'urgent', 'routine'] as const;
export type RequisitionUrgency = (typeof REQUISITION_URGENCIES)[number];

export const BLOOD_COMPONENTS = ['Whole Blood', 'PRBC', 'Platelets', 'FFP'] as const;
export type BloodComponentType = (typeof BLOOD_COMPONENTS)[number];

export const REQUESTER_CATEGORIES = ['hospital', 'public'] as const;
export type RequesterCategory = (typeof REQUESTER_CATEGORIES)[number];

export const REQUISITION_SOURCES = ['public_portal', 'staff_internal'] as const;
export type RequisitionSource = (typeof REQUISITION_SOURCES)[number];

export const PAYMENT_METHODS = ['gcash', 'maya', 'qrph', 'onsite'] as const;
export type RequisitionPaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ['paid_online', 'pay_onsite'] as const;
export type RequisitionPaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PROCESSING_FEE_PER_UNIT_PHP: Record<BloodComponentType, number> = {
  'Whole Blood': 1800,
  PRBC: 1800,
  Platelets: 1000,
  FFP: 1000,
};

export interface FacilityBloodStock {
  units: number;
  minThreshold: number;
}

export interface ParticipatingFacility {
  id: string;
  code: string;
  name: string;
  classification:
    | 'Regional Blood Center'
    | 'Tertiary Referral Hospital'
    | 'City District Hospital'
    | 'Partner Hospital Blood Station';
  city: string;
  province: string;
  address: string;
  coordinates: { lat: number; lng: number };
  hotline: string;
  pickupDesk: string;
  operatingHours: string;
  is24Hours: boolean;
  isPrimaryVault?: boolean;
  supportedComponents: BloodComponentType[];
  baseStock: Record<BloodType, FacilityBloodStock>;
}

export interface RequisitionTimelineEvent {
  id: string;
  status: RequisitionStatus;
  label: string;
  actor: string;
  note?: string;
  timestamp: string;
}

export interface BloodRequisitionRecord {
  id: string;
  orgId: string;
  referenceCode: string;
  status: RequisitionStatus;
  urgency: RequisitionUrgency;
  requesterCategory: RequesterCategory;
  source: RequisitionSource;
  bloodType: BloodType;
  component: BloodComponentType;
  unitsRequested: number;
  dispatchedBloodType?: BloodType | null;
  dispatchedUnits?: number | null;
  inventoryDeducted?: boolean;
  facilityId: string;
  facilityName: string;
  patientName: string;
  patientAgeSex?: string;
  wardOrDepartment: string;
  hospitalOrFacilityName?: string;
  clinicalIndication: string;
  doctorOrderRef?: string;
  attendingPhysician?: string;
  requesterName: string;
  requesterRoleOrRelation: string;
  contactPhone: string;
  contactEmail?: string;
  assignedStaffName?: string;
  storageLocation?: string;
  releaseInstructions?: string;
  declineReason?: string;
  paymentMethod?: RequisitionPaymentMethod;
  paymentStatus?: RequisitionPaymentStatus;
  processingFeeTotal?: number;
  paymentRef?: string;
  createdAt: string;
  updatedAt: string;
  timeline: RequisitionTimelineEvent[];
}

export interface PublicBloodRequisitionView {
  id: string;
  referenceCode: string;
  status: RequisitionStatus;
  urgency: RequisitionUrgency;
  requesterCategory: RequesterCategory;
  source: RequisitionSource;
  bloodType: BloodType;
  component: BloodComponentType;
  unitsRequested: number;
  dispatchedBloodType?: BloodType | null;
  dispatchedUnits?: number | null;
  facilityId: string;
  facilityName: string;
  patientName: string;
  wardOrDepartment: string;
  hospitalOrFacilityName?: string;
  storageLocation?: string;
  releaseInstructions?: string;
  declineReason?: string;
  paymentMethod?: RequisitionPaymentMethod;
  paymentStatus?: RequisitionPaymentStatus;
  processingFeeTotal?: number;
  paymentRef?: string;
  createdAt: string;
  updatedAt: string;
  timeline: RequisitionTimelineEvent[];
}

export interface CreateRequisitionDbInput {
  orgId: string;
  referenceCode: string;
  status: 'pending_review' | 'approved_reserved';
  urgency: RequisitionUrgency;
  requesterCategory: RequesterCategory;
  source: RequisitionSource;
  bloodType: BloodType;
  component: BloodComponentType;
  unitsRequested: number;
  facilityId: string;
  facilityName: string;
  patientName: string;
  patientAgeSex?: string;
  wardOrDepartment: string;
  hospitalOrFacilityName?: string;
  clinicalIndication: string;
  doctorOrderRef?: string;
  attendingPhysician?: string;
  requesterName: string;
  requesterRoleOrRelation: string;
  contactPhone: string;
  contactEmail?: string;
  assignedStaffId?: string;
  assignedStaffName?: string;
  paymentMethod: RequisitionPaymentMethod;
  paymentStatus: RequisitionPaymentStatus;
  processingFeeTotal: number;
  paymentRef?: string;
  createdByUserId?: string;
  initialTimeline: Array<{
    status: RequisitionStatus;
    label: string;
    actor: string;
    actorUserId?: string;
    note?: string;
  }>;
}

export interface ListRequisitionsFilter {
  orgId: string;
  status?: RequisitionStatus | 'active';
  urgency?: RequisitionUrgency;
  bloodType?: BloodType;
  requesterCategory?: RequesterCategory;
  search?: string;
  limit: number;
  offset: number;
}

export interface TransitionRequisitionDbInput {
  id: string;
  orgId: string;
  nextStatus: RequisitionStatus;
  actorName: string;
  actorUserId?: string;
  note?: string;
  storageLocation?: string;
  releaseInstructions?: string;
  declineReason?: string;
  dispatchedBloodType?: BloodType;
  dispatchedUnits?: number;
  deductFromInventory?: boolean;
  timelineLabel: string;
}

export interface RequisitionRepository {
  listPublicFacilities(): Promise<ParticipatingFacility[]>;
  resolveFacility(facilityId: string): Promise<{ id: string; code: string; name: string } | null>;
  createRequisition(input: CreateRequisitionDbInput): Promise<BloodRequisitionRecord>;
  findByReferenceCode(referenceCode: string): Promise<BloodRequisitionRecord | null>;
  listByOrg(filter: ListRequisitionsFilter): Promise<{
    items: BloodRequisitionRecord[];
    total: number;
    pendingCount: number;
    activeStatCount: number;
  }>;
  getSummaryCounts(orgId: string): Promise<{ pendingCount: number; activeStatCount: number }>;
  transitionStatus(
    input: TransitionRequisitionDbInput
  ): Promise<
    | { ok: true; record: BloodRequisitionRecord }
    | { ok: false; code: 'NOT_FOUND' | 'INVALID_TRANSITION' | 'INSUFFICIENT_STOCK'; message: string }
  >;
}
