import { z } from 'zod';
import {
  ACCESS_TYPES,
  AVAILABILITY_MODES,
  DAY_STATUSES,
  EVENT_CREATION_METHODS,
  EVENT_SETUP_STATUSES,
  EVENT_STATUSES,
  EVENT_TYPES,
  EVENT_VISIBILITIES,
  PLOTTING_CALENDAR_STATUSES,
  SLOT_STATUSES,
} from '../../../../models/events/constants';

export const eventTypeSchema = z.enum(EVENT_TYPES);
export const eventStatusSchema = z.enum(EVENT_STATUSES);
export const eventSetupStatusSchema = z.enum(EVENT_SETUP_STATUSES);
export const eventCreationMethodSchema = z.enum(EVENT_CREATION_METHODS);
export const eventVisibilitySchema = z.enum(EVENT_VISIBILITIES);
export const plottingCalendarStatusSchema = z.enum(PLOTTING_CALENDAR_STATUSES);
export const plottingAccessTypeSchema = z.enum(ACCESS_TYPES);
export const plottingDayStatusSchema = z.enum(DAY_STATUSES);
export const plottingSlotStatusSchema = z.enum(SLOT_STATUSES);
export const plottingAvailabilityModeSchema = z.enum(AVAILABILITY_MODES);

export const timeStringSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, {
  message: 'Time must be in HH:MM or HH:MM:SS format.',
});

export const isoDateSchema = z.string().date({ message: 'Date must be in YYYY-MM-DD format.' });

export const uuidParamSchema = z.object({
  id: z.string().uuid({ message: 'id must be a valid UUID' }),
});

export const participantParamSchema = z.object({
  id: z.string().uuid({ message: 'id must be a valid UUID' }),
  participantId: z.string().uuid({ message: 'participantId must be a valid UUID' }),
});

export const shareTokenParamSchema = z.object({
  shareToken: z.string().trim().min(6).max(128),
});

export const eventsListQuerySchema = z.object({
  limit: z
    .string()
    .regex(/^\d+$/, { message: 'limit must be a positive integer string' })
    .transform((value) => Number.parseInt(value, 10))
    .refine((value) => value >= 1 && value <= 100, { message: 'limit must be between 1 and 100' })
    .optional(),
  offset: z
    .string()
    .regex(/^\d+$/, { message: 'offset must be a non-negative integer string' })
    .transform((value) => Number.parseInt(value, 10))
    .optional(),
  status: z.string().max(200).optional(),
  statuses: z.string().max(200).optional(),
  setup_status: z.string().max(100).optional(),
  setup_statuses: z.string().max(100).optional(),
  creation_method: z.string().max(100).optional(),
  creation_methods: z.string().max(100).optional(),
  type: z.string().max(100).optional(),
  types: z.string().max(100).optional(),
  from_date: isoDateSchema.optional(),
  to_date: isoDateSchema.optional(),
  province: z.string().trim().max(120).optional(),
  city: z.string().trim().max(120).optional(),
  hosting_organization: z.string().trim().max(200).optional(),
  requested_by_user_id: z.string().uuid().optional(),
  search: z.string().trim().max(200).optional(),
  include_public: z.union([z.literal('true'), z.literal('false')]).optional(),
  include_archived: z.union([z.literal('true'), z.literal('false')]).optional(),
});

