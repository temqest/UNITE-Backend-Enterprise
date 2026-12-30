import { randomBytes } from 'crypto';
import type { PoolClient } from 'pg';
import { getPostgresPool } from '../../lib/postgres/pg.client';

export const BLOOD_TYPES = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'] as const;
export type BloodType = (typeof BLOOD_TYPES)[number];

export interface DonorEmergencyContact {
  name: string;
  relation: string;
  phone: string;
}

export interface DonorNotificationPreferences {
  urgentBloodTypeAppeals: boolean;
  nearbyDriveAlerts: boolean;
  eligibilityReadyReminder: boolean;
  smsChannel: boolean;
  emailChannel: boolean;
}

export interface DonorEligibilityInput {
  ageValid?: boolean;
  age_valid?: boolean;
  weightKg?: number;
  weight_kg?: number;
  lastDonationDate?: string | null;
  last_donation_date?: string | null;
  feelingWell?: boolean;
  feeling_well?: boolean;
  noRecentIllness?: boolean;
  no_recent_illness?: boolean;
  noRecentTattooOrSurgery?: boolean;
  no_recent_tattoo_or_surgery?: boolean;
  advisoryAcknowledged?: boolean;
  advisory_acknowledged?: boolean;
}

export interface DonorProfileResponse {
  user_id: string;
  donor_code: string;
  email: string;
  first_name: string;
  last_name: string;
  blood_type: BloodType | null;
  phone_number: string | null;
  weight_kg: number | null;
  date_of_birth: string | null;
  province: string | null;
  city: string | null;
  last_donation_date: string | null;
  member_since: string;
  emergency_contact: DonorEmergencyContact;
  notification_preferences: DonorNotificationPreferences;
  health_info: Record<string, unknown>;
  total_donations: number;
  total_bags_donated: number;
  updated_at: string;
}

export interface DonorEligibilitySummary {
  is_eligible: boolean;
  last_completed_date: string | null;
  next_eligible_date: string;
  cooldown_days: number;
  days_elapsed: number;
  days_remaining: number;
  progress_percent: number;
}

export interface DonorMilestoneItem {
  key:
    | 'first_time_hero'
    | 'galloner_bronze'
    | 'galloner_silver'
    | 'galloner_gold'
    | 'emergency_responder'
    | 'consistent_donor';
  title: string;
  tier_label: string;
  description: string;
  category: 'galloner' | 'special';
  target_count: number;
  current_count: number;
  unit_label: string;
  unlocked: boolean;
  earned_date: string | null;
}

export interface DonorDonationRecordView {
  id: string;
  event_id: string;
  date: string;
  drive_or_facility: string;
  location: string;
  component: 'Whole Blood' | 'PRBC' | 'Platelets';
  volume_ml: number;
  units: number;
  bags_donated: number;
  status: 'Completed' | 'Deferred' | 'Scheduled';
  raw_status: string;
  certificate_number: string | null;
  certificate_url: string | null;
  hemoglobin_gdl: string | null;
  blood_pressure: string | null;
  phlebotomist: string | null;
  notes: string | null;
  deferral_reason: string | null;
  next_suggested_date: string | null;
  is_emergency_appeal: boolean;
}

export interface DonorRegistrationView {
  id: string;
  event_id: string;
  check_in_code: string | null;
  registered_at: string;
  status: 'confirmed' | 'cancelled';
  eligibility_summary: {
    cleared: boolean;
    advisory_note?: string;
    weight_kg: number | null;
  };
  drive_snapshot: {
    title: string;
    event_date: string;
    start_time: string;
    end_time: string;
    venue_name: string;
    address: string;
    city: string;
    province: string;
    hosting_organization: string;
  };
}

export interface PublicDonorEventItem {
  id: string;
  title: string;
  type: string;
  event_date: string;
  start_time: string;
  end_time: string;
  venue_name: string;
  address: string;
  description: string;
  hosting_organization: string;
  is_public: boolean;
  allow_donor_signup: boolean;
  target_bags: number;
  province: string | null;
  city: string | null;
  spots_left: number | null;
  latitude: number | null;
  longitude: number | null;
  map_location_label: string | null;
  map_address: string | null;
  priority_blood_types: BloodType[];
  distance_km: number | null;
}

export interface DonorDashboardResponse {
  welcome: {
    first_name: string;
    total_donations: number;
    total_bags_donated: number;
    total_volume_ml: number;
    lives_impact: number;
  };
  profile: DonorProfileResponse;
  eligibility: DonorEligibilitySummary;
  my_events: {
    upcoming: DonorRegistrationView[];
    past: DonorDonationRecordView[];
  };
  donation_history: DonorDonationRecordView[];
  milestones: DonorMilestoneItem[];
  achievements: Array<{
    key: string;
    title: string;
    unlocked: boolean;
    description: string;
  }>;
}

export interface DonorServiceResult<T> {
  data: T | null;
  error: {
    code: string;
    message: string;
    statusCode?: number;
  } | null;
}

const WHOLE_BLOOD_COOLDOWN_DAYS = 90;

const DEFAULT_NOTIFICATION_PREFS: DonorNotificationPreferences = {
  urgentBloodTypeAppeals: true,
  nearbyDriveAlerts: true,
  eligibilityReadyReminder: true,
  smsChannel: false,
  emailChannel: true,
};

function generateCheckInCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return `UNITE-${out.slice(0, 4)}-${out.slice(4, 8)}`;
}

function buildDonorCode(userId: string, createdAt?: string | Date | null): string {
  const parsed = createdAt ? new Date(createdAt) : new Date();
  const year = Number.isNaN(parsed.getTime()) ? new Date().getUTCFullYear() : parsed.getUTCFullYear();
  const suffix = userId.replace(/-/g, '').slice(0, 6).toUpperCase();
  return `UNT-DNR-${year}-${suffix}`;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function normalizeDateIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }
  return null;
}

function normalizeTimeStr(value: unknown): string {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim().slice(0, 5);
  }
  return '';
}

function normalizeEmergencyContact(raw: unknown): DonorEmergencyContact {
  const obj = asRecord(raw);
  return {
    name: asString(obj.name) ?? '',
    relation: asString(obj.relation) ?? '',
    phone: asString(obj.phone) ?? '',
  };
}

function normalizeNotificationPrefs(raw: unknown): DonorNotificationPreferences {
  const obj = asRecord(raw);
  return {
    urgentBloodTypeAppeals:
      typeof obj.urgentBloodTypeAppeals === 'boolean'
        ? obj.urgentBloodTypeAppeals
        : typeof obj.urgent_blood_type_appeals === 'boolean'
          ? obj.urgent_blood_type_appeals
          : DEFAULT_NOTIFICATION_PREFS.urgentBloodTypeAppeals,
    nearbyDriveAlerts:
      typeof obj.nearbyDriveAlerts === 'boolean'
        ? obj.nearbyDriveAlerts
        : typeof obj.nearby_drive_alerts === 'boolean'
          ? obj.nearby_drive_alerts
          : DEFAULT_NOTIFICATION_PREFS.nearbyDriveAlerts,
    eligibilityReadyReminder:
      typeof obj.eligibilityReadyReminder === 'boolean'
        ? obj.eligibilityReadyReminder
        : typeof obj.eligibility_ready_reminder === 'boolean'
          ? obj.eligibility_ready_reminder
          : DEFAULT_NOTIFICATION_PREFS.eligibilityReadyReminder,
    smsChannel:
      typeof obj.smsChannel === 'boolean'
        ? obj.smsChannel
        : typeof obj.sms_channel === 'boolean'
          ? obj.sms_channel
          : DEFAULT_NOTIFICATION_PREFS.smsChannel,
    emailChannel:
      typeof obj.emailChannel === 'boolean'
        ? obj.emailChannel
        : typeof obj.email_channel === 'boolean'
          ? obj.email_channel
          : DEFAULT_NOTIFICATION_PREFS.emailChannel,
  };
}

