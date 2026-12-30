import type { PoolClient } from 'pg';
import { getPostgresPool } from '../../lib/postgres/pg.client';
import { BLOOD_TYPES, type BloodType } from '../../models/inventory/types';
import type {
  BloodComponentType,
  BloodRequisitionRecord,
  CreateRequisitionDbInput,
  FacilityBloodStock,
  ListRequisitionsFilter,
  ParticipatingFacility,
  RequisitionRepository,
  RequisitionStatus,
  RequisitionTimelineEvent,
  TransitionRequisitionDbInput,
} from '../../models/requisitions/types';

const ALLOWED_TRANSITIONS: Record<RequisitionStatus, RequisitionStatus[]> = {
  pending_review: ['approved_reserved', 'declined'],
  approved_reserved: ['ready_for_release', 'dispatched_fulfilled', 'declined'],
  ready_for_release: ['dispatched_fulfilled', 'declined'],
  dispatched_fulfilled: [],
  declined: [],
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toIsoTimestamp(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return value ? String(value) : new Date().toISOString();
}

function mapTimelineRow(row: Record<string, unknown>): RequisitionTimelineEvent {
  return {
    id: String(row.id),
    status: String(row.status) as RequisitionStatus,
    label: String(row.label),
    actor: String(row.actor),
    note: row.note ? String(row.note) : undefined,
    timestamp: toIsoTimestamp(row.created_at),
  };
}

function mapRequisitionRow(
  row: Record<string, unknown>,
  timeline: RequisitionTimelineEvent[] = []
): BloodRequisitionRecord {
  return {
    id: String(row.id),
    orgId: String(row.org_id),
    referenceCode: String(row.reference_code),
    status: String(row.status) as RequisitionStatus,
    urgency: String(row.urgency) as BloodRequisitionRecord['urgency'],
    requesterCategory: String(row.requester_category) as BloodRequisitionRecord['requesterCategory'],
    source: String(row.source) as BloodRequisitionRecord['source'],
    bloodType: String(row.blood_type) as BloodType,
    component: String(row.component) as BloodComponentType,
    unitsRequested: Number(row.units_requested),
    dispatchedBloodType: row.dispatched_blood_type
      ? (String(row.dispatched_blood_type) as BloodType)
      : null,
    dispatchedUnits:
      row.dispatched_units !== null && row.dispatched_units !== undefined
        ? Number(row.dispatched_units)
        : null,
    inventoryDeducted: Boolean(row.inventory_deducted),
    facilityId: String(row.facility_id),
    facilityName: String(row.facility_name),
    patientName: String(row.patient_name),
    patientAgeSex: row.patient_age_sex ? String(row.patient_age_sex) : undefined,
    wardOrDepartment: String(row.ward_or_department),
    hospitalOrFacilityName: row.hospital_or_facility_name
      ? String(row.hospital_or_facility_name)
      : undefined,
    clinicalIndication: String(row.clinical_indication),
    doctorOrderRef: row.doctor_order_ref ? String(row.doctor_order_ref) : undefined,
    attendingPhysician: row.attending_physician ? String(row.attending_physician) : undefined,
    requesterName: String(row.requester_name),
    requesterRoleOrRelation: String(row.requester_role_or_relation),
    contactPhone: String(row.contact_phone),
    contactEmail: row.contact_email ? String(row.contact_email) : undefined,
    assignedStaffName: row.assigned_staff_name ? String(row.assigned_staff_name) : undefined,
    storageLocation: row.storage_location ? String(row.storage_location) : undefined,
    releaseInstructions: row.release_instructions ? String(row.release_instructions) : undefined,
    declineReason: row.decline_reason ? String(row.decline_reason) : undefined,
    paymentMethod: row.payment_method
      ? (String(row.payment_method) as BloodRequisitionRecord['paymentMethod'])
      : undefined,
    paymentStatus: row.payment_status
      ? (String(row.payment_status) as BloodRequisitionRecord['paymentStatus'])
      : undefined,
    processingFeeTotal:
      row.processing_fee_total !== null && row.processing_fee_total !== undefined
        ? Number(row.processing_fee_total)
        : undefined,
    paymentRef: row.payment_ref ? String(row.payment_ref) : undefined,
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
    timeline,
  };
}

export class PostgresRequisitionRepository implements RequisitionRepository {
  async listPublicFacilities(): Promise<ParticipatingFacility[]> {
    const pool = getPostgresPool();

    const [orgsRes, stockRes] = await Promise.all([
      pool.query(
        `SELECT id, name, code, metadata, created_at
         FROM public.organizations
         ORDER BY created_at ASC
         LIMIT 50`
      ),
      pool.query(
        `SELECT
           bi.org_id,
           bi.blood_type,
           COALESCE(SUM(bi.quantity), 0)::integer AS units,
           COALESCE(MAX(bt.min_threshold), MAX(bi.min_threshold), 30)::integer AS min_threshold
         FROM public.blood_inventory bi
         LEFT JOIN public.blood_inventory_thresholds bt
           ON bt.org_id = bi.org_id AND bt.blood_type = bi.blood_type
         GROUP BY bi.org_id, bi.blood_type`
      ),
    ]);

    const stockByOrg = new Map<string, Partial<Record<BloodType, FacilityBloodStock>>>();
    for (const row of stockRes.rows) {
      const orgId = String(row.org_id);
      const bt = String(row.blood_type) as BloodType;
      const orgMap = stockByOrg.get(orgId) ?? {};
      orgMap[bt] = {
        units: Number(row.units ?? 0),
        minThreshold: Number(row.min_threshold ?? 30),
      };
      stockByOrg.set(orgId, orgMap);
    }

    return orgsRes.rows.map((org, idx) => {
      const orgId = String(org.id);
      const meta = (org.metadata && typeof org.metadata === 'object' ? org.metadata : {}) as Record<
        string,
        unknown
      >;
      const rawCoords =
        meta.coordinates && typeof meta.coordinates === 'object'
          ? (meta.coordinates as Record<string, unknown>)
          : {};

      const baseStock = {} as Record<BloodType, FacilityBloodStock>;
      const orgStock = stockByOrg.get(orgId) ?? {};
      for (const bt of BLOOD_TYPES) {
        baseStock[bt] = orgStock[bt] ?? { units: 0, minThreshold: 30 };
      }

      const rawClassification = String(meta.classification ?? '');
      const classification: ParticipatingFacility['classification'] =
        rawClassification === 'Tertiary Referral Hospital' ||
        rawClassification === 'City District Hospital' ||
        rawClassification === 'Partner Hospital Blood Station'
          ? rawClassification
          : 'Regional Blood Center';

      return {
        id: orgId,
        code: String(org.code ?? `FAC-${idx + 1}`),
        name: String(org.name),
        classification,
        city: String(meta.city ?? 'Naga City'),
        province: String(meta.province ?? 'Camarines Sur'),
        address: String(meta.address ?? 'Blood Center Issuing Counter'),
        coordinates: {
          lat: Number(rawCoords.lat ?? 13.6192),
          lng: Number(rawCoords.lng ?? 123.1972),
        },
        hotline: String(meta.hotline ?? meta.contact_phone ?? '+63 917 555 0199'),
        pickupDesk: String(meta.pickupDesk ?? 'Blood Release Window · Ground Floor'),
        operatingHours: String(
          meta.operatingHours ?? '24/7 Emergency Dispatch · Regular Release 08:00 AM – 05:00 PM'
        ),
        is24Hours: meta.is24Hours !== false,
        isPrimaryVault: idx === 0 || meta.isPrimaryVault === true,
        supportedComponents: Array.isArray(meta.supportedComponents)
          ? (meta.supportedComponents as BloodComponentType[])
          : ['Whole Blood', 'PRBC', 'Platelets', 'FFP'],
        baseStock,
      };
    });
  }

  async resolveFacility(
    facilityId: string
  ): Promise<{ id: string; code: string; name: string } | null> {
    const pool = getPostgresPool();
    const trimmed = facilityId.trim();

    const res = UUID_REGEX.test(trimmed)
      ? await pool.query(
          `SELECT id, code, name FROM public.organizations WHERE id = $1::uuid LIMIT 1`,
          [trimmed]
        )
      : await pool.query(
          `SELECT id, code, name FROM public.organizations WHERE UPPER(code) = UPPER($1) LIMIT 1`,
          [trimmed]
        );

    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    return {
      id: String(row.id),
      code: String(row.code),
      name: String(row.name),
    };
  }

  async createRequisition(input: CreateRequisitionDbInput): Promise<BloodRequisitionRecord> {
    const pool = getPostgresPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const insertRes = await client.query(
        `INSERT INTO public.blood_requisitions (
           org_id, reference_code, status, urgency, requester_category, source,
           blood_type, component, units_requested, facility_id, facility_name,
           patient_name, patient_age_sex, ward_or_department, hospital_or_facility_name,
           clinical_indication, doctor_order_ref, attending_physician,
           requester_name, requester_role_or_relation, contact_phone, contact_email,
           assigned_staff_id, assigned_staff_name, payment_method, payment_status,
           processing_fee_total, payment_ref, created_by
         )
         VALUES (
           $1::uuid, $2, $3, $4, $5, $6,
           $7, $8, $9, $10, $11,
           $12, $13, $14, $15,
           $16, $17, $18,
           $19, $20, $21, $22,
           $23::uuid, $24, $25, $26,
           $27, $28, $29::uuid
         )
         RETURNING *`,
        [
          input.orgId,
          input.referenceCode,
          input.status,
          input.urgency,
          input.requesterCategory,
          input.source,
          input.bloodType,
          input.component,
          input.unitsRequested,
          input.facilityId,
          input.facilityName,
          input.patientName,
          input.patientAgeSex ?? null,
          input.wardOrDepartment,
          input.hospitalOrFacilityName ?? null,
          input.clinicalIndication,
          input.doctorOrderRef ?? null,
          input.attendingPhysician ?? null,
          input.requesterName,
          input.requesterRoleOrRelation,
          input.contactPhone,
          input.contactEmail ?? null,
          input.assignedStaffId ?? null,
          input.assignedStaffName ?? null,
          input.paymentMethod,
          input.paymentStatus,
          input.processingFeeTotal,
          input.paymentRef ?? null,
          input.createdByUserId ?? null,
        ]
      );

      const reqRow = insertRes.rows[0];
      const timelineEvents: RequisitionTimelineEvent[] = [];

      for (const item of input.initialTimeline) {
        const tlRes = await client.query(
          `INSERT INTO public.blood_requisition_timeline (
             requisition_id, status, label, actor, actor_user_id, note
           )
           VALUES ($1::uuid, $2, $3, $4, $5::uuid, $6)
           RETURNING *`,
          [
            reqRow.id,
            item.status,
            item.label,
            item.actor,
            item.actorUserId ?? null,
            item.note ?? null,
          ]
        );
        timelineEvents.push(mapTimelineRow(tlRes.rows[0]));
      }

      await client.query('COMMIT');
      return mapRequisitionRow(reqRow, timelineEvents);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async findByReferenceCode(referenceCode: string): Promise<BloodRequisitionRecord | null> {
    const pool = getPostgresPool();
    const res = await pool.query(
      `SELECT * FROM public.blood_requisitions
       WHERE UPPER(reference_code) = UPPER($1)
       LIMIT 1`,
      [referenceCode.trim()]
    );
    if (res.rows.length === 0) return null;

    const reqRow = res.rows[0];
    const tlRes = await pool.query(
      `SELECT * FROM public.blood_requisition_timeline
       WHERE requisition_id = $1::uuid
       ORDER BY created_at ASC`,
      [reqRow.id]
    );

    return mapRequisitionRow(reqRow, tlRes.rows.map(mapTimelineRow));
  }

  async listByOrg(filter: ListRequisitionsFilter): Promise<{
    items: BloodRequisitionRecord[];
    total: number;
    pendingCount: number;
    activeStatCount: number;
  }> {
    const pool = getPostgresPool();
    const params: unknown[] = [filter.orgId];
    const where: string[] = ['org_id = $1::uuid'];

    if (filter.status === 'active') {
      where.push(`status IN ('pending_review', 'approved_reserved', 'ready_for_release')`);
    } else if (filter.status) {
      params.push(filter.status);
      where.push(`status = $${params.length}`);
    }

    if (filter.urgency) {
      params.push(filter.urgency);
      where.push(`urgency = $${params.length}`);
    }

    if (filter.bloodType) {
      params.push(filter.bloodType);
      where.push(`blood_type = $${params.length}`);
    }

    if (filter.requesterCategory) {
      params.push(filter.requesterCategory);
      where.push(`requester_category = $${params.length}`);
    }

    if (filter.search?.trim()) {
      params.push(`%${filter.search.trim()}%`);
      const p = `$${params.length}`;
      where.push(
        `(reference_code ILIKE ${p} OR patient_name ILIKE ${p} OR requester_name ILIKE ${p} OR COALESCE(hospital_or_facility_name, '') ILIKE ${p} OR ward_or_department ILIKE ${p})`
      );
    }

    const whereClause = where.join(' AND ');
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const [rowsRes, countRes, summaryRes] = await Promise.all([
      pool.query(
        `SELECT *
         FROM public.blood_requisitions
         WHERE ${whereClause}
         ORDER BY
           CASE urgency WHEN 'stat' THEN 0 WHEN 'urgent' THEN 1 ELSE 2 END ASC,
           created_at DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, filter.limit, filter.offset]
      ),
      pool.query(
        `SELECT COUNT(*)::integer AS total
         FROM public.blood_requisitions
         WHERE ${whereClause}`,
        params
      ),
      this.getSummaryCounts(filter.orgId),
    ]);

    const reqRows = rowsRes.rows;
    const timelineMap = new Map<string, RequisitionTimelineEvent[]>();

    if (reqRows.length > 0) {
      const ids = reqRows.map((r) => String(r.id));
      const tlRes = await pool.query(
        `SELECT *
         FROM public.blood_requisition_timeline
         WHERE requisition_id = ANY($1::uuid[])
         ORDER BY created_at ASC`,
        [ids]
      );
      for (const tl of tlRes.rows) {
        const reqId = String(tl.requisition_id);
        const list = timelineMap.get(reqId) ?? [];
        list.push(mapTimelineRow(tl));
        timelineMap.set(reqId, list);
      }
    }

    return {
      items: reqRows.map((r) => mapRequisitionRow(r, timelineMap.get(String(r.id)) ?? [])),
      total: Number(countRes.rows[0]?.total ?? 0),
      pendingCount: summaryRes.pendingCount,
      activeStatCount: summaryRes.activeStatCount,
    };
  }

  async getSummaryCounts(
    orgId: string
  ): Promise<{ pendingCount: number; activeStatCount: number }> {
    const pool = getPostgresPool();
    const res = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'pending_review')::integer AS pending_count,
         COUNT(*) FILTER (
           WHERE urgency = 'stat'
             AND status NOT IN ('dispatched_fulfilled', 'declined')
         )::integer AS active_stat_count
       FROM public.blood_requisitions
       WHERE org_id = $1::uuid`,
      [orgId]
    );

    return {
      pendingCount: Number(res.rows[0]?.pending_count ?? 0),
      activeStatCount: Number(res.rows[0]?.active_stat_count ?? 0),
    };
  }

  private async deductInventoryTx(
    client: PoolClient,
    params: {
      orgId: string;
      bloodType: BloodType;
      units: number;
      storageLocation?: string;
      note: string;
      requisitionId: string;
      performedByUserId?: string;
    }
  ): Promise<{ ok: true } | { ok: false; message: string }> {
    const lockRes = await client.query<{
      id: string;
      quantity: number;
    }>(
      `SELECT id, quantity
       FROM public.blood_inventory
       WHERE org_id = $1::uuid
         AND blood_type = $2
         AND quantity > 0
       ORDER BY expiry_date ASC NULLS LAST, created_at ASC
       FOR UPDATE`,
      [params.orgId, params.bloodType]
    );

    const totalAvailable = lockRes.rows.reduce((sum, r) => sum + Number(r.quantity), 0);
    if (totalAvailable < params.units) {
      return {
        ok: false,
        message: `Insufficient ${params.bloodType} stock in vault (available: ${totalAvailable}, requested: ${params.units}).`,
      };
    }

    let remaining = params.units;
    for (const row of lockRes.rows) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, Number(row.quantity));
      await client.query(
        `UPDATE public.blood_inventory
         SET quantity = quantity - $1,
             last_updated = NOW()
         WHERE id = $2::uuid`,
        [take, row.id]
      );
      remaining -= take;
    }

    await client.query(
      `INSERT INTO public.blood_inventory_transactions (
         org_id, blood_type, transaction_type, direction, quantity,
         location, notes, reference_type, reference_id, performed_by_user_id
       )
       VALUES ($1::uuid, $2, 'usage', 'out', $3, $4, $5, 'blood_requisition', $6::uuid, $7::uuid)`,
      [
        params.orgId,
        params.bloodType,
        params.units,
        params.storageLocation ?? null,
        params.note,
        params.requisitionId,
        params.performedByUserId ?? null,
      ]
    );

    return { ok: true };
  }

  async transitionStatus(
    input: TransitionRequisitionDbInput
  ): Promise<
    | { ok: true; record: BloodRequisitionRecord }
    | { ok: false; code: 'NOT_FOUND' | 'INVALID_TRANSITION' | 'INSUFFICIENT_STOCK'; message: string }
  > {
    const pool = getPostgresPool();
    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const existingRes = await client.query(
        `SELECT *
         FROM public.blood_requisitions
         WHERE id = $1::uuid AND org_id = $2::uuid
         FOR UPDATE`,
        [input.id, input.orgId]
      );

      if (existingRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return { ok: false, code: 'NOT_FOUND', message: 'Blood requisition not found.' };
      }

      const existing = existingRes.rows[0];
      const currentStatus = String(existing.status) as RequisitionStatus;
      const allowed = ALLOWED_TRANSITIONS[currentStatus] ?? [];

      if (!allowed.includes(input.nextStatus)) {
        await client.query('ROLLBACK');
        return {
          ok: false,
          code: 'INVALID_TRANSITION',
          message: `Cannot transition requisition from "${currentStatus}" to "${input.nextStatus}".`,
        };
      }

      const isDispatch = input.nextStatus === 'dispatched_fulfilled';
      const dispatchedBloodType = isDispatch
        ? input.dispatchedBloodType ?? (String(existing.blood_type) as BloodType)
        : (existing.dispatched_blood_type as BloodType | null);
      const dispatchedUnits = isDispatch
        ? input.dispatchedUnits ?? Number(existing.units_requested)
        : (existing.dispatched_units as number | null);
      const shouldDeduct = isDispatch && Boolean(input.deductFromInventory);

      if (shouldDeduct && dispatchedBloodType && dispatchedUnits) {
        const deductRes = await this.deductInventoryTx(client, {
          orgId: input.orgId,
          bloodType: dispatchedBloodType,
          units: dispatchedUnits,
          storageLocation: input.storageLocation ?? (existing.storage_location as string | undefined),
          note:
            input.note?.trim() ||
            `Dispatched ${dispatchedUnits}u ${dispatchedBloodType} for ${existing.reference_code}`,
          requisitionId: String(existing.id),
          performedByUserId: input.actorUserId,
        });

        if (!deductRes.ok) {
          await client.query('ROLLBACK');
          return {
            ok: false,
            code: 'INSUFFICIENT_STOCK',
            message: deductRes.message,
          };
        }
      }

      const updatedRes = await client.query(
        `UPDATE public.blood_requisitions
         SET status = $1,
             assigned_staff_id = COALESCE($2::uuid, assigned_staff_id),
             assigned_staff_name = $3,
             storage_location = COALESCE($4, storage_location),
             release_instructions = COALESCE($5, release_instructions),
             decline_reason = CASE WHEN $1 = 'declined' THEN COALESCE($6, decline_reason) ELSE decline_reason END,
             dispatched_blood_type = CASE WHEN $1 = 'dispatched_fulfilled' THEN $7 ELSE dispatched_blood_type END,
             dispatched_units = CASE WHEN $1 = 'dispatched_fulfilled' THEN $8 ELSE dispatched_units END,
             inventory_deducted = CASE WHEN $1 = 'dispatched_fulfilled' THEN $9 ELSE inventory_deducted END
         WHERE id = $10::uuid AND org_id = $11::uuid
         RETURNING *`,
        [
          input.nextStatus,
          input.actorUserId ?? null,
          input.actorName,
          input.storageLocation ?? null,
          input.releaseInstructions ?? null,
          input.declineReason ?? input.note ?? null,
          dispatchedBloodType ?? null,
          dispatchedUnits ?? null,
          shouldDeduct,
          input.id,
          input.orgId,
        ]
      );

      await client.query(
        `INSERT INTO public.blood_requisition_timeline (
           requisition_id, status, label, actor, actor_user_id, note
         )
         VALUES ($1::uuid, $2, $3, $4, $5::uuid, $6)`,
        [
          input.id,
          input.nextStatus,
          input.timelineLabel,
          input.actorName,
          input.actorUserId ?? null,
          input.note ?? input.declineReason ?? input.releaseInstructions ?? null,
        ]
      );

      const tlRes = await client.query(
        `SELECT *
         FROM public.blood_requisition_timeline
         WHERE requisition_id = $1::uuid
         ORDER BY created_at ASC`,
        [input.id]
      );

      await client.query('COMMIT');
      return {
        ok: true,
        record: mapRequisitionRow(updatedRes.rows[0], tlRes.rows.map(mapTimelineRow)),
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
