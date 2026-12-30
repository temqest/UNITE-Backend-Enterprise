process.env.NODE_ENV = 'test';
process.env.DB_PROVIDER = 'aws_postgres';
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_ANON_KEY;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

require('ts-node/register/transpile-only');

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const { AnalyticsService, resolveDateWindow } = require('../src/services/analytics/analytics.service.ts');
const { RequisitionsService } = require('../src/services/requisitions/requisitions.service.ts');
const {
  CreatePublicRequisitionSchema,
  ListRequisitionsQuerySchema,
  ReferenceCodeParamSchema,
} = require('../src/api/v1/validators/requisitions/requisitions.validator.ts');

function createMockAnalyticsRepo() {
  return {
    async fetchDashboardDataset(query) {
      return {
        events: [
          {
            id: 'evt-1',
            title: 'Naga City Plaza Drive',
            type: 'blood_drive',
            status: 'completed',
            event_date: '2026-12-10',
            actual_collected_bags: 45,
            actual_donors: 50,
            target_units: 40,
            coverage_area_id: 'area-1',
            area_name: 'Naga City',
          },
          {
            id: 'evt-2',
            title: 'Pili Municipal Drive',
            type: 'blood_drive',
            status: 'needs_details',
            event_date: '2026-12-20',
            actual_collected_bags: null,
            actual_donors: null,
            target_units: 30,
            coverage_area_id: 'area-2',
            area_name: 'Pili',
          },
        ],
        monthlyCollections: [
          { month_key: '2026-11', month_label: 'Nov', units: 30, target: 40, completed_events: 1 },
          { month_key: '2026-12', month_label: 'Dec', units: 45, target: 40, completed_events: 1 },
        ],
        inventoryStock: [
          { blood_type: 'O+', quantity: 60, min_threshold: 40 },
          { blood_type: 'O-', quantity: 4, min_threshold: 20 },
          { blood_type: 'A+', quantity: 55, min_threshold: 30 },
          { blood_type: 'A-', quantity: 35, min_threshold: 20 },
          { blood_type: 'B+', quantity: 50, min_threshold: 30 },
          { blood_type: 'B-', quantity: 30, min_threshold: 20 },
          { blood_type: 'AB+', quantity: 25, min_threshold: 15 },
          { blood_type: 'AB-', quantity: 20, min_threshold: 15 },
        ],
        expiringSoon: [
          {
            blood_type: 'A+',
            quantity: 5,
            expiry_date: '2026-12-31',
            days_until_expiry: 1,
            location: 'Main Cold Room A',
          },
        ],
        movementTrend: [
          { month_key: '2026-12', month_label: 'Dec', added: 45, used: 12 },
        ],
        coverageRows: [
          {
            area_id: 'area-1',
            area: 'Naga City',
            target: 50,
            collected: 45,
            completed_events: 1,
            upcoming_events: 0,
          },
          {
            area_id: 'area-2',
            area: 'Pili',
            target: 40,
            collected: 0,
            completed_events: 0,
            upcoming_events: 1,
          },
        ],
        staffRows: [
          {
            staff_id: 'user-1',
            name: 'Dr. Elena Reyes',
            role: 'doctor',
            assigned: 2,
            completed: 1,
            units: 45,
          },
        ],
        filterOptions: {
          coverage_areas: [
            { value: 'area-1', label: 'Naga City' },
            { value: 'area-2', label: 'Pili' },
          ],
          staff: [{ value: 'user-1', label: 'Dr. Elena Reyes' }],
        },
      };
    },
  };
}