function computeEligibilitySummary(
  lastDonationDate: string | null,
  completedDates: string[]
): DonorEligibilitySummary {
  const todayIso = new Date().toISOString().slice(0, 10);
  const latestFromHistory = [...completedDates].sort((a, b) => b.localeCompare(a))[0] ?? null;
  const effectiveLast = lastDonationDate || latestFromHistory;

  if (!effectiveLast) {
    return {
      is_eligible: true,
      last_completed_date: null,
      next_eligible_date: todayIso,
      cooldown_days: WHOLE_BLOOD_COOLDOWN_DAYS,
      days_elapsed: WHOLE_BLOOD_COOLDOWN_DAYS,
      days_remaining: 0,
      progress_percent: 100,
    };
  }

  const lastMs = Date.parse(`${effectiveLast}T00:00:00Z`);
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  if (!Number.isFinite(lastMs) || !Number.isFinite(todayMs)) {
    return {
      is_eligible: true,
      last_completed_date: effectiveLast,
      next_eligible_date: todayIso,
      cooldown_days: WHOLE_BLOOD_COOLDOWN_DAYS,
      days_elapsed: WHOLE_BLOOD_COOLDOWN_DAYS,
      days_remaining: 0,
      progress_percent: 100,
    };
  }

  const daysElapsed = Math.max(0, Math.floor((todayMs - lastMs) / 86_400_000));
  const daysRemaining = Math.max(0, WHOLE_BLOOD_COOLDOWN_DAYS - daysElapsed);
  const isEligible = daysRemaining === 0;
  const nextDate = new Date(lastMs + WHOLE_BLOOD_COOLDOWN_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);

  return {
    is_eligible: isEligible,
    last_completed_date: effectiveLast,
    next_eligible_date: isEligible ? todayIso : nextDate,
    cooldown_days: WHOLE_BLOOD_COOLDOWN_DAYS,
    days_elapsed: daysElapsed,
    days_remaining: daysRemaining,
    progress_percent: Math.min(
      100,
      Math.max(0, Math.round((daysElapsed / WHOLE_BLOOD_COOLDOWN_DAYS) * 100))
    ),
  };
}

function computeMilestones(donations: DonorDonationRecordView[]): DonorMilestoneItem[] {
  const completed = donations
    .filter((d) => d.status === 'Completed')
    .sort((a, b) => a.date.localeCompare(b.date));

  const totalUnits = completed.reduce((sum, d) => sum + Math.max(1, d.units), 0);
  const emergencyCount = completed.filter((d) => d.is_emergency_appeal).length;

  let streak = completed.length > 0 ? 1 : 0;
  let maxStreak = streak;
  for (let i = 1; i < completed.length; i += 1) {
    const prevMs = Date.parse(`${completed[i - 1].date}T00:00:00Z`);
    const currMs = Date.parse(`${completed[i].date}T00:00:00Z`);
    if (Number.isFinite(prevMs) && Number.isFinite(currMs)) {
      const gapDays = Math.abs((currMs - prevMs) / 86_400_000);
      if (gapDays <= 150) {
        streak += 1;
        maxStreak = Math.max(maxStreak, streak);
      } else {
        streak = 1;
      }
    }
  }

  const earnedAtUnit = (threshold: number): string | null => {
    let running = 0;
    for (const item of completed) {
      running += Math.max(1, item.units);
      if (running >= threshold) return item.date;
    }
    return null;
  };

  const firstEmergencyDate = completed.find((d) => d.is_emergency_appeal)?.date ?? null;

  return [
    {
      key: 'first_time_hero',
      title: 'First-Time Hero',
      tier_label: 'Tier 1 · 1 Unit',
      description: 'Completed your first verified voluntary blood donation on UNITE.',
      category: 'galloner',
      target_count: 1,
      current_count: Math.min(totalUnits, 1),
      unit_label: 'unit',
      unlocked: totalUnits >= 1,
      earned_date: earnedAtUnit(1),
    },
    {
      key: 'galloner_bronze',
      title: 'Galloner Bronze',
      tier_label: 'Tier 2 · 4 Units',
      description: 'Donated 4 blood units (half-gallon equivalent), impacting up to 12 lives.',
      category: 'galloner',
      target_count: 4,
      current_count: Math.min(totalUnits, 4),
      unit_label: 'units',
      unlocked: totalUnits >= 4,
      earned_date: earnedAtUnit(4),
    },
    {
      key: 'galloner_silver',
      title: 'Galloner Silver',
      tier_label: 'Tier 3 · 8 Units',
      description: 'Reached 8 cumulative blood units (1 full gallon) across regional drives.',
      category: 'galloner',
      target_count: 8,
      current_count: Math.min(totalUnits, 8),
      unit_label: 'units',
      unlocked: totalUnits >= 8,
      earned_date: earnedAtUnit(8),
    },
    {
      key: 'galloner_gold',
      title: 'Galloner Gold',
      tier_label: 'Tier 4 · 12+ Units',
      description: 'Sustained regional leadership with 12 or more verified blood units donated.',
      category: 'galloner',
      target_count: 12,
      current_count: Math.min(totalUnits, 12),
      unit_label: 'units',
      unlocked: totalUnits >= 12,
      earned_date: earnedAtUnit(12),
    },
    {
      key: 'emergency_responder',
      title: 'Emergency Responder',
      tier_label: 'Special · Urgent Appeal',
      description: 'Stepped forward during a critical blood-type appeal or emergency drive.',
      category: 'special',
      target_count: 1,
      current_count: Math.min(emergencyCount, 1),
      unit_label: 'appeal',
      unlocked: emergencyCount >= 1,
      earned_date: firstEmergencyDate,
    },
    {
      key: 'consistent_donor',
      title: 'Consistent Donor',
      tier_label: 'Special · 3x Streak',
      description: 'Maintained 3 consecutive donations on a regular quarterly cadence.',
      category: 'special',
      target_count: 3,
      current_count: Math.min(maxStreak, 3),
      unit_label: 'streak',
      unlocked: maxStreak >= 3,
      earned_date: maxStreak >= 3 ? (completed[completed.length - 1]?.date ?? null) : null,
    },
  ];
}

