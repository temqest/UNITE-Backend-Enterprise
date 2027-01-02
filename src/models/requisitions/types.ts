import type { BloodType } from '../inventory/types';

export const REQUISITION_STATUSES = [
  'pending_verification',
  'pending_review',
  'approved_reserved',
  'ready_for_release',
  'dispatched_fulfilled',
  'declined',
] as const;
export type RequisitionStatus = (typeof REQUISITION_STATUSES)[number];

export const VERIFICATION_STATUSES = [
  'unverified',
  'pending_otp',
  'verified_otp',
  'verified_account',
  'staff_verified',
] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const BLOCK_TYPES = ['phone', 'email', 'ip_hash', 'user_id'] as const;
export type RequisitionBlockType = (typeof BLOCK_TYPES)[number];

export interface RequisitionBlocklistEntry {
  id: string;
  orgId: string;
  blockType: RequisitionBlockType;
  blockValue: string;
  reason: string;
  createdBy?: string | null;
  expiresAt?: string | null;
  createdAt: string;
}

export interface RequisitionAbuseSignals {
  repeatContactCount7d: number;
  repeatIpCount24h: number;
  priorDeclinedCount30d: number;
  accountCount24h: number;
}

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
  requesterUserId?: string | null;
  requesterIpHash?: string | null;
  verificationStatus?: VerificationStatus;
  proofDocumentKey?: string | null;
  proofDocumentFilename?: string | null;
  proofDocumentContentType?: string | null;
  proofDocumentUrl?: string | null;
  riskScore?: number;
  riskFlags?: string[];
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
  verificationStatus?: VerificationStatus;
  otpRequired?: boolean;
  hasProofDocument?: boolean;
  createdAt: string;
  updatedAt: string;
  timeline: RequisitionTimelineEvent[];
}

export interface CreateRequisitionDbInput {
  orgId: string;
  referenceCode: string;
  status: 'pending_verification' | 'pending_review' | 'approved_reserved';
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
  requesterUserId?: string;
  requesterIpHash?: string;
  verificationStatus?: VerificationStatus;
  otpCodeHash?: string;
  otpExpiresAt?: string;
  proofDocumentKey?: string;
  proofDocumentFilename?: string;
  proofDocumentContentType?: string;
  riskScore?: number;
  riskFlags?: string[];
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
  findRecentDuplicate(params: {
    facilityId: string;
    patientName: string;
    bloodType: BloodType;
    component: BloodComponentType;
    contactPhone: string;
    windowHours?: number;
  }): Promise<BloodRequisitionRecord | null>;
  getAbuseSignals(params: {
    contactPhone: string;
    contactEmail?: string;
    ipHash?: string | null;
    requesterUserId?: string | null;
  }): Promise<RequisitionAbuseSignals>;
  isBlocked(params: {
    orgId: string;
    phone?: string;
    email?: string;
    ipHash?: string | null;
    userId?: string | null;
  }): Promise<{ blocked: boolean; reason?: string }>;
  verifyOtp(params: {
    referenceCode: string;
    otpCodeHash: string;
  }): Promise<
    | { ok: true; record: BloodRequisitionRecord }
    | {
        ok: false;
        code: 'NOT_FOUND' | 'ALREADY_VERIFIED' | 'OTP_EXPIRED' | 'OTP_LOCKED' | 'INVALID_OTP';
        message: string;
      }
  >;
  updateOtp(params: {
    referenceCode: string;
    otpCodeHash: string;
    otpExpiresAt: string;
  }): Promise<BloodRequisitionRecord | null>;
  listBlocklist(orgId: string): Promise<RequisitionBlocklistEntry[]>;
  addBlocklistEntry(params: {
    orgId: string;
    blockType: RequisitionBlockType;
    blockValue: string;
    reason: string;
    createdBy?: string;
    expiresAt?: string | null;
  }): Promise<RequisitionBlocklistEntry>;
  deleteBlocklistEntry(orgId: string, id: string): Promise<boolean>;
  transitionStatus(
    input: TransitionRequisitionDbInput
  ): Promise<
    | { ok: true; record: BloodRequisitionRecord }
    | { ok: false; code: 'NOT_FOUND' | 'INVALID_TRANSITION' | 'INSUFFICIENT_STOCK'; message: string }
  >;
}
