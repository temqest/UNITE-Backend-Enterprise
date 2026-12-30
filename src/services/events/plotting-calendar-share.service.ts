import { z } from 'zod';
import { createHash, timingSafeEqual } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

function safeCompareCodes(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  const normA = Buffer.from(a.trim().toUpperCase());
  const normB = Buffer.from(b.trim().toUpperCase());
  if (normA.length !== normB.length) return false;
  return timingSafeEqual(normA, normB);
}
import type { EventActorContext, ServiceResult } from './event.types';
import { toServiceError } from './event.types';
import { EventService } from './event.service';
import { PlottingCalendarService } from './plotting-calendar.service';
import type { PlottingCalendarRow } from '../../models/events/types';

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/);

const PlotEventPublicSchema = z.object({
  title: z.string().trim().min(3),
  type: z.enum(['blood_drive', 'training', 'advocacy', 'assembly']),
  event_date: z.string().date(),
  start_time: timeSchema,
  end_time: timeSchema,
  address: z.string().trim().optional().nullable(),
  description: z.string().trim().optional().nullable(),
  target_donations: z.number().int().positive().optional().nullable(),
  visitor_name: z.string().trim().min(2),
  visitor_address: z.string().trim().optional().or(z.literal('')),
  organization_name: z.string().trim().optional().nullable(),
  contact_number: z.string().trim().optional().nullable(),
  email: z.string().email().or(z.literal('')).optional().nullable(),
  coverage_area_id: z.string().trim().optional().nullable(),
  coverage_area_province: z.string().trim().optional().nullable(),
  coverage_area_municipality: z.string().trim().optional().nullable(),
  coverage_area_barangay: z.string().trim().optional().nullable(),
  coverage_area_psgc_code: z.string().trim().optional().nullable(),
  coverage_area_name: z.string().trim().optional().nullable(),
  coverage_area_boundary_id: z.string().trim().optional().nullable(),
  coverage_area_normalized_key: z.string().trim().optional().nullable(),
}).superRefine((value, context) => {
  if (value.start_time >= value.end_time) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['end_time'],
      message: 'end_time must be later than start_time.',
    });
  }
});

const VerifyAccessSchema = z.object({
  access_code: z.string().trim().toUpperCase(),
  full_name: z.string().trim().min(2),
  geographic_area: z.record(z.string(), z.unknown()),
});

export class PlottingCalendarShareService {
  private readonly eventService: EventService;
  private readonly plottingCalendarService: PlottingCalendarService;

  constructor(private readonly supabase: SupabaseClient) {
    this.eventService = new EventService(supabase);
    this.plottingCalendarService = new PlottingCalendarService(supabase);
  }

  private isExpired(calendar: { expires_at?: string | null }): boolean {
    return Boolean(calendar.expires_at && Date.parse(calendar.expires_at) < Date.now());
  }

  private async getCalendarByShareToken(shareToken: string): Promise<ServiceResult<PlottingCalendarRow>> {
    const { data, error } = await this.supabase
      .from('plotting_calendars')
      .select('*')
      .eq('share_token', shareToken)
      .single();

    if (error || !data) {
      return {
        data: null,
        error: toServiceError('PLOTTING_CALENDAR_NOT_FOUND', 'Plotting calendar not found or link is invalid.'),
      };
    }

    const calendar = data as PlottingCalendarRow;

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

    if (this.isExpired(calendar)) {
      return {
        data: null,
        error: toServiceError('PLOTTING_CALENDAR_EXPIRED', 'This plotting calendar link has expired.'),
      };
    }

    // Normalize calendar fields manually if needed, or cast since it comes from DB
    return { data: calendar, error: null };
  }

  private createSystemActor(calendar: PlottingCalendarRow): EventActorContext {
    return {
      id: calendar.created_by ?? '00000000-0000-0000-0000-000000000000', // fallback to zero uuid if no created_by
      org_id: calendar.org_id,
      role: {
        type: 'admin', // give admin role to bypass internal checks when plotting
        permissions: ['events.create', 'events.read', 'events.update'],
      },
      geographic_area: null,
      is_active: true,
    };
  }

  async getSharedCalendar(shareToken: string): Promise<ServiceResult<Partial<PlottingCalendarRow> & { is_protected?: boolean }>> {
    const result = await this.getCalendarByShareToken(shareToken);
    if (result.error || !result.data) {
      return { data: null, error: result.error };
    }

    const calendar = result.data;
    
    // Return only safe fields
    return {
      data: {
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
        is_protected: !!calendar.public_access_code,
      },
      error: null,
    };
  }