function buildEligibilitySnapshot(
  input: DonorEligibilityInput | undefined,
  eventDateIso: string
): Record<string, unknown> | null {
  if (!input) return null;

  const ageValid = input.ageValid ?? input.age_valid ?? true;
  const weightKg = input.weightKg ?? input.weight_kg ?? null;
  const lastDonationDate = input.lastDonationDate ?? input.last_donation_date ?? null;
  const feelingWell = input.feelingWell ?? input.feeling_well ?? true;
  const noRecentIllness = input.noRecentIllness ?? input.no_recent_illness ?? true;
  const noRecentTattooOrSurgery =
    input.noRecentTattooOrSurgery ?? input.no_recent_tattoo_or_surgery ?? true;
  const advisoryAcknowledged =
    input.advisoryAcknowledged ?? input.advisory_acknowledged ?? false;

  const advisories: string[] = [];
  if (!ageValid) {
    advisories.push('Age outside standard 18-65 voluntary donor range.');
  }
  if (typeof weightKg === 'number' && weightKg < 50) {
    advisories.push('Body weight below 50 kg whole-blood minimum.');
  }
  if (lastDonationDate && eventDateIso) {
    const lastMs = Date.parse(`${lastDonationDate}T00:00:00Z`);
    const eventMs = Date.parse(`${eventDateIso}T00:00:00Z`);
    if (Number.isFinite(lastMs) && Number.isFinite(eventMs)) {
      const daysDiff = Math.floor((eventMs - lastMs) / 86_400_000);
      if (daysDiff < WHOLE_BLOOD_COOLDOWN_DAYS) {
        advisories.push(
          `Within 90-day whole-blood recovery interval (${Math.max(0, WHOLE_BLOOD_COOLDOWN_DAYS - daysDiff)} days remaining).`
        );
      }
    }
  }
  if (!feelingWell || !noRecentIllness) {
    advisories.push('Recent illness or fatigue reported; requires on-site screening.');
  }
  if (!noRecentTattooOrSurgery) {
    advisories.push('Recent tattoo, piercing, or surgery requires medical officer clearance.');
  }

  const cleared = advisories.length === 0;
  return {
    age_valid: ageValid,
    weight_kg: weightKg,
    last_donation_date: lastDonationDate,
    feeling_well: feelingWell,
    no_recent_illness: noRecentIllness,
    no_recent_tattoo_or_surgery: noRecentTattooOrSurgery,
    advisory_acknowledged: cleared ? false : advisoryAcknowledged,
    cleared,
    advisory_note: advisories.length > 0 ? advisories.join(' ') : undefined,
    checked_at: new Date().toISOString(),
  };
}

function mapComponent(raw: unknown): 'Whole Blood' | 'PRBC' | 'Platelets' {
  const s = asString(raw)?.toLowerCase() ?? '';
  if (s.includes('platelet')) return 'Platelets';
  if (s.includes('prbc') || s.includes('packed')) return 'PRBC';
  return 'Whole Blood';
}

function mapParticipantToDonation(row: Record<string, unknown>): DonorDonationRecordView {
  const snap = asRecord(row.eligibility_snapshot);
  const clinical = asRecord(snap.clinical ?? snap);
  const rawStatus = String(row.status ?? 'applied');
  const eventDate = normalizeDateIso(row.donated_at ?? row.event_date) ?? '';

  const status: 'Completed' | 'Deferred' | 'Scheduled' =
    rawStatus === 'donated' || rawStatus === 'participated'
      ? 'Completed'
      : rawStatus === 'deferred' || rawStatus === 'no_show'
        ? 'Deferred'
        : 'Scheduled';

  const rowBags = asNumber(row.bags_donated);
  const bagsDonated = Math.max(
    0,
    Math.round(rowBags && rowBags > 0 ? rowBags : (asNumber(clinical.bags_donated) ?? (status === 'Completed' ? 1 : 0)))
  );
  const component = mapComponent(row.component ?? clinical.component);
  const defaultVolume = component === 'Platelets' ? 250 : component === 'PRBC' ? 300 : 450;
  const rowVolume = asNumber(row.volume_ml);
  const volumeMl =
    status === 'Completed'
      ? Math.max(0, Math.round(rowVolume && rowVolume > 0 ? rowVolume : (asNumber(clinical.volume_ml) ?? defaultVolume)))
      : 0;
  const city = asString(row.coverage_area_municipality) ?? asString(asRecord(row.extra_data).city) ?? '';
  const venue = asString(row.map_location_label) ?? asString(row.address) ?? '';

  return {
    id: String(row.id),
    event_id: String(row.event_id),
    date: eventDate,
    drive_or_facility: asString(row.title) ?? 'UNITE Blood Drive',
    location: [venue, city].filter(Boolean).join(', ') || 'Bicol Region',
    component,
    volume_ml: volumeMl,
    units: status === 'Completed' ? Math.max(1, bagsDonated) : 0,
    bags_donated: bagsDonated,
    status,
    raw_status: rawStatus,
    certificate_number:
      status === 'Completed'
        ? (asString(row.certificate_number) ?? asString(clinical.certificate_number) ?? asString(row.check_in_code))
        : (asString(row.certificate_number) ?? asString(row.check_in_code) ?? null),
    certificate_url: asString(row.certificate_url) ?? asString(clinical.certificate_url),
    hemoglobin_gdl: asString(row.hemoglobin_gdl) ?? asString(clinical.hemoglobin_gdl),
    blood_pressure: asString(row.blood_pressure) ?? asString(clinical.blood_pressure),
    phlebotomist: asString(row.phlebotomist) ?? asString(clinical.phlebotomist),
    notes: asString(row.notes) ?? asString(snap.advisory_note),
    deferral_reason: asString(row.deferral_reason) ?? asString(clinical.deferral_reason),
    next_suggested_date: normalizeDateIso(row.next_suggested_date ?? clinical.next_suggested_date),
    is_emergency_appeal: row.is_emergency_appeal === true || clinical.is_emergency_appeal === true,
  };
}

function mapParticipantToRegistration(row: Record<string, unknown>): DonorRegistrationView {
  const extra = asRecord(row.extra_data);
  const snap = asRecord(row.eligibility_snapshot);
  const venueName =
    asString(row.map_location_label) ??
    asString(extra.venue_name) ??
    asString(row.address) ??
    'Designated Blood Drive Venue';

  return {
    id: String(row.id),
    event_id: String(row.event_id),
    check_in_code: asString(row.check_in_code),
    registered_at:
      row.confirmed_at instanceof Date
        ? row.confirmed_at.toISOString()
        : asString(row.confirmed_at) ??
          (row.applied_at instanceof Date
            ? row.applied_at.toISOString()
            : asString(row.applied_at) ?? new Date().toISOString()),
    status: String(row.status) === 'cancelled' ? 'cancelled' : 'confirmed',
    eligibility_summary: {
      cleared: snap.cleared !== false,
      advisory_note: asString(snap.advisory_note) ?? undefined,
      weight_kg: asNumber(snap.weight_kg),
    },
    drive_snapshot: {
      title: asString(row.title) ?? 'Untitled Blood Drive',
      event_date: normalizeDateIso(row.event_date) ?? '',
      start_time: normalizeTimeStr(row.start_time),
      end_time: normalizeTimeStr(row.end_time),
      venue_name: venueName,
      address: asString(row.address) ?? '',
      city:
        asString(row.coverage_area_municipality) ??
        asString(extra.city) ??
        asString(extra.municipality) ??
        '',
      province:
        asString(row.coverage_area_province) ??
        asString(extra.province) ??
        '',
      hosting_organization:
        asString(row.hosting_organization) ??
        asString(extra.hosting_organization) ??
        'UNITE Partner Blood Center',
    },
  };
}

