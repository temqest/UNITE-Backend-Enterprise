import crypto from 'crypto';
import type {
  CreateBlocklistEntryInput,
  CreatePublicRequisitionInput,
  CreateStaffRequisitionInput,
  ListRequisitionsQuery,
  RequestProofUploadUrlInput,
  TransitionRequisitionInput,
} from '../../api/v1/validators/requisitions/requisitions.validator';
import {
  computeRequisitionRiskScore,
  generateOtpCode,
  hashOtpCode,
  hashRequesterIp,
  isRequisitionOtpRequired,
} from '../../lib/security/requisition-risk';
import {
  getPresignedDownloadUrl,
  getPresignedUploadUrl,
  isS3Configured,
} from '../../lib/storage/s3.client';
import {
  PROCESSING_FEE_PER_UNIT_PHP,
  type BloodRequisitionRecord,
  type ParticipatingFacility,
  type PublicBloodRequisitionView,
  type RequisitionBlocklistEntry,
  type RequisitionRepository,
  type RequisitionStatus,
  type VerificationStatus,
} from '../../models/requisitions/types';
import { createRequisitionRepository } from '../../repositories/factory';
import { sendEmail } from '../email/brevo.service';

const ALLOWED_PROOF_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

const MAX_AUTHENTICATED_REQUESTS_24H = 5;
const OTP_TTL_MINUTES = 30;

function generateReferenceCode(): string {
  const year = new Date().getFullYear();
  const num = crypto.randomInt(1000, 10000);
  return `REQ-${year}-${num}`;
}

function generatePaymentRef(): string {
  const year = new Date().getFullYear();
  const num = crypto.randomInt(1000, 10000);
  return `PAY-${year}-${num}`;
}

async function sendRequisitionOtpEmail(params: {
  email: string;
  referenceCode: string;
  otpCode: string;
  facilityName: string;
}): Promise<boolean> {
  try {
    await sendEmail({
      to: params.email,
      subject: `UNITE Verification Code for Blood Request ${params.referenceCode}`,
      text: `Your verification code for blood request ${params.referenceCode} (${params.facilityName}) is ${params.otpCode}. It expires in ${OTP_TTL_MINUTES} minutes.`,
      html: `
        <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5;">
          <h2 style="margin-bottom: 8px;">Verify Your Blood Request</h2>
          <p>Use this 6-digit verification code to confirm request <strong>${params.referenceCode}</strong> for <strong>${params.facilityName}</strong>:</p>
          <p style="font-size: 28px; font-weight: 800; letter-spacing: 6px; margin: 20px 0; color: #ed1010;">${params.otpCode}</p>
          <p style="font-size: 13px; color: #475569;">This code expires in ${OTP_TTL_MINUTES} minutes. Once verified, your request enters the live blood center review queue.</p>
        </div>
      `,
    });
    return true;
  } catch (err) {
    if (process.env.NODE_ENV !== 'production') {
      console.info(
        `[requisitions:otp:dev] Email unavailable; dev OTP for ${params.referenceCode} (${params.email}) = ${params.otpCode}`
      );
      return false;
    }
    console.error(
      '[requisitions:otp] Failed to send OTP email:',
      err instanceof Error ? err.message : 'unknown'
    );
    return false;
  }
}

export function toPublicRequisitionView(
  record: BloodRequisitionRecord,
  options?: { otpRequired?: boolean }
): PublicBloodRequisitionView {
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
    verificationStatus: record.verificationStatus ?? 'unverified',
    otpRequired: options?.otpRequired ?? record.status === 'pending_verification',
    hasProofDocument: Boolean(record.proofDocumentKey),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    timeline: record.timeline,
  };
}

async function attachProofDownloadUrls(records: BloodRequisitionRecord[]): Promise<BloodRequisitionRecord[]> {
  if (!isS3Configured()) return records;
  return Promise.all(
    records.map(async (record) => {
      if (!record.proofDocumentKey) return record;
      try {
        const signed = await getPresignedDownloadUrl(record.proofDocumentKey, 1800);
        return { ...record, proofDocumentUrl: signed };
      } catch {
        return record;
      }
    })
  );
}

export class RequisitionsService {
  constructor(private readonly repository: RequisitionRepository = createRequisitionRepository()) {}

  async listPublicFacilities(): Promise<ParticipatingFacility[]> {
    return this.repository.listPublicFacilities();
  }

