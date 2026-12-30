import { randomBytes, randomUUID, timingSafeEqual } from 'crypto';
import type { PoolClient } from 'pg';
import { getPostgresPool } from '../../lib/postgres/pg.client';
import type {
  EventRow,
  EventType,
  PlottingCalendarAccessType,
  PlottingCalendarAvailabilityInput,
  PlottingCalendarAvailabilityMode,
  PlottingCalendarCreateInput,
  PlottingCalendarDayRow,
  PlottingCalendarDayStatus,
  PlottingCalendarRow,
  PlottingCalendarSlotStatus,
  PlottingCalendarStatus,
  PlottingCalendarTimeSlotRow,
  PlottingCalendarUpdateInput,
} from '../../models/events/types';
import {
  hasPermission,
  hasRoleAtLeast,
  toServiceError,
  type EventActorContext,
  type PlottingCalendarFilter,
  type ServiceResult,
} from '../../services/events/event.types';
import { PostgresEventsRepository } from './events.pg.repository';

const DEFAULT_FLEXIBLE_START = '08:00';
const DEFAULT_FLEXIBLE_END = '17:00';

export interface CalendarAvailabilitySlot extends PlottingCalendarTimeSlotRow {
  current_events: number;
  remaining_slot_capacity: number | null;
  available: boolean;
}

export interface CalendarAvailabilityDay extends PlottingCalendarDayRow {
  date_events: number;
  remaining_day_capacity: number | null;
  available: boolean;
  slots: CalendarAvailabilitySlot[];
}

export type SlotAvailabilityItem =
  | {
      availability_mode: 'flexible';
      date: string;
      max_events: number | null;
      reserved_count: number;
      remaining_count: number | null;
      flexible_starts_at: string;
      flexible_ends_at: string;
    }
  | {
      availability_mode: 'slots';
      date: string;
      slots: Array<{
        id: string;
        label: string | null;
        start_time: string;
        end_time: string;
        max_events: number | null;
        reserved_count: number;
        remaining_count: number | null;
      }>;
    };

function safeCompareCodes(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  const normA = Buffer.from(a.trim().toUpperCase());
  const normB = Buffer.from(b.trim().toUpperCase());
  if (normA.length !== normB.length) return false;
  return timingSafeEqual(normA, normB);
}

function generateAccessCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

function toIsoDate(value: unknown): string {
  if (!value) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const str = String(value);
  return str.length >= 10 ? str.slice(0, 10) : str;
}