function mapProfileRow(userRow: Record<string, unknown>, profileRow: Record<string, unknown> | null): DonorProfileResponse {
  const userId = String(userRow.id);
  const healthInfo = asRecord(profileRow?.health_info);
  const createdAtRaw = profileRow?.created_at ?? userRow.created_at;
  const updatedAtRaw = profileRow?.updated_at ?? userRow.updated_at ?? createdAtRaw;
  const bloodTypeRaw = asString(profileRow?.blood_type)?.toUpperCase();
  const bloodType =
    bloodTypeRaw && (BLOOD_TYPES as readonly string[]).includes(bloodTypeRaw)
      ? (bloodTypeRaw as BloodType)
      : null;

  return {
    user_id: userId,
    donor_code:
      asString(profileRow?.donor_code) ??
      asString(healthInfo.donor_code) ??
      buildDonorCode(userId, createdAtRaw as string | Date | null),
    email: String(userRow.email ?? ''),
    first_name: asString(userRow.first_name) ?? '',
    last_name: asString(userRow.last_name) ?? '',
    blood_type: bloodType,
    phone_number: asString(profileRow?.phone_number),
    weight_kg: asNumber(profileRow?.weight_kg) ?? asNumber(healthInfo.weight_kg),
    date_of_birth: normalizeDateIso(profileRow?.date_of_birth ?? healthInfo.date_of_birth),
    province: asString(profileRow?.province),
    city: asString(profileRow?.city),
    last_donation_date: normalizeDateIso(profileRow?.last_donation_date ?? healthInfo.last_donation_date),
    member_since: normalizeDateIso(createdAtRaw) ?? new Date().toISOString().slice(0, 10),
    emergency_contact: normalizeEmergencyContact(
      Object.keys(asRecord(profileRow?.emergency_contact)).length > 0
        ? profileRow?.emergency_contact
        : healthInfo.emergency_contact
    ),
    notification_preferences: normalizeNotificationPrefs(
      Object.keys(asRecord(profileRow?.notification_preferences)).length > 0
        ? profileRow?.notification_preferences
        : healthInfo.notification_preferences
    ),
    health_info: healthInfo,
    total_donations: Math.max(0, Math.round(asNumber(profileRow?.total_donations) ?? 0)),
    total_bags_donated: Math.max(0, Math.round(asNumber(profileRow?.total_bags_donated) ?? 0)),
    updated_at:
      updatedAtRaw instanceof Date
        ? updatedAtRaw.toISOString()
        : asString(updatedAtRaw) ?? new Date().toISOString(),
  };
}

export class PostgresDonorRepository {
  private async ensureDonorEnabled(
    userId: string,
    client?: PoolClient
  ): Promise<DonorServiceResult<Record<string, unknown>>> {
    const db = client ?? getPostgresPool();
    const res = await db.query(
      `SELECT u.id, u.email, u.first_name, u.last_name, u.role, u.is_active, u.created_at, u.updated_at,
              dp.user_id AS donor_profile_user_id
       FROM public.users u
       LEFT JOIN public.donor_profiles dp ON dp.user_id = u.id
       WHERE u.id = $1
       LIMIT 1`,
      [userId]
    );

    const row = res.rows[0];
    if (!row) {
      return {
        data: null,
        error: { code: 'DONOR_NOT_FOUND', message: 'Donor account was not found.', statusCode: 404 },
      };
    }

    const roleType = String(asRecord(row.role).type ?? '').toLowerCase();
    const isDonor = roleType === 'donor' || Boolean(row.donor_profile_user_id);
    if (!isDonor) {
      return {
        data: null,
        error: {
          code: 'DONOR_ACCESS_REQUIRED',
          message: 'Donor account setup is required for this view.',
          statusCode: 403,
        },
      };
    }

    return { data: row, error: null };
  }

