"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.publicPlotEventBodySchema = exports.verifySharedAccessBodySchema = exports.plotEventBodySchema = exports.saveAvailabilityBodySchema = exports.availabilityDayBodySchema = exports.availabilitySlotBodySchema = exports.availabilityQuerySchema = exports.updatePlottingCalendarBodySchema = exports.createPlottingCalendarBodySchema = exports.plottingCalendarSlotSchema = exports.plottingCalendarListQuerySchema = exports.bulkUpdateParticipantStatusBodySchema = exports.updateParticipantStatusBodySchema = exports.applyParticipantBodySchema = exports.assignStaffBodySchema = exports.eventResultsBodySchema = exports.cancelEventBodySchema = exports.eventStatusBodySchema = exports.updateEventBodySchema = exports.completeEventDetailsBodySchema = exports.quickCreateEventBodySchema = exports.createEventBodySchema = exports.eventsListQuerySchema = exports.shareTokenParamSchema = exports.participantParamSchema = exports.uuidParamSchema = exports.isoDateSchema = exports.timeStringSchema = exports.plottingAvailabilityModeSchema = exports.plottingSlotStatusSchema = exports.plottingDayStatusSchema = exports.plottingAccessTypeSchema = exports.plottingCalendarStatusSchema = exports.eventVisibilitySchema = exports.eventCreationMethodSchema = exports.eventSetupStatusSchema = exports.eventStatusSchema = exports.eventTypeSchema = void 0;
exports.toValidator = toValidator;
const zod_1 = require("zod");
const constants_1 = require("../../../../models/events/constants");
exports.eventTypeSchema = zod_1.z.enum(constants_1.EVENT_TYPES);
exports.eventStatusSchema = zod_1.z.enum(constants_1.EVENT_STATUSES);
exports.eventSetupStatusSchema = zod_1.z.enum(constants_1.EVENT_SETUP_STATUSES);
exports.eventCreationMethodSchema = zod_1.z.enum(constants_1.EVENT_CREATION_METHODS);
exports.eventVisibilitySchema = zod_1.z.enum(constants_1.EVENT_VISIBILITIES);
exports.plottingCalendarStatusSchema = zod_1.z.enum(constants_1.PLOTTING_CALENDAR_STATUSES);
exports.plottingAccessTypeSchema = zod_1.z.enum(constants_1.ACCESS_TYPES);
exports.plottingDayStatusSchema = zod_1.z.enum(constants_1.DAY_STATUSES);
exports.plottingSlotStatusSchema = zod_1.z.enum(constants_1.SLOT_STATUSES);
exports.plottingAvailabilityModeSchema = zod_1.z.enum(constants_1.AVAILABILITY_MODES);
exports.timeStringSchema = zod_1.z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, {
    message: 'Time must be in HH:MM or HH:MM:SS format.',
});
exports.isoDateSchema = zod_1.z.string().date({ message: 'Date must be in YYYY-MM-DD format.' });
exports.uuidParamSchema = zod_1.z.object({
    id: zod_1.z.string().uuid({ message: 'id must be a valid UUID' }),
});
exports.participantParamSchema = zod_1.z.object({
    id: zod_1.z.string().uuid({ message: 'id must be a valid UUID' }),
    participantId: zod_1.z.string().uuid({ message: 'participantId must be a valid UUID' }),
});
exports.shareTokenParamSchema = zod_1.z.object({
    shareToken: zod_1.z.string().trim().min(6).max(128),
});
exports.eventsListQuerySchema = zod_1.z.object({
    limit: zod_1.z
        .string()
        .regex(/^\d+$/, { message: 'limit must be a positive integer string' })
        .transform((value) => Number.parseInt(value, 10))
        .refine((value) => value >= 1 && value <= 100, { message: 'limit must be between 1 and 100' })
        .optional(),
    offset: zod_1.z
        .string()
        .regex(/^\d+$/, { message: 'offset must be a non-negative integer string' })
        .transform((value) => Number.parseInt(value, 10))
        .optional(),
    status: zod_1.z.string().max(200).optional(),
    statuses: zod_1.z.string().max(200).optional(),
    setup_status: zod_1.z.string().max(100).optional(),
    setup_statuses: zod_1.z.string().max(100).optional(),
    creation_method: zod_1.z.string().max(100).optional(),
    creation_methods: zod_1.z.string().max(100).optional(),
    type: zod_1.z.string().max(100).optional(),
    types: zod_1.z.string().max(100).optional(),
    from_date: exports.isoDateSchema.optional(),
    to_date: exports.isoDateSchema.optional(),
    province: zod_1.z.string().trim().max(120).optional(),
    city: zod_1.z.string().trim().max(120).optional(),
    hosting_organization: zod_1.z.string().trim().max(200).optional(),
    requested_by_user_id: zod_1.z.string().uuid().optional(),
    search: zod_1.z.string().trim().max(200).optional(),
    include_public: zod_1.z.union([zod_1.z.literal('true'), zod_1.z.literal('false')]).optional(),
    include_archived: zod_1.z.union([zod_1.z.literal('true'), zod_1.z.literal('false')]).optional(),
});
exports.createEventBodySchema = zod_1.z
    .object({
    org_id: zod_1.z.string().uuid().optional(),
    title: zod_1.z.string().trim().min(3).max(200),
    address: zod_1.z.string().trim().min(1).max(500).optional().nullable(),
    type: exports.eventTypeSchema,
    event_date: exports.isoDateSchema,
    start_time: exports.timeStringSchema.optional().nullable(),
    end_time: exports.timeStringSchema.optional().nullable(),
    description: zod_1.z.string().trim().max(4000).optional().nullable(),
    image_url: zod_1.z.string().url().max(2000).optional().nullable(),
    extra_data: zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()).optional(),
    status: exports.eventStatusSchema.optional(),
    setup_status: exports.eventSetupStatusSchema.optional(),
    setup_completed_at: zod_1.z.string().datetime().optional().nullable(),
    creation_method: exports.eventCreationMethodSchema.optional(),
    plotting_calendar_id: zod_1.z.string().uuid().optional().nullable(),
    hosting_organization: zod_1.z.string().trim().max(200).optional().nullable(),
    visibility: exports.eventVisibilitySchema.optional(),
    requested_by_user_id: zod_1.z.string().uuid().optional().nullable(),
    is_public: zod_1.z.boolean().optional(),
    coverage_area_id: zod_1.z.string().uuid().optional().nullable(),
    coverage_area_psgc_code: zod_1.z.string().trim().max(64).optional().nullable(),
    coverage_area_boundary_id: zod_1.z.string().trim().max(160).optional().nullable(),
    coverage_area_name: zod_1.z.string().trim().max(200).optional().nullable(),
    coverage_area_province: zod_1.z.string().trim().max(120).optional().nullable(),
    coverage_area_municipality: zod_1.z.string().trim().max(120).optional().nullable(),
    coverage_area_barangay: zod_1.z.string().trim().max(120).optional().nullable(),
    coverage_area_normalized_key: zod_1.z.string().trim().max(255).optional().nullable(),
    latitude: zod_1.z.number().min(-90).max(90).optional().nullable(),
    longitude: zod_1.z.number().min(-180).max(180).optional().nullable(),
    map_location_label: zod_1.z.string().trim().max(300).optional().nullable(),
    map_place_id: zod_1.z.string().trim().max(255).optional().nullable(),
    map_address: zod_1.z.string().trim().max(500).optional().nullable(),
})
    .superRefine((val, ctx) => {
    if (val.start_time && val.end_time && val.start_time >= val.end_time) {
        ctx.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            path: ['end_time'],
            message: 'end_time must be later than start_time.',
        });
    }
});
exports.quickCreateEventBodySchema = zod_1.z
    .object({
    org_id: zod_1.z.string().uuid().optional(),
    title: zod_1.z.string().trim().min(3).max(200),
    type: exports.eventTypeSchema,
    event_date: exports.isoDateSchema,
    venue_name: zod_1.z.string().trim().max(250).optional().nullable(),
    municipality: zod_1.z.string().trim().max(120).optional().nullable(),
    province: zod_1.z.string().trim().max(120).optional().nullable(),
    start_time: exports.timeStringSchema.optional().nullable(),
    end_time: exports.timeStringSchema.optional().nullable(),
    hosting_organization: zod_1.z.string().trim().max(200).optional().nullable(),
})
    .superRefine((val, ctx) => {
    if (val.start_time && val.end_time && val.start_time >= val.end_time) {
        ctx.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            path: ['end_time'],
            message: 'end_time must be later than start_time.',
        });
    }
});
exports.completeEventDetailsBodySchema = zod_1.z
    .object({
    title: zod_1.z.string().trim().min(3).max(200).optional(),
    type: exports.eventTypeSchema.optional(),
    event_date: exports.isoDateSchema.optional(),
    start_time: exports.timeStringSchema.optional().nullable(),
    end_time: exports.timeStringSchema.optional().nullable(),
    address: zod_1.z.string().trim().max(500).optional().nullable(),
    description: zod_1.z.string().trim().max(4000).optional().nullable(),
    image_url: zod_1.z.string().max(2000000).optional().nullable(),
    status_action: zod_1.z.enum(['draft', 'pending_setup', 'scheduled', 'publish']).optional(),
    is_public: zod_1.z.boolean().optional(),
    visibility: exports.eventVisibilitySchema.optional(),
    hosting_organization: zod_1.z.string().trim().max(200).optional().nullable(),
    extra_data: zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()).optional(),
    assigned_staff_ids: zod_1.z.array(zod_1.z.string().uuid()).max(100).optional(),
    coverage_area_id: zod_1.z.string().uuid().optional().nullable(),
    coverage_area_psgc_code: zod_1.z.string().trim().max(64).optional().nullable(),
    coverage_area_boundary_id: zod_1.z.string().trim().max(160).optional().nullable(),
    coverage_area_name: zod_1.z.string().trim().max(200).optional().nullable(),
    coverage_area_province: zod_1.z.string().trim().max(120).optional().nullable(),
    coverage_area_municipality: zod_1.z.string().trim().max(120).optional().nullable(),
    coverage_area_barangay: zod_1.z.string().trim().max(120).optional().nullable(),
    coverage_area_normalized_key: zod_1.z.string().trim().max(255).optional().nullable(),
    latitude: zod_1.z.number().min(-90).max(90).optional().nullable(),
    longitude: zod_1.z.number().min(-180).max(180).optional().nullable(),
    map_location_label: zod_1.z.string().trim().max(300).optional().nullable(),
    map_place_id: zod_1.z.string().trim().max(255).optional().nullable(),
    map_address: zod_1.z.string().trim().max(500).optional().nullable(),
})
    .superRefine((val, ctx) => {
    if (val.start_time && val.end_time && val.start_time >= val.end_time) {
        ctx.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            path: ['end_time'],
            message: 'end_time must be later than start_time.',
        });
    }
});
exports.updateEventBodySchema = zod_1.z
    .object({
    title: zod_1.z.string().trim().min(3).max(200).optional(),
    address: zod_1.z.string().trim().min(1).max(500).optional().nullable(),
    type: exports.eventTypeSchema.optional(),
    event_date: exports.isoDateSchema.optional(),
    start_time: exports.timeStringSchema.optional().nullable(),
    end_time: exports.timeStringSchema.optional().nullable(),
    description: zod_1.z.string().trim().max(4000).optional().nullable(),
    image_url: zod_1.z.string().max(2000000).optional().nullable(),
    extra_data: zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()).optional(),
    status: exports.eventStatusSchema.optional(),
    setup_status: exports.eventSetupStatusSchema.optional(),
    setup_completed_at: zod_1.z.string().datetime().optional().nullable(),
    creation_method: exports.eventCreationMethodSchema.optional(),
    plotting_calendar_id: zod_1.z.string().uuid().optional().nullable(),
    hosting_organization: zod_1.z.string().trim().max(200).optional().nullable(),
    visibility: exports.eventVisibilitySchema.optional(),
    completed_at: zod_1.z.string().datetime().optional().nullable(),
    actual_collected_bags: zod_1.z.number().int().min(0).max(100000).optional().nullable(),
    actual_donors: zod_1.z.number().int().min(0).max(100000).optional().nullable(),
    wastage_units: zod_1.z.number().int().min(0).max(100000).optional().nullable(),
    post_event_notes: zod_1.z.string().trim().max(4000).optional().nullable(),
    post_event_attachments: zod_1.z.array(zod_1.z.string().max(2000)).max(20).optional(),
    is_public: zod_1.z.boolean().optional(),
    coverage_area_id: zod_1.z.string().uuid().optional().nullable(),
    coverage_area_psgc_code: zod_1.z.string().trim().max(64).optional().nullable(),
    coverage_area_boundary_id: zod_1.z.string().trim().max(160).optional().nullable(),
    coverage_area_name: zod_1.z.string().trim().max(200).optional().nullable(),
    coverage_area_province: zod_1.z.string().trim().max(120).optional().nullable(),
    coverage_area_municipality: zod_1.z.string().trim().max(120).optional().nullable(),
    coverage_area_barangay: zod_1.z.string().trim().max(120).optional().nullable(),
    coverage_area_normalized_key: zod_1.z.string().trim().max(255).optional().nullable(),
    latitude: zod_1.z.number().min(-90).max(90).optional().nullable(),
    longitude: zod_1.z.number().min(-180).max(180).optional().nullable(),
    map_location_label: zod_1.z.string().trim().max(300).optional().nullable(),
    map_place_id: zod_1.z.string().trim().max(255).optional().nullable(),
    map_address: zod_1.z.string().trim().max(500).optional().nullable(),
})
    .superRefine((val, ctx) => {
    if (val.start_time && val.end_time && val.start_time >= val.end_time) {
        ctx.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            path: ['end_time'],
            message: 'end_time must be later than start_time.',
        });
    }
});
exports.eventStatusBodySchema = zod_1.z.object({
    status: exports.eventStatusSchema,
    notes: zod_1.z.string().trim().max(1000).optional().nullable(),
});
exports.cancelEventBodySchema = zod_1.z.object({
    notes: zod_1.z.string().trim().max(1000).optional().nullable(),
});
exports.eventResultsBodySchema = zod_1.z
    .object({
    actual_collected_bags: zod_1.z.number().int().min(0).max(100000),
    actual_donors: zod_1.z.number().int().min(0).max(100000),
    wastage_units: zod_1.z.number().int().min(0).max(100000).optional(),
    post_event_notes: zod_1.z.string().trim().max(4000).optional().nullable(),
    post_event_attachments: zod_1.z.array(zod_1.z.string().max(2000)).max(20).optional(),
    mark_as_completed: zod_1.z.boolean().optional(),
})
    .superRefine((val, ctx) => {
    if ((val.wastage_units ?? 0) > val.actual_collected_bags) {
        ctx.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            path: ['wastage_units'],
            message: 'wastage_units cannot exceed actual_collected_bags.',
        });
    }
});
exports.assignStaffBodySchema = zod_1.z.object({
    event_id: zod_1.z.string().uuid().optional(),
    user_id: zod_1.z.string().uuid(),
    assignment_role: zod_1.z.enum(['lead', 'coordinator', 'staff', 'volunteer']),
    notes: zod_1.z.string().trim().max(1000).optional().nullable(),
});
exports.applyParticipantBodySchema = zod_1.z.object({
    event_id: zod_1.z.string().uuid().optional(),
    participant_type: zod_1.z.enum(['user', 'donor']),
    participant_user_id: zod_1.z.string().uuid().optional().nullable(),
    participant_donor_id: zod_1.z.string().uuid().optional().nullable(),
    notes: zod_1.z.string().trim().max(1000).optional().nullable(),
});
exports.updateParticipantStatusBodySchema = zod_1.z.object({
    event_id: zod_1.z.string().uuid().optional(),
    participant_id: zod_1.z.string().uuid().optional(),
    status: zod_1.z.enum(['applied', 'confirmed', 'participated', 'donated', 'no_show', 'cancelled']),
    notes: zod_1.z.string().trim().max(1000).optional().nullable(),
});
exports.bulkUpdateParticipantStatusBodySchema = zod_1.z.object({
    event_id: zod_1.z.string().uuid().optional(),
    participant_ids: zod_1.z.array(zod_1.z.string().uuid()).min(1).max(100),
    status: zod_1.z.enum(['applied', 'confirmed', 'participated', 'donated', 'no_show', 'cancelled']),
    notes: zod_1.z.string().trim().max(1000).optional().nullable(),
});
exports.plottingCalendarListQuerySchema = zod_1.z.object({
    org_id: zod_1.z.string().uuid().optional(),
    status: zod_1.z.string().max(100).optional(),
    statuses: zod_1.z.string().max(100).optional(),
    search: zod_1.z.string().trim().max(200).optional(),
    limit: zod_1.z
        .string()
        .regex(/^\d+$/)
        .transform((v) => Number.parseInt(v, 10))
        .refine((v) => v >= 1 && v <= 200, { message: 'limit must be between 1 and 200' })
        .optional(),
    offset: zod_1.z
        .string()
        .regex(/^\d+$/)
        .transform((v) => Number.parseInt(v, 10))
        .optional(),
});
exports.plottingCalendarSlotSchema = zod_1.z
    .object({
    label: zod_1.z.string().trim().max(120).optional(),
    start_time: exports.timeStringSchema,
    end_time: exports.timeStringSchema,
})
    .superRefine((v, ctx) => {
    if (v.start_time >= v.end_time) {
        ctx.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            path: ['end_time'],
            message: 'end_time must be later than start_time.',
        });
    }
});
exports.createPlottingCalendarBodySchema = zod_1.z.object({
    org_id: zod_1.z.string().uuid().optional(),
    title: zod_1.z.string().trim().min(3).max(200),
    description: zod_1.z.string().trim().max(2000).optional().nullable(),
    allowed_dates: zod_1.z.array(exports.isoDateSchema).max(366).optional().default([]),
    allowed_time_slots: zod_1.z.array(exports.plottingCalendarSlotSchema).max(50).optional().default([]),
    allowed_event_types: zod_1.z.array(exports.eventTypeSchema).min(1),
    max_events_per_date: zod_1.z.number().int().positive().max(100).optional().nullable(),
    max_events_per_slot: zod_1.z.number().int().positive().max(100).optional().nullable(),
    access_type: exports.plottingAccessTypeSchema.optional(),
    allowed_user_ids: zod_1.z.array(zod_1.z.string().uuid()).max(500).optional(),
    allowed_organization_ids: zod_1.z.array(zod_1.z.string().uuid()).max(200).optional(),
    share_token: zod_1.z.string().trim().min(6).max(128).optional().nullable(),
    expires_at: zod_1.z.string().datetime().optional().nullable(),
    status: exports.plottingCalendarStatusSchema.optional(),
});
exports.updatePlottingCalendarBodySchema = zod_1.z.object({
    title: zod_1.z.string().trim().min(3).max(200).optional(),
    description: zod_1.z.string().trim().max(2000).optional().nullable(),
    allowed_dates: zod_1.z.array(exports.isoDateSchema).max(366).optional(),
    allowed_time_slots: zod_1.z.array(exports.plottingCalendarSlotSchema).max(50).optional(),
    allowed_event_types: zod_1.z.array(exports.eventTypeSchema).min(1).optional(),
    max_events_per_date: zod_1.z.number().int().positive().max(100).optional().nullable(),
    max_events_per_slot: zod_1.z.number().int().positive().max(100).optional().nullable(),
    access_type: exports.plottingAccessTypeSchema.optional(),
    allowed_user_ids: zod_1.z.array(zod_1.z.string().uuid()).max(500).optional(),
    allowed_organization_ids: zod_1.z.array(zod_1.z.string().uuid()).max(200).optional(),
    share_token: zod_1.z.string().trim().min(6).max(128).optional().nullable(),
    expires_at: zod_1.z.string().datetime().optional().nullable(),
    status: exports.plottingCalendarStatusSchema.optional(),
});
exports.availabilityQuerySchema = zod_1.z.object({
    from: exports.isoDateSchema.optional(),
    to: exports.isoDateSchema.optional(),
});
exports.availabilitySlotBodySchema = zod_1.z
    .object({
    label: zod_1.z.string().trim().max(120).optional().nullable(),
    starts_at: exports.timeStringSchema,
    ends_at: exports.timeStringSchema,
    status: exports.plottingSlotStatusSchema.optional(),
    max_events_for_slot: zod_1.z.number().int().positive().max(100).optional().nullable(),
})
    .superRefine((v, ctx) => {
    if (v.starts_at >= v.ends_at) {
        ctx.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            path: ['ends_at'],
            message: 'ends_at must be later than starts_at.',
        });
    }
});
exports.availabilityDayBodySchema = zod_1.z
    .object({
    date: exports.isoDateSchema,
    status: exports.plottingDayStatusSchema.optional(),
    availability_mode: exports.plottingAvailabilityModeSchema.optional(),
    flexible_starts_at: exports.timeStringSchema.optional().nullable(),
    flexible_ends_at: exports.timeStringSchema.optional().nullable(),
    max_events_for_day: zod_1.z.number().int().positive().max(100).optional().nullable(),
    notes: zod_1.z.string().trim().max(1000).optional().nullable(),
    slots: zod_1.z.array(exports.availabilitySlotBodySchema).max(50).optional(),
})
    .superRefine((v, ctx) => {
    const mode = v.availability_mode ?? ((v.slots?.length ?? 0) > 0 ? 'slots' : 'flexible');
    if (mode === 'slots' && (!v.slots || v.slots.length === 0)) {
        ctx.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            path: ['slots'],
            message: 'At least one slot is required when availability_mode is slots.',
        });
    }
    const start = v.flexible_starts_at ?? '08:00';
    const end = v.flexible_ends_at ?? '17:00';
    if (mode === 'flexible' && start >= end) {
        ctx.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            path: ['flexible_ends_at'],
            message: 'flexible_ends_at must be later than flexible_starts_at.',
        });
    }
});
exports.saveAvailabilityBodySchema = zod_1.z.object({
    days: zod_1.z.array(exports.availabilityDayBodySchema).min(1).max(366),
    replace_existing: zod_1.z.boolean().optional(),
});
exports.plotEventBodySchema = zod_1.z
    .object({
    title: zod_1.z.string().trim().min(3).max(200),
    type: exports.eventTypeSchema,
    event_date: exports.isoDateSchema,
    start_time: exports.timeStringSchema,
    end_time: exports.timeStringSchema,
    address: zod_1.z.string().trim().max(500).optional().nullable(),
    description: zod_1.z.string().trim().max(4000).optional().nullable(),
    hosting_organization: zod_1.z.string().trim().max(200).optional().nullable(),
    coverage_area_id: zod_1.z.string().uuid().optional().nullable(),
    coverage_area_psgc_code: zod_1.z.string().trim().max(64).optional().nullable(),
    coverage_area_boundary_id: zod_1.z.string().trim().max(160).optional().nullable(),
    coverage_area_name: zod_1.z.string().trim().max(200).optional().nullable(),
    coverage_area_province: zod_1.z.string().trim().max(120).optional().nullable(),
    coverage_area_municipality: zod_1.z.string().trim().max(120).optional().nullable(),
    coverage_area_barangay: zod_1.z.string().trim().max(120).optional().nullable(),
    coverage_area_normalized_key: zod_1.z.string().trim().max(255).optional().nullable(),
    extra_data: zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()).optional(),
})
    .superRefine((v, ctx) => {
    if (v.start_time >= v.end_time) {
        ctx.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            path: ['end_time'],
            message: 'end_time must be later than start_time.',
        });
    }
});
exports.verifySharedAccessBodySchema = zod_1.z.object({
    access_code: zod_1.z.string().trim().min(1).max(64).transform((s) => s.toUpperCase()),
    full_name: zod_1.z.string().trim().min(2).max(160),
    geographic_area: zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()),
});
exports.publicPlotEventBodySchema = zod_1.z
    .object({
    access_code: zod_1.z.string().trim().max(64).optional().nullable(),
    title: zod_1.z.string().trim().min(3).max(200),
    type: exports.eventTypeSchema,
    event_date: exports.isoDateSchema,
    start_time: exports.timeStringSchema,
    end_time: exports.timeStringSchema,
    address: zod_1.z.string().trim().max(500).optional().nullable(),
    description: zod_1.z.string().trim().max(4000).optional().nullable(),
    target_donations: zod_1.z.number().int().positive().max(100000).optional().nullable(),
    visitor_name: zod_1.z.string().trim().min(2).max(160),
    visitor_address: zod_1.z.string().trim().max(500).optional().or(zod_1.z.literal('')),
    organization_name: zod_1.z.string().trim().max(200).optional().nullable(),
    contact_number: zod_1.z.string().trim().max(64).optional().nullable(),
    email: zod_1.z.string().email().max(254).or(zod_1.z.literal('')).optional().nullable(),
    coverage_area_id: zod_1.z.string().uuid().optional().nullable(),
    coverage_area_province: zod_1.z.string().trim().max(120).optional().nullable(),
    coverage_area_municipality: zod_1.z.string().trim().max(120).optional().nullable(),
    coverage_area_barangay: zod_1.z.string().trim().max(120).optional().nullable(),
    coverage_area_psgc_code: zod_1.z.string().trim().max(64).optional().nullable(),
    coverage_area_name: zod_1.z.string().trim().max(200).optional().nullable(),
    coverage_area_boundary_id: zod_1.z.string().trim().max(160).optional().nullable(),
    coverage_area_normalized_key: zod_1.z.string().trim().max(255).optional().nullable(),
})
    .superRefine((v, ctx) => {
    if (v.start_time >= v.end_time) {
        ctx.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            path: ['end_time'],
            message: 'end_time must be later than start_time.',
        });
    }
});
function toValidator(schema) {
    return {
        validate: (payload) => {
            const parsed = schema.safeParse(payload);
            if (!parsed.success) {
                return { success: false, error: parsed.error.issues };
            }
            return { success: true, data: parsed.data };
        },
    };
}