export const createEventBodySchema = z
  .object({
    org_id: z.string().uuid().optional(),
    title: z.string().trim().min(3).max(200),
    address: z.string().trim().min(1).max(500).optional().nullable(),
    type: eventTypeSchema,
    event_date: isoDateSchema,
    start_time: timeStringSchema.optional().nullable(),
    end_time: timeStringSchema.optional().nullable(),
    description: z.string().trim().max(4000).optional().nullable(),
    image_url: z.string().url().max(2000).optional().nullable(),
    extra_data: z.record(z.string(), z.unknown()).optional(),
    status: eventStatusSchema.optional(),
    setup_status: eventSetupStatusSchema.optional(),
    setup_completed_at: z.string().datetime().optional().nullable(),
    creation_method: eventCreationMethodSchema.optional(),
    plotting_calendar_id: z.string().uuid().optional().nullable(),
    hosting_organization: z.string().trim().max(200).optional().nullable(),
    visibility: eventVisibilitySchema.optional(),
    requested_by_user_id: z.string().uuid().optional().nullable(),
    is_public: z.boolean().optional(),
    coverage_area_id: z.string().uuid().optional().nullable(),
    coverage_area_psgc_code: z.string().trim().max(64).optional().nullable(),
    coverage_area_boundary_id: z.string().trim().max(160).optional().nullable(),
    coverage_area_name: z.string().trim().max(200).optional().nullable(),
    coverage_area_province: z.string().trim().max(120).optional().nullable(),
    coverage_area_municipality: z.string().trim().max(120).optional().nullable(),
    coverage_area_barangay: z.string().trim().max(120).optional().nullable(),
    coverage_area_normalized_key: z.string().trim().max(255).optional().nullable(),
    latitude: z.number().min(-90).max(90).optional().nullable(),
    longitude: z.number().min(-180).max(180).optional().nullable(),
    map_location_label: z.string().trim().max(300).optional().nullable(),
    map_place_id: z.string().trim().max(255).optional().nullable(),
    map_address: z.string().trim().max(500).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.start_time && val.end_time && val.start_time >= val.end_time) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end_time'],
        message: 'end_time must be later than start_time.',
      });
    }
  });

export const quickCreateEventBodySchema = z
  .object({
    org_id: z.string().uuid().optional(),
    title: z.string().trim().min(3).max(200),
    type: eventTypeSchema,
    event_date: isoDateSchema,
    venue_name: z.string().trim().max(250).optional().nullable(),
    municipality: z.string().trim().max(120).optional().nullable(),
    province: z.string().trim().max(120).optional().nullable(),
    start_time: timeStringSchema.optional().nullable(),
    end_time: timeStringSchema.optional().nullable(),
    hosting_organization: z.string().trim().max(200).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.start_time && val.end_time && val.start_time >= val.end_time) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end_time'],
        message: 'end_time must be later than start_time.',
      });
    }
  });

export const completeEventDetailsBodySchema = z
  .object({
    title: z.string().trim().min(3).max(200).optional(),
    type: eventTypeSchema.optional(),
    event_date: isoDateSchema.optional(),
    start_time: timeStringSchema.optional().nullable(),
    end_time: timeStringSchema.optional().nullable(),
    address: z.string().trim().max(500).optional().nullable(),
    description: z.string().trim().max(4000).optional().nullable(),
    image_url: z.string().max(2000000).optional().nullable(),
    status_action: z.enum(['draft', 'pending_setup', 'scheduled', 'publish']).optional(),
    is_public: z.boolean().optional(),
    visibility: eventVisibilitySchema.optional(),
    hosting_organization: z.string().trim().max(200).optional().nullable(),
    extra_data: z.record(z.string(), z.unknown()).optional(),
    assigned_staff_ids: z.array(z.string().uuid()).max(100).optional(),
    coverage_area_id: z.string().uuid().optional().nullable(),
    coverage_area_psgc_code: z.string().trim().max(64).optional().nullable(),
    coverage_area_boundary_id: z.string().trim().max(160).optional().nullable(),
    coverage_area_name: z.string().trim().max(200).optional().nullable(),
    coverage_area_province: z.string().trim().max(120).optional().nullable(),
    coverage_area_municipality: z.string().trim().max(120).optional().nullable(),
    coverage_area_barangay: z.string().trim().max(120).optional().nullable(),
    coverage_area_normalized_key: z.string().trim().max(255).optional().nullable(),
    latitude: z.number().min(-90).max(90).optional().nullable(),
    longitude: z.number().min(-180).max(180).optional().nullable(),
    map_location_label: z.string().trim().max(300).optional().nullable(),
    map_place_id: z.string().trim().max(255).optional().nullable(),
    map_address: z.string().trim().max(500).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.start_time && val.end_time && val.start_time >= val.end_time) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end_time'],
        message: 'end_time must be later than start_time.',
      });
    }
  });