  async activateAccount(input: {
    user_id: string;
    first_name?: string;
    last_name?: string;
    blood_type?: BloodType;
    phone_number?: string;
    province?: string;
    city?: string;
  }): Promise<DonorServiceResult<{ activated: boolean }>> {
    const pool = getPostgresPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const userCheck = await client.query(
        `SELECT id, created_at FROM public.users WHERE id = $1 LIMIT 1`,
        [input.user_id]
      );
      if (userCheck.rows.length === 0) {
        await client.query('ROLLBACK');
        return {
          data: null,
          error: { code: 'DONOR_NOT_FOUND', message: 'User account was not found.', statusCode: 404 },
        };
      }

      if (input.first_name || input.last_name) {
        await client.query(
          `UPDATE public.users
           SET first_name = COALESCE($2, first_name),
               last_name = COALESCE($3, last_name),
               updated_at = now()
           WHERE id = $1`,
          [input.user_id, input.first_name ?? null, input.last_name ?? null]
        );
      }

      const donorCode = buildDonorCode(input.user_id, userCheck.rows[0].created_at);
      await client.query(
        `INSERT INTO public.donor_profiles (
           user_id, donor_code, blood_type, phone_number, province, city,
           emergency_contact, notification_preferences, health_info
         ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, '{}'::jsonb)
         ON CONFLICT (user_id) DO UPDATE SET
           donor_code = COALESCE(public.donor_profiles.donor_code, EXCLUDED.donor_code),
           blood_type = COALESCE(EXCLUDED.blood_type, public.donor_profiles.blood_type),
           phone_number = COALESCE(EXCLUDED.phone_number, public.donor_profiles.phone_number),
           province = COALESCE(EXCLUDED.province, public.donor_profiles.province),
           city = COALESCE(EXCLUDED.city, public.donor_profiles.city),
           updated_at = now()`,
        [
          input.user_id,
          donorCode,
          input.blood_type ?? null,
          input.phone_number ?? null,
          input.province ?? null,
          input.city ?? null,
          JSON.stringify({ name: '', relation: '', phone: '' }),
          JSON.stringify(DEFAULT_NOTIFICATION_PREFS),
        ]
      );

      await client.query('COMMIT');
      return { data: { activated: true }, error: null };
    } catch {
      await client.query('ROLLBACK');
      return {
        data: null,
        error: {
          code: 'DONOR_ACTIVATION_FAILED',
          message: 'Failed to activate donor profile.',
          statusCode: 500,
        },
      };
    } finally {
      client.release();
    }
  }

  async getDashboard(userId: string): Promise<DonorServiceResult<DonorDashboardResponse>> {
    const pool = getPostgresPool();
    const donorCheck = await this.ensureDonorEnabled(userId);
    if (donorCheck.error || !donorCheck.data) {
      return { data: null, error: donorCheck.error };
    }

    const [profileRes, participantsRes] = await Promise.all([
      pool.query(
        `SELECT user_id, donor_code, blood_type, phone_number, province, city,
                weight_kg, date_of_birth, last_donation_date, emergency_contact,
                notification_preferences, health_info, total_donations,
                total_bags_donated, created_at, updated_at
         FROM public.donor_profiles
         WHERE user_id = $1
         LIMIT 1`,
        [userId]
      ),
      pool.query(
        `SELECT ep.id, ep.event_id, ep.status, ep.check_in_code, ep.eligibility_snapshot,
                ep.notes, ep.applied_at, ep.confirmed_at, ep.participated_at, ep.donated_at,
                ep.cancelled_at, ep.bags_donated, ep.component, ep.volume_ml,
                ep.certificate_number, ep.certificate_url, ep.hemoglobin_gdl,
                ep.blood_pressure, ep.phlebotomist, ep.deferral_reason,
                ep.next_suggested_date, ep.is_emergency_appeal,
                e.title, e.event_date, e.start_time, e.end_time, e.address,
                e.hosting_organization, e.map_location_label, e.coverage_area_province,
                e.coverage_area_municipality, e.extra_data
         FROM public.event_participants ep
         INNER JOIN public.events e ON e.id = ep.event_id
         WHERE ep.participant_type = 'donor'
           AND ep.participant_donor_id = $1
         ORDER BY e.event_date DESC, ep.applied_at DESC`,
        [userId]
      ),
    ]);

    const profileRow = profileRes.rows[0] ?? null;
    const rows = participantsRes.rows as Array<Record<string, unknown>>;

    const upcomingRegistrations = rows
      .filter((r) => r.status === 'applied' || r.status === 'confirmed')
      .map(mapParticipantToRegistration)
      .sort((a, b) => a.drive_snapshot.event_date.localeCompare(b.drive_snapshot.event_date));

    const donationHistory = rows
      .filter((r) => r.status !== 'cancelled' && r.status !== 'applied' && r.status !== 'confirmed')
      .map(mapParticipantToDonation)
      .sort((a, b) => b.date.localeCompare(a.date));

    const completedDonations = donationHistory.filter((d) => d.status === 'Completed');
    const computedUnits = completedDonations.reduce((sum, d) => sum + Math.max(1, d.units), 0);
    const totalVolumeMl = completedDonations.reduce((sum, d) => sum + Math.max(0, d.volume_ml), 0);

    const profile = mapProfileRow(donorCheck.data, profileRow);
    const totalDonations = Math.max(profile.total_donations, completedDonations.length);
    const totalBags = Math.max(profile.total_bags_donated, computedUnits);
    profile.total_donations = totalDonations;
    profile.total_bags_donated = totalBags;

    const eligibility = computeEligibilitySummary(
      profile.last_donation_date,
      completedDonations.map((d) => d.date).filter(Boolean)
    );
    if (!profile.last_donation_date && eligibility.last_completed_date) {
      profile.last_donation_date = eligibility.last_completed_date;
    }

    const milestones = computeMilestones(donationHistory);

    return {
      data: {
        welcome: {
          first_name: profile.first_name || 'Donor',
          total_donations: totalDonations,
          total_bags_donated: totalBags,
          total_volume_ml: totalVolumeMl,
          lives_impact: totalBags * 3,
        },
        profile,
        eligibility,
        my_events: {
          upcoming: upcomingRegistrations,
          past: donationHistory,
        },
        donation_history: donationHistory,
        milestones,
        achievements: milestones.map((m) => ({
          key: m.key,
          title: m.title,
          unlocked: m.unlocked,
          description: m.description,
        })),
      },
      error: null,
    };
  }

  async getProfile(userId: string): Promise<DonorServiceResult<DonorProfileResponse>> {
    const pool = getPostgresPool();
    const donorCheck = await this.ensureDonorEnabled(userId);
    if (donorCheck.error || !donorCheck.data) {
      return { data: null, error: donorCheck.error };
    }

    const profileRes = await pool.query(
      `SELECT user_id, donor_code, blood_type, phone_number, province, city,
              weight_kg, date_of_birth, last_donation_date, emergency_contact,
              notification_preferences, health_info, total_donations,
              total_bags_donated, created_at, updated_at
       FROM public.donor_profiles
       WHERE user_id = $1
       LIMIT 1`,
      [userId]
    );

    return {
      data: mapProfileRow(donorCheck.data, profileRes.rows[0] ?? null),
      error: null,
    };
  }

  async updateProfile(
    userId: string,
    input: {
      first_name?: string;
      last_name?: string;
      phone_number?: string;
      blood_type?: BloodType;
      province?: string;
      city?: string;
      weight_kg?: number;
      date_of_birth?: string | null;
      last_donation_date?: string | null;
      emergency_contact?: Partial<DonorEmergencyContact>;
      notification_preferences?: Partial<DonorNotificationPreferences>;
      health_info?: Record<string, unknown>;
    }
  ): Promise<DonorServiceResult<DonorProfileResponse>> {
    const pool = getPostgresPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const donorCheck = await this.ensureDonorEnabled(userId, client);
      if (donorCheck.error || !donorCheck.data) {
        await client.query('ROLLBACK');
        return { data: null, error: donorCheck.error };
      }

      if (input.first_name !== undefined || input.last_name !== undefined) {
        await client.query(
          `UPDATE public.users
           SET first_name = COALESCE($2, first_name),
               last_name = COALESCE($3, last_name),
               updated_at = now()
           WHERE id = $1`,
          [userId, input.first_name ?? null, input.last_name ?? null]
        );
      }

      const existingProfileRes = await client.query(
        `SELECT donor_code, blood_type, phone_number, province, city,
                weight_kg, date_of_birth, last_donation_date, emergency_contact,
                notification_preferences, health_info
         FROM public.donor_profiles
         WHERE user_id = $1
         LIMIT 1`,
        [userId]
      );
      const existing = existingProfileRes.rows[0] ?? null;
      const existingHealth = asRecord(existing?.health_info);
      const incomingHealth = asRecord(input.health_info);

      const donorCode =
        asString(existing?.donor_code) ??
        asString(existingHealth.donor_code) ??
        buildDonorCode(userId, donorCheck.data.created_at as string | Date | null);

      const weightKg =
        input.weight_kg !== undefined
          ? Math.round(input.weight_kg)
          : (asNumber(existing?.weight_kg) ?? asNumber(existingHealth.weight_kg));
      const dateOfBirth =
        input.date_of_birth !== undefined
          ? input.date_of_birth
          : normalizeDateIso(existing?.date_of_birth ?? existingHealth.date_of_birth);
      const lastDonationDate =
        input.last_donation_date !== undefined
          ? input.last_donation_date
          : normalizeDateIso(existing?.last_donation_date ?? existingHealth.last_donation_date);

      const currentEc = normalizeEmergencyContact(
        Object.keys(asRecord(existing?.emergency_contact)).length > 0
          ? existing?.emergency_contact
          : existingHealth.emergency_contact
      );
      const emergencyContact: DonorEmergencyContact =
        input.emergency_contact !== undefined
          ? {
              name: input.emergency_contact.name ?? currentEc.name,
              relation: input.emergency_contact.relation ?? currentEc.relation,
              phone: input.emergency_contact.phone ?? currentEc.phone,
            }
          : currentEc;

      const currentPrefs = normalizeNotificationPrefs(
        Object.keys(asRecord(existing?.notification_preferences)).length > 0
          ? existing?.notification_preferences
          : existingHealth.notification_preferences
      );
      const notificationPrefs: DonorNotificationPreferences =
        input.notification_preferences !== undefined
          ? { ...currentPrefs, ...input.notification_preferences }
          : currentPrefs;

      const mergedHealth: Record<string, unknown> = {
        ...existingHealth,
        ...incomingHealth,
      };

      await client.query(
        `INSERT INTO public.donor_profiles (
           user_id, donor_code, blood_type, phone_number, province, city,
           weight_kg, date_of_birth, last_donation_date, emergency_contact,
           notification_preferences, health_info
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9::date, $10::jsonb, $11::jsonb, $12::jsonb)
         ON CONFLICT (user_id) DO UPDATE SET
           donor_code = COALESCE(public.donor_profiles.donor_code, EXCLUDED.donor_code),
           blood_type = COALESCE($3, public.donor_profiles.blood_type),
           phone_number = COALESCE($4, public.donor_profiles.phone_number),
           province = COALESCE($5, public.donor_profiles.province),
           city = COALESCE($6, public.donor_profiles.city),
           weight_kg = $7,
           date_of_birth = $8::date,
           last_donation_date = $9::date,
           emergency_contact = $10::jsonb,
           notification_preferences = $11::jsonb,
           health_info = $12::jsonb,
           updated_at = now()`,
        [
          userId,
          donorCode,
          input.blood_type ?? null,
          input.phone_number ?? null,
          input.province ?? null,
          input.city ?? null,
          weightKg,
          dateOfBirth,
          lastDonationDate,
          JSON.stringify(emergencyContact),
          JSON.stringify(notificationPrefs),
          JSON.stringify(mergedHealth),
        ]
      );

      await client.query('COMMIT');
      return this.getProfile(userId);
    } catch {
      await client.query('ROLLBACK');
      return {
        data: null,
        error: {
          code: 'DONOR_PROFILE_UPDATE_FAILED',
          message: 'Failed to update donor profile.',
          statusCode: 500,
        },
      };
    } finally {
      client.release();
    }
  }

  async listPublicEvents(params: {
    search?: string;
    from_date?: string;
    to_date?: string;
    type?: string;
    province?: string;
    city?: string;
    availability?: 'all' | 'open' | 'limited';
    sort?: 'nearest' | 'soonest' | 'slots';
    lat?: number;
    lng?: number;
    limit?: number;
    offset?: number;
  }): Promise<
    DonorServiceResult<{
      items: PublicDonorEventItem[];
      pagination: { total: number; limit: number; offset: number; has_more: boolean };
    }>
  > {
    const pool = getPostgresPool();
    const limit = Math.min(Math.max(params.limit ?? 50, 1), 200);
    const offset = Math.max(params.offset ?? 0, 0);
    const effectiveFromDate = params.from_date ?? new Date().toISOString().slice(0, 10);
    const hasCoords =
      typeof params.lat === 'number' &&
      Number.isFinite(params.lat) &&
      typeof params.lng === 'number' &&
      Number.isFinite(params.lng);

    const values: unknown[] = [effectiveFromDate];
    const pushVal = (v: unknown): string => {
      values.push(v);
      return `$${values.length}`;
    };

    const conditions: string[] = [
      `e.status = 'published'`,
      `e.setup_status = 'complete'`,
      `(e.is_public = true OR e.visibility = 'public' OR lower(coalesce(e.extra_data->>'allow_donor_signup', 'false')) = 'true')`,
      `e.event_date >= $1::date`,
    ];

    if (params.to_date) {
      conditions.push(`e.event_date <= ${pushVal(params.to_date)}::date`);
    }
    if (params.type) {
      conditions.push(`e.type = ${pushVal(params.type)}`);
    }
    if (params.province) {
      const p = pushVal(params.province.trim().toLowerCase());
      conditions.push(
        `lower(coalesce(nullif(e.coverage_area_province, ''), e.extra_data->>'province', '')) = ${p}`
      );
    }
    if (params.city) {
      const p = pushVal(params.city.trim().toLowerCase());
      conditions.push(
        `lower(coalesce(nullif(e.coverage_area_municipality, ''), e.extra_data->>'city', e.extra_data->>'municipality', e.extra_data->>'location', '')) = ${p}`
      );
    }
    if (params.search && params.search.trim().length > 0) {
      const p = pushVal(`%${params.search.trim().toLowerCase()}%`);
      conditions.push(
        `(lower(coalesce(e.title,'')) LIKE ${p}
          OR lower(coalesce(e.address,'')) LIKE ${p}
          OR lower(coalesce(e.description,'')) LIKE ${p}
          OR lower(coalesce(e.hosting_organization,'')) LIKE ${p}
          OR lower(coalesce(e.map_location_label,'')) LIKE ${p}
          OR lower(coalesce(e.coverage_area_municipality, e.extra_data->>'city', '')) LIKE ${p}
          OR lower(coalesce(e.coverage_area_province, e.extra_data->>'province', '')) LIKE ${p})`
      );
    }

    let distanceExpr = 'NULL::double precision';
    if (hasCoords) {
      const latP = pushVal(params.lat);
      const lngP = pushVal(params.lng);
      distanceExpr = `CASE WHEN e.latitude IS NOT NULL AND e.longitude IS NOT NULL THEN
        ROUND((6371 * 2 * ASIN(SQRT(LEAST(1.0,
          POWER(SIN(RADIANS(e.latitude::double precision - ${latP}) / 2), 2) +
          COS(RADIANS(${latP})) * COS(RADIANS(e.latitude::double precision)) *
          POWER(SIN(RADIANS(e.longitude::double precision - ${lngP}) / 2), 2)
        ))))::numeric, 1)::double precision
        ELSE NULL::double precision END`;
    }

    const baseCte = `
      WITH filtered AS (
        SELECT
          e.id, e.title, e.type, e.event_date, e.start_time, e.end_time,
          e.address, e.description, e.hosting_organization, e.is_public,
          e.extra_data, e.latitude, e.longitude, e.map_location_label, e.map_address,
          e.coverage_area_province, e.coverage_area_municipality,
          COALESCE(pc.active_count, 0)::integer AS joined_count,
          CASE
            WHEN COALESCE(NULLIF(e.extra_data->>'max_participants', ''), NULLIF(e.extra_data->>'max_spots', '')) ~ '^[0-9]+$'
            THEN GREATEST(
              0,
              COALESCE(NULLIF(e.extra_data->>'max_participants', ''), NULLIF(e.extra_data->>'max_spots', ''))::integer
              - COALESCE(pc.active_count, 0)::integer
            )
            ELSE NULL::integer
          END AS spots_left,
          ${distanceExpr} AS distance_km
        FROM public.events e
        LEFT JOIN (
          SELECT event_id, COUNT(*)::integer AS active_count
          FROM public.event_participants
          WHERE status <> 'cancelled'
          GROUP BY event_id
        ) pc ON pc.event_id = e.id
        WHERE ${conditions.join(' AND ')}
      )
    `;

    const availFilter =
      params.availability === 'open'
        ? `WHERE (spots_left IS NULL OR spots_left > 0)`
        : params.availability === 'limited'
          ? `WHERE (spots_left IS NOT NULL AND spots_left > 0 AND spots_left <= 5)`
          : '';

    const orderBy =
      params.sort === 'nearest' && hasCoords
        ? `ORDER BY distance_km ASC NULLS LAST, event_date ASC, start_time ASC`
        : params.sort === 'slots'
          ? `ORDER BY spots_left DESC NULLS FIRST, event_date ASC, start_time ASC`
          : `ORDER BY event_date ASC, start_time ASC`;

    const limitP = pushVal(limit);
    const offsetP = pushVal(offset);

    const res = await pool.query(
      `${baseCte}
       SELECT *, COUNT(*) OVER()::integer AS total_count
       FROM filtered
       ${availFilter}
       ${orderBy}
       LIMIT ${limitP} OFFSET ${offsetP}`,
      values
    );

    const total = res.rows.length > 0 ? Number(res.rows[0].total_count ?? 0) : 0;
    const items: PublicDonorEventItem[] = res.rows.map((row) => {
      const extra = asRecord(row.extra_data);
      const rawPriority = Array.isArray(extra.priority_blood_types)
        ? extra.priority_blood_types.filter(
            (bt): bt is BloodType =>
              typeof bt === 'string' && (BLOOD_TYPES as readonly string[]).includes(bt)
          )
        : [];
      const targetBags = Math.max(0, Math.round(asNumber(extra.target_donation) ?? 0));
      const lat = asNumber(row.latitude);
      const lng = asNumber(row.longitude);

      return {
        id: String(row.id),
        title: asString(row.title) ?? 'Untitled Event',
        type: asString(row.type) ?? 'blood_drive',
        event_date: normalizeDateIso(row.event_date) ?? '',
        start_time: normalizeTimeStr(row.start_time),
        end_time: normalizeTimeStr(row.end_time),
        venue_name:
          asString(row.map_location_label) ??
          asString(extra.venue_name) ??
          asString(row.address) ??
          'Designated Blood Drive Venue',
        address: asString(row.address) ?? '',
        description: asString(row.description) ?? '',
        hosting_organization:
          asString(row.hosting_organization) ??
          asString(extra.hosting_organization) ??
          'UNITE Partner Blood Center',
        is_public: row.is_public === true,
        allow_donor_signup:
          row.is_public === true || String(extra.allow_donor_signup).toLowerCase() === 'true',
        target_bags: targetBags,
        province: asString(row.coverage_area_province) ?? asString(extra.province),
        city:
          asString(row.coverage_area_municipality) ??
          asString(extra.city) ??
          asString(extra.municipality) ??
          asString(extra.location),
        spots_left: row.spots_left === null || row.spots_left === undefined ? null : Number(row.spots_left),
        latitude: lat,
        longitude: lng,
        map_location_label: asString(row.map_location_label),
        map_address: asString(row.map_address),
        priority_blood_types: rawPriority,
        distance_km:
          row.distance_km === null || row.distance_km === undefined
            ? null
            : Number(row.distance_km),
      };
    });

    return {
      data: {
        items,
        pagination: {
          total,
          limit,
          offset,
          has_more: offset + items.length < total,
        },
      },
      error: null,
    };
  }

  async listRegistrations(userId: string): Promise<DonorServiceResult<DonorRegistrationView[]>> {
    const pool = getPostgresPool();
    const res = await pool.query(
      `SELECT ep.id, ep.event_id, ep.status, ep.check_in_code, ep.eligibility_snapshot,
              ep.applied_at, ep.confirmed_at,
              e.title, e.event_date, e.start_time, e.end_time, e.address,
              e.hosting_organization, e.map_location_label, e.coverage_area_province,
              e.coverage_area_municipality, e.extra_data
       FROM public.event_participants ep
       INNER JOIN public.events e ON e.id = ep.event_id
       WHERE ep.participant_type = 'donor'
         AND ep.participant_donor_id = $1
         AND ep.status IN ('applied', 'confirmed')
       ORDER BY e.event_date ASC, ep.applied_at DESC`,
      [userId]
    );

    return {
      data: res.rows.map((r) => mapParticipantToRegistration(r)),
      error: null,
    };
  }

  async listDonations(
    userId: string,
    params: {
      status?: 'all' | 'Completed' | 'Deferred' | 'Scheduled';
      component?: 'all' | 'Whole Blood' | 'PRBC' | 'Platelets';
      search?: string;
      limit?: number;
      offset?: number;
    }
  ): Promise<
    DonorServiceResult<{
      items: DonorDonationRecordView[];
      pagination: { total: number; limit: number; offset: number; has_more: boolean };
    }>
  > {
    const pool = getPostgresPool();
    const limit = Math.min(Math.max(params.limit ?? 50, 1), 200);
    const offset = Math.max(params.offset ?? 0, 0);

    const res = await pool.query(
      `SELECT ep.id, ep.event_id, ep.status, ep.check_in_code, ep.eligibility_snapshot,
              ep.notes, ep.applied_at, ep.confirmed_at, ep.participated_at, ep.donated_at,
              ep.bags_donated, ep.component, ep.volume_ml, ep.certificate_number,
              ep.certificate_url, ep.hemoglobin_gdl, ep.blood_pressure, ep.phlebotomist,
              ep.deferral_reason, ep.next_suggested_date, ep.is_emergency_appeal,
              e.title, e.event_date, e.start_time, e.end_time, e.address,
              e.hosting_organization, e.map_location_label, e.coverage_area_province,
              e.coverage_area_municipality, e.extra_data
       FROM public.event_participants ep
       INNER JOIN public.events e ON e.id = ep.event_id
       WHERE ep.participant_type = 'donor'
         AND ep.participant_donor_id = $1
         AND ep.status <> 'cancelled'
       ORDER BY COALESCE(ep.donated_at::date, e.event_date) DESC, ep.applied_at DESC`,
      [userId]
    );

    let items = res.rows.map((r) => mapParticipantToDonation(r));
    if (params.status && params.status !== 'all') {
      items = items.filter((item) => item.status === params.status);
    }
    if (params.component && params.component !== 'all') {
      items = items.filter((item) => item.component === params.component);
    }
    if (params.search && params.search.trim().length > 0) {
      const q = params.search.trim().toLowerCase();
      items = items.filter((item) =>
        [
          item.drive_or_facility,
          item.location,
          item.component,
          item.status,
          item.certificate_number ?? '',
          item.date,
        ]
          .join(' ')
          .toLowerCase()
          .includes(q)
      );
    }

    const total = items.length;
    const paged = items.slice(offset, offset + limit);

    return {
      data: {
        items: paged,
        pagination: { total, limit, offset, has_more: offset + paged.length < total },
      },
      error: null,
    };
  }

  async getDonationCertificate(
    userId: string,
    participantId: string
  ): Promise<DonorServiceResult<DonorDonationRecordView>> {
    const pool = getPostgresPool();
    const res = await pool.query(
      `SELECT ep.id, ep.event_id, ep.status, ep.check_in_code, ep.eligibility_snapshot,
              ep.notes, ep.applied_at, ep.confirmed_at, ep.participated_at, ep.donated_at,
              ep.bags_donated, ep.component, ep.volume_ml, ep.certificate_number,
              ep.certificate_url, ep.hemoglobin_gdl, ep.blood_pressure, ep.phlebotomist,
              ep.deferral_reason, ep.next_suggested_date, ep.is_emergency_appeal,
              e.title, e.event_date, e.start_time, e.end_time, e.address,
              e.hosting_organization, e.map_location_label, e.coverage_area_province,
              e.coverage_area_municipality, e.extra_data
       FROM public.event_participants ep
       INNER JOIN public.events e ON e.id = ep.event_id
       WHERE ep.id = $1
         AND ep.participant_type = 'donor'
         AND ep.participant_donor_id = $2
         AND ep.status <> 'cancelled'
       LIMIT 1`,
      [participantId, userId]
    );

    if (res.rows.length === 0) {
      return {
        data: null,
        error: {
          code: 'CERTIFICATE_NOT_FOUND',
          message: 'Donation certificate record was not found.',
          statusCode: 404,
        },
      };
    }

    return { data: mapParticipantToDonation(res.rows[0]), error: null };
  }

  async applyToEvent(
    userId: string,
    eventId: string,
    eligibilityInput?: DonorEligibilityInput
  ): Promise<DonorServiceResult<Record<string, unknown>>> {
    const pool = getPostgresPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const donorCheck = await this.ensureDonorEnabled(userId, client);
      if (donorCheck.error || !donorCheck.data) {
        await client.query('ROLLBACK');
        return { data: null, error: donorCheck.error };
      }

      const eventRes = await client.query(
        `SELECT id, org_id, title, event_date, status, is_public, visibility, setup_status, extra_data
         FROM public.events
         WHERE id = $1 AND setup_status = 'complete'
         FOR UPDATE`,
        [eventId]
      );

      const eventRow = eventRes.rows[0];
      if (!eventRow) {
        await client.query('ROLLBACK');
        return {
          data: null,
          error: { code: 'EVENT_NOT_FOUND', message: 'Event was not found.', statusCode: 404 },
        };
      }

      if (String(eventRow.status) !== 'published') {
        await client.query('ROLLBACK');
        return {
          data: null,
          error: {
            code: 'INVALID_EVENT_STATE',
            message: 'This event is not open for donor signup.',
            statusCode: 400,
          },
        };
      }

      const eventDateIso = normalizeDateIso(eventRow.event_date) ?? '';
      const todayIso = new Date().toISOString().slice(0, 10);
      if (eventDateIso && eventDateIso < todayIso) {
        await client.query('ROLLBACK');
        return {
          data: null,
          error: {
            code: 'EVENT_ALREADY_PASSED',
            message: 'Registration is closed for past blood drives.',
            statusCode: 400,
          },
        };
      }

      const extra = asRecord(eventRow.extra_data);
      const allowSignup =
        eventRow.is_public === true ||
        String(eventRow.visibility) === 'public' ||
        extra.allow_donor_signup === true ||
        String(extra.allow_donor_signup).toLowerCase() === 'true';

      if (!allowSignup) {
        await client.query('ROLLBACK');
        return {
          data: null,
          error: {
            code: 'DONOR_SIGNUP_NOT_ALLOWED',
            message: 'This event is not open for donor signup.',
            statusCode: 403,
          },
        };
      }

      const existingRes = await client.query(
        `SELECT *
         FROM public.event_participants
         WHERE event_id = $1
           AND participant_type = 'donor'
           AND participant_donor_id = $2
         ORDER BY applied_at DESC
         LIMIT 1`,
        [eventId, userId]
      );
      const existing = existingRes.rows[0] ?? null;

      if (existing && String(existing.status) !== 'cancelled') {
        await client.query('COMMIT');
        return { data: existing as Record<string, unknown>, error: null };
      }

      const maxSpots = Math.max(
        0,
        Math.round(asNumber(extra.max_participants) ?? asNumber(extra.max_spots) ?? 0)
      );
      if (maxSpots > 0) {
        const countRes = await client.query(
          `SELECT COUNT(*)::integer AS cnt
           FROM public.event_participants
           WHERE event_id = $1 AND status <> 'cancelled'`,
          [eventId]
        );
        if (Number(countRes.rows[0]?.cnt ?? 0) >= maxSpots) {
          await client.query('ROLLBACK');
          return {
            data: null,
            error: {
              code: 'EVENT_FULL',
              message: 'This blood drive has reached full donor capacity.',
              statusCode: 409,
            },
          };
        }
      }

      const snapshot = buildEligibilitySnapshot(eligibilityInput, eventDateIso);
      const checkInCode = generateCheckInCode();

      let resultRow: Record<string, unknown>;
      if (existing && String(existing.status) === 'cancelled') {
        const reactivated = await client.query(
          `UPDATE public.event_participants
           SET status = 'confirmed',
               cancelled_at = NULL,
               confirmed_at = now(),
               check_in_code = $2,
               eligibility_snapshot = $3::jsonb,
               updated_at = now()
           WHERE id = $1
           RETURNING *`,
          [existing.id, checkInCode, snapshot ? JSON.stringify(snapshot) : null]
        );
        resultRow = reactivated.rows[0] as Record<string, unknown>;
      } else {
        const inserted = await client.query(
          `INSERT INTO public.event_participants (
             org_id, event_id, participant_type, participant_user_id, participant_donor_id,
             status, confirmed_at, check_in_code, eligibility_snapshot
           ) VALUES ($1, $2, 'donor', NULL, $3, 'confirmed', now(), $4, $5::jsonb)
           RETURNING *`,
          [
            eventRow.org_id,
            eventId,
            userId,
            checkInCode,
            snapshot ? JSON.stringify(snapshot) : null,
          ]
        );
        resultRow = inserted.rows[0] as Record<string, unknown>;
      }

      await client.query('COMMIT');
      return { data: resultRow, error: null };
    } catch {
      await client.query('ROLLBACK');
      return {
        data: null,
        error: {
          code: 'DONOR_EVENT_APPLY_FAILED',
          message: 'Failed to sign up for this blood drive.',
          statusCode: 500,
        },
      };
    } finally {
      client.release();
    }
  }

  async cancelRegistration(
    userId: string,
    eventId: string
  ): Promise<DonorServiceResult<{ event_id: string; status: 'cancelled'; cancelled_at: string }>> {
    const pool = getPostgresPool();
    const existingRes = await pool.query(
      `SELECT id, status
       FROM public.event_participants
       WHERE event_id = $1
         AND participant_type = 'donor'
         AND participant_donor_id = $2
       LIMIT 1`,
      [eventId, userId]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      return {
        data: null,
        error: {
          code: 'REGISTRATION_NOT_FOUND',
          message: 'No registration found for this blood drive.',
          statusCode: 404,
        },
      };
    }

    if (existing.status === 'donated' || existing.status === 'participated') {
      return {
        data: null,
        error: {
          code: 'REGISTRATION_CANNOT_CANCEL',
          message: 'Completed or participated donations cannot be cancelled.',
          statusCode: 409,
        },
      };
    }

    const cancelledAt = new Date().toISOString();
    await pool.query(
      `UPDATE public.event_participants
       SET status = 'cancelled',
           cancelled_at = $2::timestamptz,
           updated_at = now()
       WHERE id = $1 AND participant_donor_id = $3`,
      [existing.id, cancelledAt, userId]
    );

    return {
      data: {
        event_id: eventId,
        status: 'cancelled',
        cancelled_at: cancelledAt,
      },
      error: null,
    };
  }
}
