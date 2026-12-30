const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createEventBodySchema,
  eventsListQuerySchema,
  eventResultsBodySchema,
  saveAvailabilityBodySchema,
  uuidParamSchema,
  verifySharedAccessBodySchema,
  publicPlotEventBodySchema,
} = require('../dist/api/v1/validators/events/events.validator');
const { sanitizePublicCalendar } = require('../dist/repositories/aws-postgres/plotting-calendar.pg.repository');
const { canTransitionEventStatus } = require('../dist/services/events/event.types');

test('uuidParamSchema rejects non-UUID and accepts valid UUID', () => {
  assert.equal(uuidParamSchema.safeParse({ id: 'not-a-uuid' }).success, false);
  assert.equal(
    uuidParamSchema.safeParse({ id: '11111111-1111-4111-8111-111111111111' }).success,
    true
  );
});

test('eventsListQuerySchema enforces limit bounds 1..100', () => {
  assert.equal(eventsListQuerySchema.safeParse({ limit: '0' }).success, false);
  assert.equal(eventsListQuerySchema.safeParse({ limit: '101' }).success, false);
  const ok = eventsListQuerySchema.safeParse({ limit: '50', offset: '10', search: 'Naga' });
  assert.equal(ok.success, true);
  assert.equal(ok.data.limit, 50);
  assert.equal(ok.data.offset, 10);
});

test('createEventBodySchema validates time window and coordinate bounds', () => {
  const badTime = createEventBodySchema.safeParse({
    title: 'City Blood Drive',
    type: 'blood_drive',
    event_date: '2026-12-31',
    start_time: '15:00',
    end_time: '09:00',
  });
  assert.equal(badTime.success, false);

  const badCoords = createEventBodySchema.safeParse({
    title: 'City Blood Drive',
    type: 'blood_drive',
    event_date: '2026-12-31',
    latitude: 95,
    longitude: 123.19,
  });
  assert.equal(badCoords.success, false);

  const valid = createEventBodySchema.safeParse({
    title: 'City Blood Drive',
    type: 'blood_drive',
    event_date: '2026-12-31',
    start_time: '08:00',
    end_time: '16:00',
    latitude: 13.6218,
    longitude: 123.1948,
  });
  assert.equal(valid.success, true);
});

test('eventResultsBodySchema enforces wastage <= actual_collected_bags', () => {
  const bad = eventResultsBodySchema.safeParse({
    actual_collected_bags: 10,
    actual_donors: 10,
    wastage_units: 12,
  });
  assert.equal(bad.success, false);

  const ok = eventResultsBodySchema.safeParse({
    actual_collected_bags: 50,
    actual_donors: 48,
    wastage_units: 2,
    mark_as_completed: true,
  });
  assert.equal(ok.success, true);
});

test('saveAvailabilityBodySchema requires slots in slots mode and valid flexible window', () => {
  const emptySlots = saveAvailabilityBodySchema.safeParse({
    days: [{ date: '2026-12-31', availability_mode: 'slots', slots: [] }],
  });
  assert.equal(emptySlots.success, false);

  const badFlex = saveAvailabilityBodySchema.safeParse({
    days: [
      {
        date: '2026-12-31',
        availability_mode: 'flexible',
        flexible_starts_at: '17:00',
        flexible_ends_at: '08:00',
      },
    ],
  });
  assert.equal(badFlex.success, false);

  const goodFlex = saveAvailabilityBodySchema.safeParse({
    days: [
      {
        date: '2026-12-31',
        availability_mode: 'flexible',
        flexible_starts_at: '08:00',
        flexible_ends_at: '17:00',
      },
    ],
  });
  assert.equal(goodFlex.success, true);
});

test('verifySharedAccessBodySchema normalizes access_code to uppercase', () => {
  const parsed = verifySharedAccessBodySchema.safeParse({
    access_code: '  abc123 ',
    full_name: 'Maria Santos',
    geographic_area: { province: 'Camarines Sur' },
  });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.access_code, 'ABC123');
});

test('publicPlotEventBodySchema validates reservation payload', () => {
  const valid = publicPlotEventBodySchema.safeParse({
    title: 'Barangay Blood Drive',
    type: 'blood_drive',
    event_date: '2026-12-31',
    start_time: '08:00',
    end_time: '12:00',
    visitor_name: 'Juan Dela Cruz',
    target_donations: 50,
    email: 'juan@example.com',
  });
  assert.equal(valid.success, true);
});

test('sanitizePublicCalendar strips internal and secret fields', () => {
  const safe = sanitizePublicCalendar({
    id: '11111111-1111-4111-8111-111111111111',
    org_id: '22222222-2222-4222-8222-222222222222',
    title: 'Public Drive Calendar',
    description: 'Open for scheduling',
    allowed_dates: ['2026-12-31'],
    allowed_time_slots: [],
    allowed_event_types: ['blood_drive'],
    max_events_per_date: 2,
    max_events_per_slot: 1,
    access_type: 'organization_link',
    allowed_user_ids: ['33333333-3333-4333-8333-333333333333'],
    allowed_organization_ids: ['44444444-4444-4444-8444-444444444444'],
    share_token: 'secret-token',
    public_access_code: 'SECRET1',
    expires_at: null,
    status: 'active',
    created_by: '55555555-5555-4555-8555-555555555555',
    created_at: '2026-12-30T00:00:00Z',
    updated_at: '2026-12-30T00:00:00Z',
  });

  assert.equal(safe.is_protected, true);
  assert.equal('public_access_code' in safe, false);
  assert.equal('allowed_user_ids' in safe, false);
  assert.equal('allowed_organization_ids' in safe, false);
  assert.equal('created_by' in safe, false);
  assert.equal('org_id' in safe, false);
});

test('canTransitionEventStatus enforces terminal states', () => {
  assert.equal(canTransitionEventStatus('draft', 'published'), true);
  assert.equal(canTransitionEventStatus('plotted', 'scheduled'), true);
  assert.equal(canTransitionEventStatus('completed', 'draft'), false);
  assert.equal(canTransitionEventStatus('cancelled', 'published'), false);
});