export const updateEventBodySchema = z
  .object({
    title: z.string().trim().min(3).max(200).optional(),
    address: z.string().trim().min(1).max(500).optional().nullable(),
    type: eventTypeSchema.optional(),
    event_date: isoDateSchema.optional(),
    start_time: timeStringSchema.optional().nullable(),
    end_time: timeStringSchema.optional().nullable(),
    description: z.string().trim().max(4000).optional().nullable(),
    image_url: z.string().max(2000000).optional().nullable(),
    extra_data: z.record(z.string(), z.unknown()).optional(),
    status: eventStatusSchema.optional(),
    setup_status: eventSetupStatusSchema.optional(),
    setup_completed_at: z.string().datetime().optional().nullable(),
    creation_method: eventCreationMethodSchema.optional(),
    plotting_calendar_id: z.string().uuid().optional().nullable(),
    hosting_organization: z.string().trim().max(200).optional().nullable(),
    visibility: eventVisibilitySchema.optional(),
    completed_at: z.string().datetime().optional().nullable(),
    actual_collected_bags: z.number().int().min(0).max(100000).optional().nullable(),
    actual_donors: z.number().int().min(0).max(100000).optional().nullable(),
    wastage_units: z.number().int().min(0).max(100000).optional().nullable(),
    post_event_notes: z.string().trim().max(4000).optional().nullable(),
    post_event_attachments: z.array(z.string().max(2000)).max(20).optional(),
    is_public: z.boolean().optional(),
    coverage_area_id: z.string().uuid().optional().nullable(),
    coverage_area_psgc_code: z.string().trim().max(64).optional().nullable(),
    coverage_area_boundary_id: z.string().trim().max(160).optional().nullable(),
    coverage_area_name: z.string().trim().max(200).optional().nullable(),
    coverage_area_province: z.string().trim().max(120).optional().nullable(),
    coverage_area_municipality: z.string().trim().max(120).optional().nullable(),
    coverage_area_barangay: z.string().trim().max(120).optional().nullable(),
    coverage_area_normalized_key: z.string().trim().max(255).optional().nullable(),
    latitude: z.number().min(-90).max(90).optional().nullable(),
    longitude: z.number().min(-180).max(180).optional().nullable(),
    map_location_label: z.string().trim().max(300).optional().nullable(),
    map_place_id: z.string().trim().max(255).optional().nullable(),
    map_address: z.string().trim().max(500).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.start_time && val.end_time && val.start_time >= val.end_time) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end_time'],
        message: 'end_time must be later than start_time.',
      });
    }
  });

