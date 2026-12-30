import crypto from 'crypto';
import type {
  CreatePublicRequisitionInput,
  CreateStaffRequisitionInput,
  ListRequisitionsQuery,
  TransitionRequisitionInput,
} from '../../api/v1/validators/requisitions/requisitions.validator';
import {
  PROCESSING_FEE_PER_UNIT_PHP,
  type BloodRequisitionRecord,
  type ParticipatingFacility,
  type PublicBloodRequisitionView,
  type RequisitionRepository,
  type RequisitionStatus,
} from '../../models/requisitions/types';
import { createRequisitionRepository } from '../../repositories/factory';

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

export function toPublicRequisitionView(
  record: BloodRequisitionRecord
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
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    timeline: record.timeline,
  };
}

export class RequisitionsService {
  constructor(private readonly repository: RequisitionRepository = createRequisitionRepository()) {}

  async listPublicFacilities(): Promise<ParticipatingFacility[]> {
    return this.repository.listPublicFacilities();
  }

  async createPublicRequisition(
    input: CreatePublicRequisitionInput
  ): Promise<
    | { ok: true; data: PublicBloodRequisitionView }
    | { ok: false; statusCode: number; code: string; message: string }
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
          label:
            input.urgency === 'stat'
              ? 'STAT Requisition Submitted'
              : 'Public Blood Request Submitted',
          actor: actorLabel,
          note: `Requested ${input.unitsRequested} unit(s) of ${input.bloodType} ${input.component}.${paymentNote}`,
        },
      ],
    });

    return { ok: true, data: toPublicRequisitionView(record) };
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

    return {
      items: res.items,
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