  async createProofUploadUrl(input: RequestProofUploadUrlInput): Promise<{
    configured: boolean;
    uploadUrl: string | null;
    objectKey: string | null;
  }> {
    if (!isS3Configured()) {
      return { configured: false, uploadUrl: null, objectKey: null };
    }

    const ext = ALLOWED_PROOF_EXTENSIONS[input.contentType] ?? 'bin';
    const objectKey = `requisitions/proofs/${crypto.randomUUID()}.${ext}`;
    const uploadUrl = await getPresignedUploadUrl({
      key: objectKey,
      contentType: input.contentType,
      expiresInSeconds: 600,
    });

    return {
      configured: true,
      uploadUrl,
      objectKey,
    };
  }

  async createPublicRequisition(
    input: CreatePublicRequisitionInput,
    meta?: {
      clientIp?: string;
      authenticatedUserId?: string;
      authenticatedUserEmail?: string;
    }
  ): Promise<
    | { ok: true; data: PublicBloodRequisitionView }
    | {
        ok: false;
        statusCode: number;
        code: string;
        message: string;
        existingReferenceCode?: string;
      }
  > {
    const facility = await this.repository.resolveFacility(input.facilityId);
    if (!facility) {
      return {
        ok: false,
        statusCode: 400,
        code: 'INVALID_FACILITY',
        message: 'Selected blood center or facility was not found.',
      };
    }

    const ipHash = hashRequesterIp(meta?.clientIp);
    const effectiveEmail = input.contactEmail?.trim() || meta?.authenticatedUserEmail?.trim() || '';

    // 1. Blocklist check (Tier 3)
    const blockCheck = await this.repository.isBlocked({
      orgId: facility.id,
      phone: input.contactPhone,
      email: effectiveEmail || undefined,
      ipHash,
      userId: meta?.authenticatedUserId ?? null,
    });
    if (blockCheck.blocked) {
      return {
        ok: false,
        statusCode: 403,
        code: 'REQUESTER_BLOCKED',
        message:
          'This contact or account is currently restricted from submitting public blood requests. Please contact the blood center directly for emergency verification.',
      };
    }

    // 2. Duplicate detection within 6h window (Tier 1)
    const duplicate = await this.repository.findRecentDuplicate({
      facilityId: facility.id,
      patientName: input.patientName,
      bloodType: input.bloodType,
      component: input.component,
      contactPhone: input.contactPhone,
      windowHours: 6,
    });
    if (duplicate) {
      return {
        ok: false,
        statusCode: 409,
        code: 'DUPLICATE_REQUEST',
        existingReferenceCode: duplicate.referenceCode,
        message: `A matching active blood request (${duplicate.referenceCode}) was already submitted within the last 6 hours. Use Track Status to check updates.`,
      };
    }

    // 3. Abuse signals & per-account quota (Tier 2 & 3)
    const signals = await this.repository.getAbuseSignals({
      contactPhone: input.contactPhone,
      contactEmail: effectiveEmail || undefined,
      ipHash,
      requesterUserId: meta?.authenticatedUserId ?? null,
    });

    if (meta?.authenticatedUserId && signals.accountCount24h >= MAX_AUTHENTICATED_REQUESTS_24H) {
      return {
        ok: false,
        statusCode: 429,
        code: 'ACCOUNT_QUOTA_EXCEEDED',
        message:
          'You have reached the daily limit for online blood requests. Please contact the blood center hotline for urgent assistance.',
      };
    }

    // 4. Determine verification status & OTP gating (Tier 2)
    const isAuthenticatedRequester = Boolean(meta?.authenticatedUserId);
    const shouldRequireOtp =
      !isAuthenticatedRequester &&
      isRequisitionOtpRequired() &&
      Boolean(effectiveEmail);

    let initialStatus: 'pending_verification' | 'pending_review' = 'pending_review';
    let verificationStatus: VerificationStatus = 'unverified';
    let otpCodeHash: string | undefined;
    let otpExpiresAt: string | undefined;
    let otpPlainCode: string | undefined;

    if (isAuthenticatedRequester) {
      verificationStatus = 'verified_account';
    } else if (shouldRequireOtp) {
      initialStatus = 'pending_verification';
      verificationStatus = 'pending_otp';
      otpPlainCode = generateOtpCode();
      otpCodeHash = hashOtpCode(otpPlainCode);
      otpExpiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000).toISOString();
    }