export const eventStatusBodySchema = z.object({
  status: eventStatusSchema,
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const cancelEventBodySchema = z.object({
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const eventResultsBodySchema = z
  .object({
    actual_collected_bags: z.number().int().min(0).max(100000),
    actual_donors: z.number().int().min(0).max(100000),
    wastage_units: z.number().int().min(0).max(100000).optional(),
    post_event_notes: z.string().trim().max(4000).optional().nullable(),
    post_event_attachments: z.array(z.string().max(2000)).max(20).optional(),
    mark_as_completed: z.boolean().optional(),
  })
  .superRefine((val, ctx) => {
    if ((val.wastage_units ?? 0) > val.actual_collected_bags) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['wastage_units'],
        message: 'wastage_units cannot exceed actual_collected_bags.',
      });
    }
  });

export const assignStaffBodySchema = z.object({
  event_id: z.string().uuid().optional(),
  user_id: z.string().uuid(),
  assignment_role: z.enum(['lead', 'coordinator', 'staff', 'volunteer']),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const applyParticipantBodySchema = z.object({
  event_id: z.string().uuid().optional(),
  participant_type: z.enum(['user', 'donor']),
  participant_user_id: z.string().uuid().optional().nullable(),
  participant_donor_id: z.string().uuid().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const updateParticipantStatusBodySchema = z.object({
  event_id: z.string().uuid().optional(),
  participant_id: z.string().uuid().optional(),
  status: z.enum(['applied', 'confirmed', 'participated', 'donated', 'no_show', 'cancelled']),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const bulkUpdateParticipantStatusBodySchema = z.object({
  event_id: z.string().uuid().optional(),
  participant_ids: z.array(z.string().uuid()).min(1).max(100),
  status: z.enum(['applied', 'confirmed', 'participated', 'donated', 'no_show', 'cancelled']),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const plottingCalendarListQuerySchema = z.object({
  org_id: z.string().uuid().optional(),
  status: z.string().max(100).optional(),
  statuses: z.string().max(100).optional(),
  search: z.string().trim().max(200).optional(),
  limit: z
    .string()
    .regex(/^\d+$/)
    .transform((v) => Number.parseInt(v, 10))
    .refine((v) => v >= 1 && v <= 200, { message: 'limit must be between 1 and 200' })
    .optional(),
  offset: z
    .string()
    .regex(/^\d+$/)
    .transform((v) => Number.parseInt(v, 10))
    .optional(),
});

export const plottingCalendarSlotSchema = z
  .object({
    label: z.string().trim().max(120).optional(),
    start_time: timeStringSchema,
    end_time: timeStringSchema,
  })
  .superRefine((v, ctx) => {
    if (v.start_time >= v.end_time) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end_time'],
        message: 'end_time must be later than start_time.',
      });
    }
  });

export const createPlottingCalendarBodySchema = z.object({
  org_id: z.string().uuid().optional(),
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  allowed_dates: z.array(isoDateSchema).max(366).optional().default([]),
  allowed_time_slots: z.array(plottingCalendarSlotSchema).max(50).optional().default([]),
  allowed_event_types: z.array(eventTypeSchema).min(1),
  max_events_per_date: z.number().int().positive().max(100).optional().nullable(),
  max_events_per_slot: z.number().int().positive().max(100).optional().nullable(),
  access_type: plottingAccessTypeSchema.optional(),
  allowed_user_ids: z.array(z.string().uuid()).max(500).optional(),
  allowed_organization_ids: z.array(z.string().uuid()).max(200).optional(),
  share_token: z.string().trim().min(6).max(128).optional().nullable(),
  expires_at: z.string().datetime().optional().nullable(),
  status: plottingCalendarStatusSchema.optional(),
});

export const updatePlottingCalendarBodySchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  allowed_dates: z.array(isoDateSchema).max(366).optional(),
  allowed_time_slots: z.array(plottingCalendarSlotSchema).max(50).optional(),
  allowed_event_types: z.array(eventTypeSchema).min(1).optional(),
  max_events_per_date: z.number().int().positive().max(100).optional().nullable(),
  max_events_per_slot: z.number().int().positive().max(100).optional().nullable(),
  access_type: plottingAccessTypeSchema.optional(),
  allowed_user_ids: z.array(z.string().uuid()).max(500).optional(),
  allowed_organization_ids: z.array(z.string().uuid()).max(200).optional(),
  share_token: z.string().trim().min(6).max(128).optional().nullable(),
  expires_at: z.string().datetime().optional().nullable(),
  status: plottingCalendarStatusSchema.optional(),
});

export const availabilityQuerySchema = z.object({
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});

export const availabilitySlotBodySchema = z
  .object({
    label: z.string().trim().max(120).optional().nullable(),
    starts_at: timeStringSchema,
    ends_at: timeStringSchema,
    status: plottingSlotStatusSchema.optional(),
    max_events_for_slot: z.number().int().positive().max(100).optional().nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.starts_at >= v.ends_at) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ends_at'],
        message: 'ends_at must be later than starts_at.',
      });
    }
  });

export const availabilityDayBodySchema = z
  .object({
    date: isoDateSchema,
    status: plottingDayStatusSchema.optional(),
    availability_mode: plottingAvailabilityModeSchema.optional(),
    flexible_starts_at: timeStringSchema.optional().nullable(),
    flexible_ends_at: timeStringSchema.optional().nullable(),
    max_events_for_day: z.number().int().positive().max(100).optional().nullable(),
    notes: z.string().trim().max(1000).optional().nullable(),
    slots: z.array(availabilitySlotBodySchema).max(50).optional(),
  })
  .superRefine((v, ctx) => {
    const mode = v.availability_mode ?? ((v.slots?.length ?? 0) > 0 ? 'slots' : 'flexible');
    if (mode === 'slots' && (!v.slots || v.slots.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['slots'],
        message: 'At least one slot is required when availability_mode is slots.',
      });
    }
    const start = v.flexible_starts_at ?? '08:00';
    const end = v.flexible_ends_at ?? '17:00';
    if (mode === 'flexible' && start >= end) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['flexible_ends_at'],
        message: 'flexible_ends_at must be later than flexible_starts_at.',
      });
    }
  });