function toIsoTimestamp(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function stripSeconds(value: unknown): string {
  if (value == null) return '';
  return String(value).slice(0, 5);
}

function normalizeCalendarRow(row: Record<string, unknown>): PlottingCalendarRow {
  return {
    id: String(row.id),
    org_id: String(row.org_id),
    title: String(row.title),
    description: row.description == null ? null : String(row.description),
    allowed_dates: Array.isArray(row.allowed_dates) ? row.allowed_dates.map(String) : [],
    allowed_time_slots: Array.isArray(row.allowed_time_slots)
      ? row.allowed_time_slots.map((slot) => {
          const rec = slot && typeof slot === 'object' && !Array.isArray(slot)
            ? (slot as Record<string, unknown>)
            : {};
          return {
            label: typeof rec.label === 'string' ? rec.label : undefined,
            start_time: String(rec.start_time ?? ''),
            end_time: String(rec.end_time ?? ''),
          };
        })
      : [],
    allowed_event_types: Array.isArray(row.allowed_event_types)
      ? row.allowed_event_types.map((t) => String(t) as EventType)
      : [],
    max_events_per_date: typeof row.max_events_per_date === 'number' ? row.max_events_per_date : null,
    max_events_per_slot: typeof row.max_events_per_slot === 'number' ? row.max_events_per_slot : null,
    access_type: String(row.access_type || 'organization_link') as PlottingCalendarAccessType,
    allowed_user_ids: Array.isArray(row.allowed_user_ids) ? row.allowed_user_ids.map(String) : [],
    allowed_organization_ids: Array.isArray(row.allowed_organization_ids)
      ? row.allowed_organization_ids.map(String)
      : [],
    share_token: row.share_token == null ? null : String(row.share_token),
    public_access_code: row.public_access_code == null ? null : String(row.public_access_code),
    expires_at: toIsoTimestamp(row.expires_at),
    status: String(row.status || 'active') as PlottingCalendarStatus,
    created_by: row.created_by == null ? null : String(row.created_by),
    created_at: toIsoTimestamp(row.created_at) ?? new Date().toISOString(),
    updated_at: toIsoTimestamp(row.updated_at) ?? new Date().toISOString(),
  };
}

export function sanitizePublicCalendar(
  calendar: PlottingCalendarRow
): Partial<PlottingCalendarRow> & { is_protected: boolean } {
  return {
    id: calendar.id,
    title: calendar.title,
    description: calendar.description,
    allowed_event_types: calendar.allowed_event_types,
    allowed_dates: calendar.allowed_dates,
    status: calendar.status,
    expires_at: calendar.expires_at,
    access_type: calendar.access_type,
    max_events_per_date: calendar.max_events_per_date,
    max_events_per_slot: calendar.max_events_per_slot,
    is_protected: Boolean(calendar.public_access_code),
  };
}

function normalizeDayRow(row: Record<string, unknown>): PlottingCalendarDayRow {
  return {
    id: String(row.id),
    plotting_calendar_id: String(row.plotting_calendar_id),
    date: toIsoDate(row.date),
    status: String(row.status || 'open') as PlottingCalendarDayStatus,
    availability_mode: String(row.availability_mode || 'slots') as PlottingCalendarAvailabilityMode,
    flexible_starts_at: row.flexible_starts_at == null ? null : stripSeconds(row.flexible_starts_at),
    flexible_ends_at: row.flexible_ends_at == null ? null : stripSeconds(row.flexible_ends_at),
    max_events_for_day: typeof row.max_events_for_day === 'number' ? row.max_events_for_day : null,
    notes: row.notes == null ? null : String(row.notes),
    created_at: toIsoTimestamp(row.created_at) ?? new Date().toISOString(),
    updated_at: toIsoTimestamp(row.updated_at) ?? new Date().toISOString(),
  };
}

function normalizeSlotRow(row: Record<string, unknown>): PlottingCalendarTimeSlotRow {
  return {
    id: String(row.id),
    plotting_calendar_day_id: String(row.plotting_calendar_day_id),
    starts_at: stripSeconds(row.starts_at),
    ends_at: stripSeconds(row.ends_at),
    label: row.label == null ? null : String(row.label),
    status: String(row.status || 'open') as PlottingCalendarSlotStatus,
    max_events_for_slot: typeof row.max_events_for_slot === 'number' ? row.max_events_for_slot : null,
    created_at: toIsoTimestamp(row.created_at) ?? new Date().toISOString(),
    updated_at: toIsoTimestamp(row.updated_at) ?? new Date().toISOString(),
  };
}

function isExpired(calendar: PlottingCalendarRow): boolean {
  return Boolean(calendar.expires_at && Date.parse(calendar.expires_at) < Date.now());
}

export class PostgresPlottingCalendarRepository {
  private readonly eventsRepo = new PostgresEventsRepository();

  private canManage(actor: EventActorContext): boolean {
    return (
      hasRoleAtLeast(actor, 'coordinator') ||
      (hasPermission(actor, 'events.create') && hasPermission(actor, 'events.update'))
    );
  }

  private canRead(actor: EventActorContext): boolean {
    return hasRoleAtLeast(actor, 'staff') || hasPermission(actor, 'events.read');
  }

  private hasCalendarAccess(actor: EventActorContext, calendar: PlottingCalendarRow): boolean {
    if (calendar.org_id !== actor.org_id || !this.canRead(actor)) return false;
    if (this.canManage(actor) || hasRoleAtLeast(actor, 'admin')) return true;
    if (calendar.access_type === 'org' || calendar.access_type === 'share_token' || calendar.access_type === 'organization_link') {
      return true;
    }
    if (calendar.access_type === 'users') return calendar.allowed_user_ids.includes(actor.id);
    if (calendar.access_type === 'organizations') return calendar.allowed_organization_ids.includes(actor.org_id);
    return false;
  }

  private async getCalendarRaw(calendarId: string): Promise<ServiceResult<PlottingCalendarRow>> {
    const pool = getPostgresPool();
    const res = await pool.query(`SELECT * FROM public.plotting_calendars WHERE id = $1::uuid LIMIT 1`, [calendarId]);
    if (!res.rows[0]) {
      return { data: null, error: toServiceError('PLOTTING_CALENDAR_NOT_FOUND', 'Plotting calendar was not found.') };
    }
    return { data: normalizeCalendarRow(res.rows[0] as Record<string, unknown>), error: null };
  }

  private async getCalendarByShareToken(shareToken: string): Promise<ServiceResult<PlottingCalendarRow>> {
    const pool = getPostgresPool();
    const res = await pool.query(`SELECT * FROM public.plotting_calendars WHERE share_token = $1 LIMIT 1`, [shareToken]);
    if (!res.rows[0]) {
      return {
        data: null,
        error: toServiceError('PLOTTING_CALENDAR_NOT_FOUND', 'Plotting calendar not found or link is invalid.'),
      };
    }

    const calendar = normalizeCalendarRow(res.rows[0] as Record<string, unknown>);
    if (calendar.access_type !== 'share_token' && calendar.access_type !== 'organization_link') {
      return {
        data: null,
        error: toServiceError('PLOTTING_CALENDAR_UNAVAILABLE', 'This plotting calendar is not accessible via share link.'),
      };
    }
    if (calendar.status !== 'active') {
      return {
        data: null,
        error: toServiceError('PLOTTING_CALENDAR_INACTIVE', 'This plotting calendar is no longer active.'),
      };
    }
    if (isExpired(calendar)) {
      return {
        data: null,
        error: toServiceError('PLOTTING_CALENDAR_EXPIRED', 'This plotting calendar link has expired.'),
      };
    }
    return { data: calendar, error: null };
  }

  private async syncLegacyFields(calendarId: string, client: PoolClient): Promise<void> {
    const daysRes = await client.query(
      `SELECT id, date FROM public.plotting_calendar_days WHERE plotting_calendar_id = $1::uuid ORDER BY date ASC`,
      [calendarId]
    );
    const dates = daysRes.rows.map((r) => toIsoDate(r.date));
    const dayIds = daysRes.rows.map((r) => String(r.id));

    let uniqueSlots: Array<{ label?: string; start_time: string; end_time: string }> = [];
    if (dayIds.length > 0) {
      const slotsRes = await client.query(
        `SELECT DISTINCT ON (starts_at, ends_at) starts_at, ends_at, label
         FROM public.plotting_calendar_time_slots
         WHERE plotting_calendar_day_id = ANY($1::uuid[])
         ORDER BY starts_at ASC, ends_at ASC`,
        [dayIds]
      );
      uniqueSlots = slotsRes.rows.map((r) => ({
        label: r.label ? String(r.label) : undefined,
        start_time: stripSeconds(r.starts_at),
        end_time: stripSeconds(r.ends_at),
      }));
    }

    await client.query(
      `UPDATE public.plotting_calendars
       SET allowed_dates = $2::jsonb,
           allowed_time_slots = $3::jsonb
       WHERE id = $1::uuid`,
      [calendarId, JSON.stringify(dates), JSON.stringify(uniqueSlots)]
    );
  }

  async listCalendars(
    actor: EventActorContext,
    filter: PlottingCalendarFilter = {}
  ): Promise<ServiceResult<PlottingCalendarRow[]>> {
    try {
      const pool = getPostgresPool();
      const params: unknown[] = [actor.org_id];
      const conditions: string[] = ['org_id = $1::uuid'];

      if (filter.statuses?.length) {
        params.push(filter.statuses);
        conditions.push(`status = ANY($${params.length}::text[])`);
      }
      if (filter.search?.trim()) {
        params.push(`%${filter.search.trim()}%`);
        conditions.push(`(title ILIKE $${params.length} OR COALESCE(description, '') ILIKE $${params.length})`);
      }

      const limit = Math.max(1, Math.min(200, filter.limit ?? 100));
      const offset = Math.max(0, filter.offset ?? 0);
      params.push(limit, offset);

      const res = await pool.query(
        `SELECT * FROM public.plotting_calendars
         WHERE ${conditions.join(' AND ')}
         ORDER BY created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      const rows = res.rows
        .map((r) => normalizeCalendarRow(r as Record<string, unknown>))
        .filter((cal) => this.hasCalendarAccess(actor, cal));

      return { data: rows, error: null };
    } catch {
      return { data: null, error: toServiceError('PLOTTING_CALENDAR_LIST_FAILED', 'Failed to list plotting calendars.') };
    }
  }

  async getCalendar(actor: EventActorContext, calendarId: string): Promise<ServiceResult<PlottingCalendarRow>> {
    const raw = await this.getCalendarRaw(calendarId);
    if (raw.error || !raw.data) return { data: null, error: raw.error };
    if (!this.hasCalendarAccess(actor, raw.data)) {
      return { data: null, error: toServiceError('PERMISSION_DENIED', 'You do not have access to this plotting calendar.') };
    }
    return raw;
  }

  async createCalendar(
    actor: EventActorContext,
    input: PlottingCalendarCreateInput
  ): Promise<ServiceResult<PlottingCalendarRow & { generated_access_code?: string }>> {
    if (!this.canManage(actor)) {
      return { data: null, error: toServiceError('PERMISSION_DENIED', 'You do not have permission to manage plotting calendars.') };
    }
    if (input.org_id && input.org_id !== actor.org_id) {
      return { data: null, error: toServiceError('PERMISSION_DENIED', 'You can only create calendars in your own organization.') };
    }

    const accessType = input.access_type ?? 'organization_link';
    const isShareable = accessType === 'organization_link' || accessType === 'share_token';
    const shareToken = isShareable ? (input.share_token ?? randomUUID()) : (input.share_token ?? null);
    const accessCode = isShareable ? generateAccessCode() : null;

    const pool = getPostgresPool();
    const res = await pool.query(
      `INSERT INTO public.plotting_calendars (
         org_id, title, description, allowed_dates, allowed_time_slots, allowed_event_types,
         max_events_per_date, max_events_per_slot, access_type, allowed_user_ids,
         allowed_organization_ids, share_token, public_access_code, expires_at, status, created_by
       ) VALUES (
         $1::uuid, $2, $3, $4::jsonb, $5::jsonb, $6::text[],
         $7, $8, $9, $10::uuid[],
         $11::uuid[], $12, $13, $14::timestamptz, $15, $16::uuid
       )
       RETURNING *`,
      [
        actor.org_id,
        input.title,
        input.description ?? null,
        JSON.stringify(input.allowed_dates ?? []),
        JSON.stringify(input.allowed_time_slots ?? []),
        input.allowed_event_types ?? ['blood_drive'],
        input.max_events_per_date ?? null,
        input.max_events_per_slot ?? null,
        accessType,
        input.allowed_user_ids ?? [],
        input.allowed_organization_ids ?? [],
        shareToken,
        accessCode,
        input.expires_at ?? null,
        input.status ?? 'active',
        actor.id,
      ]
    );

    const calendar = normalizeCalendarRow(res.rows[0] as Record<string, unknown>);

    if (calendar.allowed_dates.length > 0) {
      const mode: PlottingCalendarAvailabilityMode = calendar.allowed_time_slots.length > 0 ? 'slots' : 'flexible';
      await this.upsertAvailability(actor, calendar.id, {
        replace_existing: true,
        days: calendar.allowed_dates.map((date) => ({
          date,
          status: 'open',
          availability_mode: mode,
          flexible_starts_at: mode === 'flexible' ? DEFAULT_FLEXIBLE_START : null,
          flexible_ends_at: mode === 'flexible' ? DEFAULT_FLEXIBLE_END : null,
          max_events_for_day: calendar.max_events_per_date,
          slots:
            mode === 'slots'
              ? calendar.allowed_time_slots.map((s) => ({
                  label: s.label ?? null,
                  starts_at: s.start_time,
                  ends_at: s.end_time,
                  status: 'open' as const,
                  max_events_for_slot: calendar.max_events_per_slot,
                }))
              : [],
        })),
      });
    }

    return {
      data: {
        ...calendar,
        ...(accessCode ? { generated_access_code: accessCode } : {}),
      },
      error: null,
    };
  }

  async updateCalendar(
    actor: EventActorContext,
    calendarId: string,
    input: PlottingCalendarUpdateInput
  ): Promise<ServiceResult<PlottingCalendarRow>> {
    if (!this.canManage(actor)) {
      return { data: null, error: toServiceError('PERMISSION_DENIED', 'You do not have permission to manage plotting calendars.') };
    }

    const existingResult = await this.getCalendar(actor, calendarId);
    if (existingResult.error || !existingResult.data) return { data: null, error: existingResult.error };
    const existing = existingResult.data;

    const nextAccessType = input.access_type ?? existing.access_type;
    const isShareable = nextAccessType === 'organization_link' || nextAccessType === 'share_token';
    const nextShareToken = isShareable
      ? (input.share_token ?? existing.share_token ?? randomUUID())
      : input.share_token !== undefined
        ? input.share_token
        : existing.share_token;

    const pool = getPostgresPool();
    const res = await pool.query(
      `UPDATE public.plotting_calendars SET
         title = $3,
         description = $4,
         allowed_dates = $5::jsonb,
         allowed_time_slots = $6::jsonb,
         allowed_event_types = $7::text[],
         max_events_per_date = $8,
         max_events_per_slot = $9,
         access_type = $10,
         allowed_user_ids = $11::uuid[],
         allowed_organization_ids = $12::uuid[],
         share_token = $13,
         expires_at = $14::timestamptz,
         status = $15
       WHERE id = $1::uuid AND org_id = $2::uuid
       RETURNING *`,
      [
        calendarId,
        actor.org_id,
        input.title ?? existing.title,
        input.description !== undefined ? input.description : existing.description,
        JSON.stringify(input.allowed_dates ?? existing.allowed_dates),
        JSON.stringify(input.allowed_time_slots ?? existing.allowed_time_slots),
        input.allowed_event_types ?? existing.allowed_event_types,
        input.max_events_per_date !== undefined ? input.max_events_per_date : existing.max_events_per_date,
        input.max_events_per_slot !== undefined ? input.max_events_per_slot : existing.max_events_per_slot,
        nextAccessType,
        input.allowed_user_ids ?? existing.allowed_user_ids,
        input.allowed_organization_ids ?? existing.allowed_organization_ids,
        nextShareToken,
        input.expires_at !== undefined ? input.expires_at : existing.expires_at,
        input.status ?? existing.status,
      ]
    );

    if (!res.rows[0]) {
      return { data: null, error: toServiceError('PLOTTING_CALENDAR_UPDATE_FAILED', 'Failed to update plotting calendar.') };
    }

    return { data: normalizeCalendarRow(res.rows[0] as Record<string, unknown>), error: null };
  }

  async deleteCalendar(actor: EventActorContext, calendarId: string): Promise<ServiceResult<true>> {
    if (!this.canManage(actor)) {
      return { data: null, error: toServiceError('PERMISSION_DENIED', 'You do not have permission to delete plotting calendars.') };
    }
    const existingResult = await this.getCalendar(actor, calendarId);
    if (existingResult.error || !existingResult.data) return { data: null, error: existingResult.error };

    const pool = getPostgresPool();
    await pool.query(`DELETE FROM public.plotting_calendars WHERE id = $1::uuid AND org_id = $2::uuid`, [
      calendarId,
      actor.org_id,
    ]);
    return { data: true, error: null };
  }

  async regenerateAccessCode(actor: EventActorContext, calendarId: string): Promise<ServiceResult<{ code: string }>> {
    if (!this.canManage(actor)) {
      return { data: null, error: toServiceError('PERMISSION_DENIED', 'You do not have permission to manage plotting calendars.') };
    }
    const existingResult = await this.getCalendar(actor, calendarId);
    if (existingResult.error || !existingResult.data) return { data: null, error: existingResult.error };
    const cal = existingResult.data;

    if (cal.access_type !== 'organization_link' && cal.access_type !== 'share_token') {
      return {
        data: null,
        error: toServiceError('PLOTTING_CALENDAR_NO_SHARE_LINK', 'This plotting calendar does not use a share link.'),
      };
    }

    const code = generateAccessCode();
    const pool = getPostgresPool();
    await pool.query(
      `UPDATE public.plotting_calendars SET public_access_code = $3 WHERE id = $1::uuid AND org_id = $2::uuid`,
      [calendarId, actor.org_id, code]
    );
    return { data: { code }, error: null };
  }

  async getAvailability(
    actor: EventActorContext,
    calendarId: string,
    range: { from?: string; to?: string } = {}
  ): Promise<ServiceResult<CalendarAvailabilityDay[]>> {
    const calendarResult = await this.getCalendar(actor, calendarId);
    if (calendarResult.error || !calendarResult.data) return { data: null, error: calendarResult.error };
    const calendar = calendarResult.data;

    return this.computeAvailability(calendar, range);
  }

  private async computeAvailability(
    calendar: PlottingCalendarRow,
    range: { from?: string; to?: string } = {}
  ): Promise<ServiceResult<CalendarAvailabilityDay[]>> {
    try {
      const pool = getPostgresPool();
      const dayParams: unknown[] = [calendar.id];
      const dayConds: string[] = ['plotting_calendar_id = $1::uuid'];

      if (range.from) {
        dayParams.push(range.from);
        dayConds.push(`date >= $${dayParams.length}::date`);
      }
      if (range.to) {
        dayParams.push(range.to);
        dayConds.push(`date <= $${dayParams.length}::date`);
      }

      const daysRes = await pool.query(
        `SELECT * FROM public.plotting_calendar_days WHERE ${dayConds.join(' AND ')} ORDER BY date ASC`,
        dayParams
      );
      const days = daysRes.rows.map((r) => normalizeDayRow(r as Record<string, unknown>));
      if (days.length === 0) return { data: [], error: null };

      const dayIds = days.map((d) => d.id);
      const eventParams: unknown[] = [calendar.org_id, calendar.id];
      const eventConds: string[] = [
        'org_id = $1::uuid',
        'plotting_calendar_id = $2::uuid',
        `status NOT IN ('cancelled', 'completed')`,
      ];
      if (range.from) {
        eventParams.push(range.from);
        eventConds.push(`event_date >= $${eventParams.length}::date`);
      }
      if (range.to) {
        eventParams.push(range.to);
        eventConds.push(`event_date <= $${eventParams.length}::date`);
      }

      const [slotsRes, eventsRes] = await Promise.all([
        pool.query(
          `SELECT * FROM public.plotting_calendar_time_slots
           WHERE plotting_calendar_day_id = ANY($1::uuid[])
           ORDER BY starts_at ASC`,
          [dayIds]
        ),
        pool.query(
          `SELECT id, event_date, start_time, end_time, extra_data
           FROM public.events
           WHERE ${eventConds.join(' AND ')}`,
          eventParams
        ),
      ]);

      const slotsByDay = new Map<string, PlottingCalendarTimeSlotRow[]>();
      for (const row of slotsRes.rows) {
        const slot = normalizeSlotRow(row as Record<string, unknown>);
        const list = slotsByDay.get(slot.plotting_calendar_day_id) ?? [];
        list.push(slot);
        slotsByDay.set(slot.plotting_calendar_day_id, list);
      }

      const eventsByDate = new Map<
        string,
        Array<{ id: string; start_time: string; end_time: string; slot_id: string | null }>
      >();
      for (const row of eventsRes.rows) {
        const dateKey = toIsoDate(row.event_date);
        const extra = row.extra_data && typeof row.extra_data === 'object' ? (row.extra_data as Record<string, unknown>) : {};
        const list = eventsByDate.get(dateKey) ?? [];
        list.push({
          id: String(row.id),
          start_time: stripSeconds(row.start_time),
          end_time: stripSeconds(row.end_time),
          slot_id: typeof extra.slot_id === 'string' ? extra.slot_id : null,
        });
        eventsByDate.set(dateKey, list);
      }

      const response: CalendarAvailabilityDay[] = days.map((day) => {
        const sameDayEvents = eventsByDate.get(day.date) ?? [];
        const dayCap = day.max_events_for_day ?? calendar.max_events_per_date;
        const remainingDayCap = dayCap != null ? Math.max(dayCap - sameDayEvents.length, 0) : null;
        const dayOpen = day.status === 'open' && (remainingDayCap == null || remainingDayCap > 0);
        const daySlots = slotsByDay.get(day.id) ?? [];
        const mode: PlottingCalendarAvailabilityMode =
          day.availability_mode === 'flexible' || day.availability_mode === 'slots'
            ? day.availability_mode
            : daySlots.length > 0
              ? 'slots'
              : 'flexible';

        const enrichedSlots: CalendarAvailabilitySlot[] = daySlots.map((slot) => {
          const currentEvents = sameDayEvents.filter((ev) => {
            if (ev.slot_id) return ev.slot_id === slot.id;
            return ev.start_time === slot.starts_at && ev.end_time === slot.ends_at;
          }).length;
          const slotCap = slot.max_events_for_slot ?? calendar.max_events_per_slot;
          const remainingSlotCap = slotCap != null ? Math.max(slotCap - currentEvents, 0) : null;
          const slotOpen = dayOpen && slot.status === 'open' && (remainingSlotCap == null || remainingSlotCap > 0);

          return {
            ...slot,
            current_events: currentEvents,
            remaining_slot_capacity: remainingSlotCap,
            available: slotOpen,
          };
        });

        return {
          ...day,
          availability_mode: mode,
          flexible_starts_at: mode === 'flexible' ? (day.flexible_starts_at ?? DEFAULT_FLEXIBLE_START) : null,
          flexible_ends_at: mode === 'flexible' ? (day.flexible_ends_at ?? DEFAULT_FLEXIBLE_END) : null,
          date_events: sameDayEvents.length,
          remaining_day_capacity: remainingDayCap,
          available: dayOpen && (mode === 'flexible' || enrichedSlots.some((s) => s.available)),
          slots: enrichedSlots,
        };
      });

      return { data: response, error: null };
    } catch {
      return {
        data: null,
        error: toServiceError('PLOTTING_AVAILABILITY_LOOKUP_FAILED', 'Failed to load plotting calendar availability.'),
      };
    }
  }

  async upsertAvailability(
    actor: EventActorContext,
    calendarId: string,
    input: PlottingCalendarAvailabilityInput
  ): Promise<ServiceResult<CalendarAvailabilityDay[]>> {
    if (!this.canManage(actor)) {
      return {
        data: null,
        error: toServiceError('PERMISSION_DENIED', 'You do not have permission to manage plotting calendar availability.'),
      };
    }

    const calendarResult = await this.getCalendar(actor, calendarId);
    if (calendarResult.error || !calendarResult.data) return { data: null, error: calendarResult.error };
    const calendar = calendarResult.data;

    const pool = getPostgresPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const dates = input.days.map((d) => d.date).sort();
      if (input.replace_existing && dates.length > 0) {
        await client.query(
          `DELETE FROM public.plotting_calendar_days
           WHERE plotting_calendar_id = $1::uuid AND date = ANY($2::date[])`,
          [calendarId, dates]
        );
      }

      const dayIdByDate = new Map<string, string>();
      for (const day of input.days) {
        const mode: PlottingCalendarAvailabilityMode =
          day.availability_mode ?? ((day.slots?.length ?? 0) > 0 ? 'slots' : 'flexible');
        const flexStart = mode === 'flexible' ? (day.flexible_starts_at ?? DEFAULT_FLEXIBLE_START) : null;
        const flexEnd = mode === 'flexible' ? (day.flexible_ends_at ?? DEFAULT_FLEXIBLE_END) : null;

        const upsertRes = await client.query(
          `INSERT INTO public.plotting_calendar_days (
             plotting_calendar_id, date, status, availability_mode,
             flexible_starts_at, flexible_ends_at, max_events_for_day, notes
           ) VALUES ($1::uuid, $2::date, $3, $4, $5::time, $6::time, $7, $8)
           ON CONFLICT (plotting_calendar_id, date) DO UPDATE SET
             status = EXCLUDED.status,
             availability_mode = EXCLUDED.availability_mode,
             flexible_starts_at = EXCLUDED.flexible_starts_at,
             flexible_ends_at = EXCLUDED.flexible_ends_at,
             max_events_for_day = EXCLUDED.max_events_for_day,
             notes = EXCLUDED.notes,
             updated_at = NOW()
           RETURNING id`,
          [
            calendarId,
            day.date,
            day.status ?? 'open',
            mode,
            flexStart,
            flexEnd,
            day.max_events_for_day ?? calendar.max_events_per_date,
            day.notes ?? null,
          ]
        );

        const dayId = String(upsertRes.rows[0].id);
        dayIdByDate.set(day.date, dayId);

        await client.query(`DELETE FROM public.plotting_calendar_time_slots WHERE plotting_calendar_day_id = $1::uuid`, [
          dayId,
        ]);

        if (mode === 'slots' && day.slots?.length) {
          const params: unknown[] = [dayId];
          const tuples = day.slots.map((slot) => {
            params.push(
              slot.starts_at,
              slot.ends_at,
              slot.label?.trim() || null,
              slot.status ?? 'open',
              slot.max_events_for_slot ?? calendar.max_events_per_slot
            );
            const b = params.length - 4;
            return `($1::uuid, $${b}::time, $${b + 1}::time, $${b + 2}, $${b + 3}, $${b + 4})`;
          });
          await client.query(
            `INSERT INTO public.plotting_calendar_time_slots (
               plotting_calendar_day_id, starts_at, ends_at, label, status, max_events_for_slot
             ) VALUES ${tuples.join(', ')}`,
            params
          );
        }
      }

      await this.syncLegacyFields(calendarId, client);
      await client.query('COMMIT');

      return this.computeAvailability(calendar, { from: dates[0], to: dates[dates.length - 1] });
    } catch {
      await client.query('ROLLBACK');
      return {
        data: null,
        error: toServiceError('PLOTTING_AVAILABILITY_SAVE_FAILED', 'Failed to save plotting calendar availability.'),
      };
    } finally {
      client.release();
    }
  }

  async getAvailableSlots(
    actor: EventActorContext,
    calendarId: string
  ): Promise<ServiceResult<SlotAvailabilityItem[]>> {
    const availabilityResult = await this.getAvailability(actor, calendarId);
    if (availabilityResult.error || !availabilityResult.data) return { data: null, error: availabilityResult.error };

    const items: SlotAvailabilityItem[] = availabilityResult.data.map((day) => {
      if (day.availability_mode === 'flexible') {
        return {
          availability_mode: 'flexible',
          date: day.date,
          max_events: day.max_events_for_day,
          reserved_count: day.date_events,
          remaining_count: day.remaining_day_capacity,
          flexible_starts_at: day.flexible_starts_at ?? DEFAULT_FLEXIBLE_START,
          flexible_ends_at: day.flexible_ends_at ?? DEFAULT_FLEXIBLE_END,
        };
      }
      return {
        availability_mode: 'slots',
        date: day.date,
        slots: day.slots.map((slot) => ({
          id: slot.id,
          label: slot.label ?? null,
          start_time: slot.starts_at,
          end_time: slot.ends_at,
          max_events: slot.max_events_for_slot ?? null,
          reserved_count: slot.current_events,
          remaining_count: slot.remaining_slot_capacity,
        })),
      };
    });

    return { data: items, error: null };
  }

  async plotEvent(
    actor: EventActorContext,
    calendarId: string,
    input: {
      title: string;
      type: EventType;
      event_date: string;
      start_time: string;
      end_time: string;
      address?: string | null;
      description?: string | null;
      hosting_organization?: string | null;
      coverage_area_id?: string | null;
      coverage_area_psgc_code?: string | null;
      coverage_area_boundary_id?: string | null;
      coverage_area_name?: string | null;
      coverage_area_province?: string | null;
      coverage_area_municipality?: string | null;
      coverage_area_barangay?: string | null;
      coverage_area_normalized_key?: string | null;
      extra_data?: Record<string, unknown>;
    }
  ): Promise<ServiceResult<EventRow>> {
    if (!hasPermission(actor, 'events.create') && !hasRoleAtLeast(actor, 'coordinator')) {
      return { data: null, error: toServiceError('PERMISSION_DENIED', 'You do not have permission to plot events.') };
    }

    const calendarResult = await this.getCalendar(actor, calendarId);
    if (calendarResult.error || !calendarResult.data) return { data: null, error: calendarResult.error };
    const calendar = calendarResult.data;

    if (calendar.status !== 'active') {
      return { data: null, error: toServiceError('PLOTTING_CALENDAR_INACTIVE', 'Plotting calendar is not active.') };
    }
    if (isExpired(calendar)) {
      return { data: null, error: toServiceError('PLOTTING_CALENDAR_EXPIRED', 'Plotting calendar has expired.') };
    }
    if (!calendar.allowed_event_types.includes(input.type)) {
      return {
        data: null,
        error: toServiceError('PLOTTING_TYPE_NOT_ALLOWED', 'Selected event type is not available on this plotting calendar.'),
      };
    }

    const availabilityResult = await this.computeAvailability(calendar, {
      from: input.event_date,
      to: input.event_date,
    });
    if (availabilityResult.error || !availabilityResult.data) return { data: null, error: availabilityResult.error };

    const targetDay = availabilityResult.data.find((d) => d.date === input.event_date);
    if (!targetDay || targetDay.status !== 'open') {
      return {
        data: null,
        error: toServiceError('PLOTTING_DATE_NOT_ALLOWED', 'Selected date is not available on this plotting calendar.'),
      };
    }
    if (!targetDay.available) {
      return {
        data: null,
        error: toServiceError('PLOTTING_DATE_FULL', 'The selected plotting calendar date is already full.'),
      };
    }

    let slotId: string | undefined;
    if (targetDay.availability_mode === 'slots') {
      const targetSlot = targetDay.slots.find(
        (s) => s.starts_at === stripSeconds(input.start_time) && s.ends_at === stripSeconds(input.end_time)
      );
      if (!targetSlot) {
        return {
          data: null,
          error: toServiceError('PLOTTING_SLOT_NOT_ALLOWED', 'Selected time slot is not available on this plotting calendar.'),
        };
      }
      if (!targetSlot.available) {
        return {
          data: null,
          error: toServiceError('PLOTTING_SLOT_FULL', 'The selected plotting calendar slot is already full.'),
        };
      }
      slotId = targetSlot.id;
    }

    return this.eventsRepo.createEvent(actor, {
      org_id: actor.org_id,
      title: input.title,
      address: input.address ?? null,
      type: input.type,
      event_date: input.event_date,
      start_time: input.start_time,
      end_time: input.end_time,
      description: input.description ?? null,
      coverage_area_id: input.coverage_area_id ?? null,
      coverage_area_psgc_code: input.coverage_area_psgc_code ?? null,
      coverage_area_boundary_id: input.coverage_area_boundary_id ?? null,
      coverage_area_name: input.coverage_area_name ?? null,
      coverage_area_province: input.coverage_area_province ?? null,
      coverage_area_municipality: input.coverage_area_municipality ?? null,
      coverage_area_barangay: input.coverage_area_barangay ?? null,
      coverage_area_normalized_key: input.coverage_area_normalized_key ?? null,
      extra_data: {
        ...(input.extra_data ?? {}),
        plotted_from_calendar: true,
        plotting_calendar_title: calendar.title,
        ...(slotId ? { slot_id: slotId } : {}),
      },
      status: 'plotted',
      setup_status: 'needs_details',
      creation_method: 'plotting_calendar',
      plotting_calendar_id: calendar.id,
      hosting_organization: input.hosting_organization ?? calendar.title,
      visibility: 'internal',
      requested_by_user_id: actor.id,
      is_public: false,
      created_by: actor.id,
      updated_by: actor.id,
    });
  }

  // ---- Public Share-Link Methods (Strictly Sanitized) ----

  async getSharedCalendar(
    shareToken: string
  ): Promise<ServiceResult<Partial<PlottingCalendarRow> & { is_protected: boolean }>> {
    const res = await this.getCalendarByShareToken(shareToken);
    if (res.error || !res.data) return { data: null, error: res.error };
    return { data: sanitizePublicCalendar(res.data), error: null };
  }

  async verifySharedAccess(
    shareToken: string,
    input: { access_code: string; full_name: string; geographic_area: Record<string, unknown> }
  ): Promise<ServiceResult<{ success: boolean; calendar: Partial<PlottingCalendarRow> & { is_protected: boolean } }>> {
    const res = await this.getCalendarByShareToken(shareToken);
    if (res.error || !res.data) return { data: null, error: res.error };
    const calendar = res.data;

    if (calendar.public_access_code && !safeCompareCodes(input.access_code, calendar.public_access_code)) {
      return {
        data: null,
        error: toServiceError(
          'PLOTTING_CALENDAR_INVALID_ACCESS_CODE',
          'Invalid link or access code. Please check and try again.'
        ),
      };
    }

    return {
      data: {
        success: true,
        calendar: sanitizePublicCalendar(calendar),
      },
      error: null,
    };
  }

  async getSharedAvailableSlots(
    shareToken: string,
    date?: string,
    accessCode?: string
  ): Promise<ServiceResult<CalendarAvailabilityDay[]>> {
    const res = await this.getCalendarByShareToken(shareToken);
    if (res.error || !res.data) return { data: null, error: res.error };
    const calendar = res.data;

    if (calendar.public_access_code) {
      if (!accessCode) {
        return {
          data: null,
          error: toServiceError('PLOTTING_CALENDAR_ACCESS_CODE_REQUIRED', 'Access code is required to view availability.'),
        };
      }
      if (!safeCompareCodes(accessCode, calendar.public_access_code)) {
        return {
          data: null,
          error: toServiceError(
            'PLOTTING_CALENDAR_INVALID_ACCESS_CODE',
            'Invalid link or access code. Please check and try again.'
          ),
        };
      }
    }

    return this.computeAvailability(calendar, date ? { from: date, to: date } : {});
  }

  async plotEventPublic(
    shareToken: string,
    input: {
      access_code?: string | null;
      title: string;
      type: EventType;
      event_date: string;
      start_time: string;
      end_time: string;
      address?: string | null;
      description?: string | null;
      target_donations?: number | null;
      visitor_name: string;
      visitor_address?: string | null;
      organization_name?: string | null;
      contact_number?: string | null;
      email?: string | null;
      coverage_area_id?: string | null;
      coverage_area_province?: string | null;
      coverage_area_municipality?: string | null;
      coverage_area_barangay?: string | null;
      coverage_area_psgc_code?: string | null;
      coverage_area_name?: string | null;
      coverage_area_boundary_id?: string | null;
      coverage_area_normalized_key?: string | null;
    }
  ): Promise<ServiceResult<Pick<EventRow, 'id' | 'title' | 'event_date' | 'start_time' | 'end_time' | 'status'>>> {
    const res = await this.getCalendarByShareToken(shareToken);
    if (res.error || !res.data) return { data: null, error: res.error };
    const calendar = res.data;

    if (calendar.public_access_code) {
      if (!input.access_code) {
        return {
          data: null,
          error: toServiceError('PLOTTING_CALENDAR_ACCESS_CODE_REQUIRED', 'Access code is required to plot events.'),
        };
      }
      if (!safeCompareCodes(input.access_code, calendar.public_access_code)) {
        return {
          data: null,
          error: toServiceError(
            'PLOTTING_CALENDAR_INVALID_ACCESS_CODE',
            'Invalid link or access code. Please check and try again.'
          ),
        };
      }
    }

    const systemActor: EventActorContext = {
      id: calendar.created_by ?? '00000000-0000-0000-0000-000000000000',
      org_id: calendar.org_id,
      role: { type: 'admin', permissions: ['events.create', 'events.read', 'events.update'] },
      geographic_area: null,
      is_active: true,
    };

    const plotResult = await this.plotEvent(systemActor, calendar.id, {
      title: input.title,
      type: input.type,
      event_date: input.event_date,
      start_time: input.start_time,
      end_time: input.end_time,
      address: input.visitor_address || input.address || null,
      description: input.description ?? null,
      hosting_organization: input.organization_name || input.visitor_name,
      coverage_area_id: input.coverage_area_id ?? null,
      coverage_area_province: input.coverage_area_province ?? null,
      coverage_area_municipality: input.coverage_area_municipality ?? null,
      coverage_area_barangay: input.coverage_area_barangay ?? null,
      coverage_area_psgc_code: input.coverage_area_psgc_code ?? null,
      coverage_area_name: input.coverage_area_name ?? null,
      coverage_area_boundary_id: input.coverage_area_boundary_id ?? null,
      coverage_area_normalized_key: input.coverage_area_normalized_key ?? null,
      extra_data: {
        plotted_from_calendar: true,
        plotting_calendar_title: calendar.title,
        target_donation: input.target_donations ?? null,
        public_reservation: {
          reserved_by_name: input.visitor_name,
          reserved_by_address: input.visitor_address ?? null,
          organization_name: input.organization_name ?? null,
          contact_number: input.contact_number ?? null,
          email: input.email ?? null,
          target_donations: input.target_donations ?? null,
          source: 'public_share_link',
        },
      },
    });

    if (plotResult.error || !plotResult.data) return { data: null, error: plotResult.error };

    // Return PII-safe reservation receipt
    return {
      data: {
        id: plotResult.data.id,
        title: plotResult.data.title,
        event_date: plotResult.data.event_date,
        start_time: plotResult.data.start_time,
        end_time: plotResult.data.end_time,
        status: plotResult.data.status,
      },
      error: null,
    };
  }
}