    // 5. Risk scoring (Tier 3)
    const { riskScore, riskFlags } = computeRequisitionRiskScore({
      urgency: input.urgency,
      unitsRequested: input.unitsRequested,
      verificationStatus,
      hasProofDocument: Boolean(input.proofDocumentKey),
      hasDoctorOrderOrPhysician: Boolean(
        input.doctorOrderRef?.trim() || input.attendingPhysician?.trim()
      ),
      repeatContactCount7d: signals.repeatContactCount7d,
      repeatIpCount24h: signals.repeatIpCount24h,
      priorDeclinedCount30d: signals.priorDeclinedCount30d,
    });

    const paymentMethod = input.paymentMethod ?? 'onsite';
    const paymentStatus = paymentMethod === 'onsite' ? 'pay_onsite' : 'paid_online';
    const unitFee = PROCESSING_FEE_PER_UNIT_PHP[input.component] ?? 1800;
    const processingFeeTotal = unitFee * input.unitsRequested;
    const paymentRef = paymentStatus === 'paid_online' ? generatePaymentRef() : undefined;

    const requesterRole =
      input.requesterRoleOrRelation?.trim() ||
      (input.requesterCategory === 'hospital'
        ? 'Hospital Staff / Transfusion Desk'
        : 'Family / Representative');

    const actorLabel =
      input.requesterCategory === 'hospital' && input.hospitalOrFacilityName
        ? `${input.requesterName} (${input.hospitalOrFacilityName})`
        : `${input.requesterName} (${requesterRole})`;

    const paymentNote =
      paymentStatus === 'paid_online'
        ? ` Processing fee ₱${processingFeeTotal.toLocaleString()} settled via ${paymentMethod.toUpperCase()} (${paymentRef}).`
        : '';

    const referenceCode = generateReferenceCode();
    const record = await this.repository.createRequisition({
      orgId: facility.id,
      referenceCode,
      status: initialStatus,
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
      contactEmail: effectiveEmail || undefined,
      paymentMethod,
      paymentStatus,
      processingFeeTotal,
      paymentRef,
      requesterUserId: meta?.authenticatedUserId,
      requesterIpHash: ipHash ?? undefined,
      verificationStatus,
      otpCodeHash,
      otpExpiresAt,
      proofDocumentKey: input.proofDocumentKey,
      proofDocumentFilename: input.proofDocumentFilename,
      proofDocumentContentType: input.proofDocumentContentType,
      riskScore,
      riskFlags,
      initialTimeline: [
        {
          status: initialStatus,
          label: shouldRequireOtp
            ? 'Verification Code Sent (Awaiting OTP)'
            : input.urgency === 'stat'
              ? 'STAT Requisition Submitted'
              : 'Public Blood Request Submitted',
          actor: actorLabel,
          note: `Requested ${input.unitsRequested} unit(s) of ${input.bloodType} ${input.component}.${paymentNote}`,
        },
      ],
    });

    if (shouldRequireOtp && otpPlainCode && effectiveEmail) {
      await sendRequisitionOtpEmail({
        email: effectiveEmail,
        referenceCode,
        otpCode: otpPlainCode,
        facilityName: facility.name,
      });
    }