export const saveAvailabilityBodySchema = z.object({
  days: z.array(availabilityDayBodySchema).min(1).max(366),
  replace_existing: z.boolean().optional(),
});

export const plotEventBodySchema = z
  .object({
    title: z.string().trim().min(3).max(200),
    type: eventTypeSchema,
    event_date: isoDateSchema,
    start_time: timeStringSchema,
    end_time: timeStringSchema,
    address: z.string().trim().max(500).optional().nullable(),
    description: z.string().trim().max(4000).optional().nullable(),
    hosting_organization: z.string().trim().max(200).optional().nullable(),
    coverage_area_id: z.string().uuid().optional().nullable(),
    coverage_area_psgc_code: z.string().trim().max(64).optional().nullable(),
    coverage_area_boundary_id: z.string().trim().max(160).optional().nullable(),
    coverage_area_name: z.string().trim().max(200).optional().nullable(),
    coverage_area_province: z.string().trim().max(120).optional().nullable(),
    coverage_area_municipality: z.string().trim().max(120).optional().nullable(),
    coverage_area_barangay: z.string().trim().max(120).optional().nullable(),
    coverage_area_normalized_key: z.string().trim().max(255).optional().nullable(),
    extra_data: z.record(z.string(), z.unknown()).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.start_time >= v.end_time) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end_time'],
        message: 'end_time must be later than start_time.',
      });
    }
  });

export const verifySharedAccessBodySchema = z.object({
  access_code: z.string().trim().min(1).max(64).transform((s) => s.toUpperCase()),
  full_name: z.string().trim().min(2).max(160),
  geographic_area: z.record(z.string(), z.unknown()),
});

export const publicPlotEventBodySchema = z
  .object({
    access_code: z.string().trim().max(64).optional().nullable(),
    title: z.string().trim().min(3).max(200),
    type: eventTypeSchema,
    event_date: isoDateSchema,
    start_time: timeStringSchema,
    end_time: timeStringSchema,
    address: z.string().trim().max(500).optional().nullable(),
    description: z.string().trim().max(4000).optional().nullable(),
    target_donations: z.number().int().positive().max(100000).optional().nullable(),
    visitor_name: z.string().trim().min(2).max(160),
    visitor_address: z.string().trim().max(500).optional().or(z.literal('')),
    organization_name: z.string().trim().max(200).optional().nullable(),
    contact_number: z.string().trim().max(64).optional().nullable(),
    email: z.string().email().max(254).or(z.literal('')).optional().nullable(),
    coverage_area_id: z.string().uuid().optional().nullable(),
    coverage_area_province: z.string().trim().max(120).optional().nullable(),
    coverage_area_municipality: z.string().trim().max(120).optional().nullable(),
    coverage_area_barangay: z.string().trim().max(120).optional().nullable(),
    coverage_area_psgc_code: z.string().trim().max(64).optional().nullable(),
    coverage_area_name: z.string().trim().max(200).optional().nullable(),
    coverage_area_boundary_id: z.string().trim().max(160).optional().nullable(),
    coverage_area_normalized_key: z.string().trim().max(255).optional().nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.start_time >= v.end_time) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end_time'],
        message: 'end_time must be later than start_time.',
      });
    }
  });

export function toValidator<T>(schema: z.ZodType<T>) {
  return {
    validate: (payload: unknown) => {
      const parsed = schema.safeParse(payload);
      if (!parsed.success) {
        return { success: false as const, error: parsed.error.issues };
      }
      return { success: true as const, data: parsed.data };
    },
  };
}