function createInMemoryRequisitionRepo() {
  const orgId = '11111111-1111-4111-8111-111111111111';
  const records = [];
  const stock = { 'O+': 10, 'O-': 2 };

  const ALLOWED = {
    pending_review: ['approved_reserved', 'declined'],
    approved_reserved: ['ready_for_release', 'dispatched_fulfilled', 'declined'],
    ready_for_release: ['dispatched_fulfilled', 'declined'],
    dispatched_fulfilled: [],
    declined: [],
  };

  return {
    orgId,
    stock,
    async listPublicFacilities() {
      return [
        {
          id: orgId,
          code: 'PRC-CS01',
          name: 'PRC Camarines Sur Blood Center',
          classification: 'Regional Blood Center',
          city: 'Naga City',
          province: 'Camarines Sur',
          address: 'J. Miranda Ave.',
          coordinates: { lat: 13.6192, lng: 123.1972 },
          hotline: '+63 917 555 0199',
          pickupDesk: 'Window 2',
          operatingHours: '24/7',
          is24Hours: true,
          isPrimaryVault: true,
          supportedComponents: ['Whole Blood', 'PRBC', 'Platelets', 'FFP'],
          baseStock: {
            'O+': { units: stock['O+'], minThreshold: 30 },
            'O-': { units: stock['O-'], minThreshold: 20 },
          },
        },
      ];
    },
    async resolveFacility(facilityId) {
      if (facilityId === orgId || facilityId === 'PRC-CS01') {
        return { id: orgId, code: 'PRC-CS01', name: 'PRC Camarines Sur Blood Center' };
      }
      return null;
    },
    async createRequisition(input) {
      const now = new Date().toISOString();
      const record = {
        id: crypto.randomUUID(),
        orgId: input.orgId,
        referenceCode: input.referenceCode,
        status: input.status,
        urgency: input.urgency,
        requesterCategory: input.requesterCategory,
        source: input.source,
        bloodType: input.bloodType,
        component: input.component,
        unitsRequested: input.unitsRequested,
        dispatchedBloodType: null,
        dispatchedUnits: null,
        inventoryDeducted: false,
        facilityId: input.facilityId,
        facilityName: input.facilityName,
        patientName: input.patientName,
        patientAgeSex: input.patientAgeSex,
        wardOrDepartment: input.wardOrDepartment,
        hospitalOrFacilityName: input.hospitalOrFacilityName,
        clinicalIndication: input.clinicalIndication,
        doctorOrderRef: input.doctorOrderRef,
        attendingPhysician: input.attendingPhysician,
        requesterName: input.requesterName,
        requesterRoleOrRelation: input.requesterRoleOrRelation,
        contactPhone: input.contactPhone,
        contactEmail: input.contactEmail,
        assignedStaffName: input.assignedStaffName,
        paymentMethod: input.paymentMethod,
        paymentStatus: input.paymentStatus,
        processingFeeTotal: input.processingFeeTotal,
        paymentRef: input.paymentRef,
        createdAt: now,
        updatedAt: now,
        timeline: input.initialTimeline.map((t) => ({
          id: crypto.randomUUID(),
          status: t.status,
          label: t.label,
          actor: t.actor,
          note: t.note,
          timestamp: now,
        })),
      };
      records.unshift(record);
      return record;
    },
    async findByReferenceCode(code) {
      return records.find((r) => r.referenceCode.toUpperCase() === code.toUpperCase()) ?? null;
    },
    async listByOrg(filter) {
      const filtered = records.filter((r) => r.orgId === filter.orgId);
      return {
        items: filtered.slice(filter.offset, filter.offset + filter.limit),
        total: filtered.length,
        pendingCount: filtered.filter((r) => r.status === 'pending_review').length,
        activeStatCount: filtered.filter(
          (r) =>
            r.urgency === 'stat' &&
            r.status !== 'dispatched_fulfilled' &&
            r.status !== 'declined'
        ).length,
      };
    },
    async getSummaryCounts(id) {
      const filtered = records.filter((r) => r.orgId === id);
      return {
        pendingCount: filtered.filter((r) => r.status === 'pending_review').length,
        activeStatCount: filtered.filter(
          (r) =>
            r.urgency === 'stat' &&
            r.status !== 'dispatched_fulfilled' &&
            r.status !== 'declined'
        ).length,
      };
    },
    async transitionStatus(input) {
      const rec = records.find((r) => r.id === input.id && r.orgId === input.orgId);
      if (!rec) return { ok: false, code: 'NOT_FOUND', message: 'Not found' };
      if (!(ALLOWED[rec.status] ?? []).includes(input.nextStatus)) {
        return {
          ok: false,
          code: 'INVALID_TRANSITION',
          message: `Cannot transition from ${rec.status} to ${input.nextStatus}`,
        };
      }

      if (input.nextStatus === 'dispatched_fulfilled' && input.deductFromInventory) {
        const bt = input.dispatchedBloodType ?? rec.bloodType;
        const qty = input.dispatchedUnits ?? rec.unitsRequested;
        if ((stock[bt] ?? 0) < qty) {
          return { ok: false, code: 'INSUFFICIENT_STOCK', message: 'Insufficient stock' };
        }
        stock[bt] -= qty;
        rec.inventoryDeducted = true;
        rec.dispatchedBloodType = bt;
        rec.dispatchedUnits = qty;
      }

      rec.status = input.nextStatus;
      rec.updatedAt = new Date().toISOString();
      rec.timeline.push({
        id: crypto.randomUUID(),
        status: input.nextStatus,
        label: input.timelineLabel,
        actor: input.actorName,
        note: input.note,
        timestamp: rec.updatedAt,
      });

      return { ok: true, record: rec };
    },
  };
}