    return { ok: true, data: toPublicRequisitionView(record, { otpRequired: shouldRequireOtp }) };
  }

  async verifyPublicOtp(params: { referenceCode: string; code: string }) {
    const result = await this.repository.verifyOtp({
      referenceCode: params.referenceCode.toUpperCase(),
      otpCodeHash: hashOtpCode(params.code),
    });
    if (!result.ok) {
      return result;
    }
    return {
      ok: true as const,
      data: toPublicRequisitionView(result.record, { otpRequired: false }),
    };
  }

  async resendPublicOtp(referenceCode: string): Promise<
    | { ok: true; message: string }
    | { ok: false; statusCode: number; code: string; message: string }
  > {
    const otpCode = generateOtpCode();
    const otpExpiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000).toISOString();
    const updated = await this.repository.updateOtp({
      referenceCode: referenceCode.toUpperCase(),
      otpCodeHash: hashOtpCode(otpCode),
      otpExpiresAt,
    });

    if (!updated) {
      return {
        ok: false,
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'No pending verification request found for this reference code.',
      };
    }

    if (updated.contactEmail) {
      await sendRequisitionOtpEmail({
        email: updated.contactEmail,
        referenceCode: updated.referenceCode,
        otpCode,
        facilityName: updated.facilityName,
      });
    }

    return {
      ok: true,
      message: 'A new 6-digit verification code has been sent to your email address.',
    };
  }

  async trackByReferenceCode(referenceCode: string): Promise<PublicBloodRequisitionView | null> {
    const record = await this.repository.findByReferenceCode(referenceCode);
    if (!record) return null;
    return toPublicRequisitionView(record);
  }

  async listStaffRequisitions(orgId: string, query: ListRequisitionsQuery) {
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

    const itemsWithUrls = await attachProofDownloadUrls(res.items);

    return {
      items: itemsWithUrls,
      total: res.total,
      page: query.page,
      limit: query.limit,
      pending_count: res.pendingCount,
      active_stat_count: res.activeStatCount,
    };
  }

  async getSummaryCounts(orgId: string) {
    return this.repository.getSummaryCounts(orgId);
  }

  async createStaffRequisition(params: {
    orgId: string;
    actorId: string;
    actorName: string;
    input: CreateStaffRequisitionInput;
  }): Promise<BloodRequisitionRecord> {
    const { orgId, actorId, actorName, input } = params;
    const facility = await this.repository.resolveFacility(orgId);
    const facilityName = input.facilityName?.trim() || facility?.name || 'Blood Center';

    const paymentMethod = input.paymentMethod ?? 'onsite';
    const paymentStatus = paymentMethod === 'onsite' ? 'pay_onsite' : 'paid_online';
    const unitFee = PROCESSING_FEE_PER_UNIT_PHP[input.component] ?? 1800;
    const processingFeeTotal = unitFee * input.unitsRequested;
    const initialStatus = input.initialStatus ?? 'pending_review';

    const initialTimeline: Array<{
      status: RequisitionStatus;
      label: string;
      actor: string;
      actorUserId?: string;
      note?: string;
    }> = [
      {
        status: 'pending_review',
        label: 'Staff Requisition Created',
        actor: actorName,
        actorUserId: actorId,
        note:
          input.staffNote?.trim() ||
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
      requesterRoleOrRelation:
        input.requesterRoleOrRelation?.trim() || 'Internal / Partner Request',
      contactPhone: input.contactPhone,
      contactEmail: input.contactEmail || undefined,
      assignedStaffId: initialStatus === 'approved_reserved' ? actorId : undefined,
      assignedStaffName: initialStatus === 'approved_reserved' ? actorName : undefined,
      paymentMethod,
      paymentStatus,
      processingFeeTotal,
      createdByUserId: actorId,
      verificationStatus: 'staff_verified',
      riskScore: 0,
      riskFlags: [],
      initialTimeline,
    });
  }

  async transitionStatus(params: {
    id: string;
    orgId: string;
    actorId: string;
    actorName: string;
    input: TransitionRequisitionInput;
  }) {
    const labelByStatus: Record<RequisitionStatus, string> = {
      pending_verification: 'Awaiting Contact Verification',
      pending_review: 'Returned to Pending Review',
      approved_reserved: 'Approved & Units Reserved',
      ready_for_release: 'Marked Ready for Release',
      dispatched_fulfilled: params.input.deductFromInventory
        ? 'Dispatched & Inventory Deducted'
        : 'Dispatched / Fulfilled',
      declined: 'Requisition Declined',
    };

    const result = await this.repository.transitionStatus({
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

    if (result.ok) {
      const [withUrl] = await attachProofDownloadUrls([result.record]);
      return { ok: true as const, record: withUrl };
    }
    return result;
  }

  async listBlocklist(orgId: string): Promise<RequisitionBlocklistEntry[]> {
    return this.repository.listBlocklist(orgId);
  }

  async addBlocklistEntry(params: {
    orgId: string;
    actorId: string;
    input: CreateBlocklistEntryInput;
  }): Promise<RequisitionBlocklistEntry> {
    return this.repository.addBlocklistEntry({
      orgId: params.orgId,
      blockType: params.input.blockType,
      blockValue: params.input.blockValue,
      reason: params.input.reason,
      createdBy: params.actorId,
      expiresAt: params.input.expiresAt ?? null,
    });
  }

  async deleteBlocklistEntry(orgId: string, id: string): Promise<boolean> {
    return this.repository.deleteBlocklistEntry(orgId, id);
  }
}