  async verifyAccessCode(shareToken: string, input: unknown): Promise<ServiceResult<{ success: boolean; calendar: Partial<PlottingCalendarRow> }>> {
    try {
      const parsed = VerifyAccessSchema.parse(input);
      const calendarResult = await this.getCalendarByShareToken(shareToken);
      
      if (calendarResult.error || !calendarResult.data) {
        return { data: null, error: calendarResult.error };
      }
      
      const calendar = calendarResult.data as PlottingCalendarRow & { public_access_code?: string | null };
      
      const safeCalendar = {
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
        is_protected: !!calendar.public_access_code,
      };

      if (!calendar.public_access_code) {
        return { data: { success: true, calendar: safeCalendar }, error: null };
      }
      
      if (!safeCompareCodes(parsed.access_code, calendar.public_access_code)) {
        return {
          data: null,
          error: toServiceError('PLOTTING_CALENDAR_INVALID_ACCESS_CODE', 'Invalid link or access code. Please check and try again.'),
        };
      }
      
      return { data: { success: true, calendar: safeCalendar }, error: null };
    } catch (error) {
      return {
        data: null,
        error: toServiceError('PLOTTING_CALENDAR_VERIFY_FAILED', 'Invalid access payload.', error),
      };
    }
  }

  async getSharedCalendarAvailableSlots(shareToken: string, date?: string, accessCode?: string): Promise<ServiceResult<any>> {
    const calendarResult = await this.getCalendarByShareToken(shareToken);
    if (calendarResult.error || !calendarResult.data) {
      return { data: null, error: calendarResult.error };
    }

    const calendar = calendarResult.data as PlottingCalendarRow & { public_access_code?: string | null };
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
          error: toServiceError('PLOTTING_CALENDAR_INVALID_ACCESS_CODE', 'Invalid link or access code. Please check and try again.'),
        };
      }
    }

    const actor = this.createSystemActor(calendarResult.data);
    const availabilityResult = await this.plottingCalendarService.getAvailability(actor, calendarResult.data.id, {
      from: date,
      to: date,
    });

    if (availabilityResult.error || !availabilityResult.data) {
      return { data: null, error: availabilityResult.error };
    }

    return { data: availabilityResult.data, error: null };
  }

  async plotEventPublic(shareToken: string, input: unknown): Promise<ServiceResult<any>> {
    try {
      const parsed = PlotEventPublicSchema.parse(input);
      const calendarResult = await this.getCalendarByShareToken(shareToken);
      if (calendarResult.error || !calendarResult.data) {
        return { data: null, error: calendarResult.error };
      }

      const calendar = calendarResult.data as PlottingCalendarRow & { public_access_code?: string | null };
      if (calendar.public_access_code) {
        const payloadAccessCode = (input as any)?.access_code;
        if (!payloadAccessCode) {
          return {
            data: null,
            error: toServiceError('PLOTTING_CALENDAR_ACCESS_CODE_REQUIRED', 'Access code is required to plot events.'),
          };
        }
        if (!safeCompareCodes(String(payloadAccessCode), calendar.public_access_code)) {
          return {
            data: null,
            error: toServiceError('PLOTTING_CALENDAR_INVALID_ACCESS_CODE', 'Invalid link or access code. Please check and try again.'),
          };
        }
      }

      const actor = this.createSystemActor(calendarResult.data);

      const extra_data = {
        plotted_from_calendar: true,
        plotting_calendar_title: calendarResult.data.title,
        target_donation: parsed.target_donations,
        public_reservation: {
          reserved_by_name: parsed.visitor_name,
          reserved_by_address: parsed.visitor_address,
          organization_name: parsed.organization_name,
          contact_number: parsed.contact_number,
          email: parsed.email,
          target_donations: parsed.target_donations,
          source: 'public_share_link',
        }
      };

      // Plot the event using the internal service
      // We pass the parsed data along with the target_donations in the root if it's supported,
      // but the inner service parses with PlotEventSchema. 
      // We will map our public fields to the internal schema.
      const internalInput = {
        title: parsed.title,
        type: parsed.type,
        event_date: parsed.event_date,
        start_time: parsed.start_time,
        end_time: parsed.end_time,
        address: parsed.visitor_address || parsed.address || null,
        description: parsed.description || null,
        hosting_organization: parsed.organization_name || parsed.visitor_name,
        coverage_area_id: parsed.coverage_area_id,
        coverage_area_province: parsed.coverage_area_province,
        coverage_area_municipality: parsed.coverage_area_municipality,
        coverage_area_barangay: parsed.coverage_area_barangay,
        coverage_area_psgc_code: parsed.coverage_area_psgc_code,
        coverage_area_name: parsed.coverage_area_name,
        coverage_area_boundary_id: parsed.coverage_area_boundary_id,
        coverage_area_normalized_key: parsed.coverage_area_normalized_key,
        extra_data,
      };

      const plotResult = await this.plottingCalendarService.plotEvent(actor, calendarResult.data.id, internalInput);
      
      if (plotResult.error || !plotResult.data) {
        return { data: null, error: plotResult.error };
      }

      return { data: plotResult.data, error: null };
    } catch (error) {
      return {
        data: null,
        error: toServiceError('PLOTTING_EVENT_VALIDATION_ERROR', 'Invalid public plotting event payload.', error),
      };
    }
  }
}