test('AnalyticsService builds complete frontend-aligned AnalyticsDashboardData', async () => {
  const service = new AnalyticsService(createMockAnalyticsRepo());
  const data = await service.getDashboard('11111111-1111-4111-8111-111111111111', {
    date_range: 'last_30_days',
  });

  assert.equal(data.filters.date_range, 'last_30_days');
  assert.equal(data.filter_options.coverage_areas.length, 2);
  assert.equal(data.summary.total_events, 2);
  assert.equal(data.summary.completed_events, 1);
  assert.equal(data.summary.collected_units, 45);
  assert.equal(data.summary.critical_stock_alerts, 1);
  assert.equal(data.summary.average_units_per_event, 45);
  assert.ok(Array.isArray(data.summary.key_findings));
  assert.equal(data.events.total_events, 2);
  assert.equal(data.events.event_completion_quality.missing_post_event_update, 0);
  assert.equal(data.collection.total_collected, 45);
  assert.equal(data.collection.growth_percentage, 50);
  assert.equal(data.inventory.code_red_blood_types[0].blood_type, 'O-');
  assert.equal(data.inventory.code_red_events.length, 1);
  assert.equal(data.staff.staff_activity[0].pending, 1);
  assert.equal(data.coverage.progress_by_area[0].area_id, 'area-1');
});

test('resolveDateWindow handles standard date ranges', () => {
  const monthWindow = resolveDateWindow('this_month');
  assert.ok(monthWindow.fromDate.endsWith('-01'));
  assert.ok(monthWindow.toDate >= monthWindow.fromDate);
});

test('RequisitionsService creates PII-safe public requisitions and enforces state transitions + atomic stock deduction', async () => {
  const repo = createInMemoryRequisitionRepo();
  const service = new RequisitionsService(repo);

  const createdRes = await service.createPublicRequisition({
    urgency: 'stat',
    requesterCategory: 'public',
    bloodType: 'O+',
    component: 'PRBC',
    unitsRequested: 4,
    facilityId: repo.orgId,
    patientName: 'Juan Dela Cruz',
    wardOrDepartment: 'ER Bay 1',
    clinicalIndication: 'Acute blood loss',
    requesterName: 'Maria Dela Cruz',
    contactPhone: '+63 917 000 1111',
    contactEmail: 'maria@example.com',
    paymentMethod: 'gcash',
  });

  assert.equal(createdRes.ok, true);
  assert.equal(createdRes.data.paymentStatus, 'paid_online');
  assert.equal(createdRes.data.processingFeeTotal, 7200);
  assert.equal('contactPhone' in createdRes.data, false);
  assert.equal('contactEmail' in createdRes.data, false);

  const tracked = await service.trackByReferenceCode(createdRes.data.referenceCode);
  assert.ok(tracked);
  assert.equal(tracked.referenceCode, createdRes.data.referenceCode);
  assert.equal('contactPhone' in tracked, false);

  // Invalid transition directly from pending_review -> dispatched_fulfilled
  const invalidTransition = await service.transitionStatus({
    id: createdRes.data.id,
    orgId: repo.orgId,
    actorId: 'staff-1',
    actorName: 'Dr. Reyes',
    input: { nextStatus: 'dispatched_fulfilled', deductFromInventory: true },
  });
  assert.equal(invalidTransition.ok, false);
  assert.equal(invalidTransition.code, 'INVALID_TRANSITION');

  // Approve -> Dispatch with inventory deduction
  const approved = await service.transitionStatus({
    id: createdRes.data.id,
    orgId: repo.orgId,
    actorId: 'staff-1',
    actorName: 'Dr. Reyes',
    input: { nextStatus: 'approved_reserved', storageLocation: 'Cold Room A' },
  });
  assert.equal(approved.ok, true);

  const dispatched = await service.transitionStatus({
    id: createdRes.data.id,
    orgId: repo.orgId,
    actorId: 'staff-1',
    actorName: 'Dr. Reyes',
    input: {
      nextStatus: 'dispatched_fulfilled',
      dispatchedBloodType: 'O+',
      dispatchedUnits: 4,
      deductFromInventory: true,
    },
  });
  assert.equal(dispatched.ok, true);
  assert.equal(repo.stock['O+'], 6);
  assert.equal(dispatched.record.inventoryDeducted, true);

  // Insufficient stock check on O- (only 2 available)
  const staffReq = await service.createStaffRequisition({
    orgId: repo.orgId,
    actorId: 'staff-1',
    actorName: 'Dr. Reyes',
    input: {
      urgency: 'urgent',
      requesterCategory: 'hospital',
      bloodType: 'O-',
      component: 'PRBC',
      unitsRequested: 5,
      facilityId: repo.orgId,
      patientName: 'ICU Case',
      wardOrDepartment: 'ICU',
      clinicalIndication: 'Surgery',
      requesterName: 'RN Santos',
      contactPhone: '+63 917 111 2222',
      initialStatus: 'approved_reserved',
    },
  });
  assert.equal(staffReq.timeline.length, 2);

  const failedDispatch = await service.transitionStatus({
    id: staffReq.id,
    orgId: repo.orgId,
    actorId: 'staff-1',
    actorName: 'Dr. Reyes',
    input: {
      nextStatus: 'dispatched_fulfilled',
      dispatchedBloodType: 'O-',
      dispatchedUnits: 5,
      deductFromInventory: true,
    },
  });
  assert.equal(failedDispatch.ok, false);
  assert.equal(failedDispatch.code, 'INSUFFICIENT_STOCK');
  assert.equal(repo.stock['O-'], 2);
});

test('Requisition Zod validators enforce honeypot, bounds, and reference code format', () => {
  const spamAttempt = CreatePublicRequisitionSchema.safeParse({
    urgency: 'urgent',
    requesterCategory: 'public',
    bloodType: 'O+',
    component: 'PRBC',
    unitsRequested: 2,
    facilityId: 'PRC-CS01',
    patientName: 'Test Patient',
    wardOrDepartment: 'ER',
    clinicalIndication: 'Anemia',
    requesterName: 'Test User',
    contactPhone: '09171234567',
    website: 'http://spam.example.com',
  });
  assert.equal(spamAttempt.success, false);

  const badLimit = ListRequisitionsQuerySchema.safeParse({ limit: 500 });
  assert.equal(badLimit.success, false);

  const badRef = ReferenceCodeParamSchema.safeParse({ referenceCode: 'INVALID-123' });
  assert.equal(badRef.success, false);

  const goodRef = ReferenceCodeParamSchema.safeParse({ referenceCode: 'REQ-2026-4108' });
  assert.equal(goodRef.success, true);
});
