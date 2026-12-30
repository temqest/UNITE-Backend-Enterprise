"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getEventByIdController = getEventByIdController;
exports.quickCreateEventController = quickCreateEventController;
exports.createEventController = createEventController;
exports.createManualEventController = createManualEventController;
exports.getEventsController = getEventsController;
exports.completeEventDetailsController = completeEventDetailsController;
exports.patchEventStatusController = patchEventStatusController;
exports.publishEventController = publishEventController;
exports.getPublicEventsController = getPublicEventsController;
exports.updateEventController = updateEventController;
exports.deleteEventController = deleteEventController;
exports.deprecatedEventWorkflowController = deprecatedEventWorkflowController;
const event_service_1 = require("../../../../services/events/event.service");
const database_config_1 = require("../../../../config/database.config");
const factory_1 = require("../../../../repositories/factory");
const supabase_client_1 = require("../../../../lib/supabase/supabase.client");
const events_validator_1 = require("../../validators/events/events.validator");
const eventService = new event_service_1.EventService(supabase_client_1.supabaseServer);
const eventsPgRepo = (0, factory_1.createEventsRepository)();
function isAwsPostgres() {
    return (0, database_config_1.getDatabaseConfig)().provider === 'aws_postgres';
}
function sendError(res, statusCode, error) {
    res.status(statusCode).json({ success: false, error });
}
function toActor(user) {
    return {
        id: user.id,
        org_id: user.org_id ?? '',
        role: {
            type: user.role?.type ?? 'staff',
            permissions: user.role?.permissions ?? [],
        },
        geographic_area: user.geographic_area ?? null,
        is_active: user.is_active !== false,
    };
}
function parseStringArray(input) {
    if (Array.isArray(input)) {
        return input.filter((item) => typeof item === 'string');
    }
    if (typeof input === 'string') {
        return input
            .split(',')
            .map((item) => item.trim())
            .filter((item) => item.length > 0);
    }
    return undefined;
}
function requireAuthedOrgUser(req, res) {
    if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
        sendError(res, 401, {
            code: 'UNAUTHORIZED',
            message: 'Active authenticated organization user required.',
        });
        return null;
    }
    return req.user;
}
function getEventId(req) {
    return req.params?.eventId ?? req.params?.id ?? null;
}
function statusCodeForError(code) {
    if (!code)
        return 400;
    if (code === 'PERMISSION_DENIED' || code === 'UNAUTHORIZED_ACCESS')
        return 403;
    if (code === 'EVENT_NOT_FOUND' || code === 'EVENT_NOT_VISIBLE')
        return 404;
    return 400;
}
async function getEventByIdController(req, res) {
    try {
        const user = requireAuthedOrgUser(req, res);
        if (!user)
            return;
        const eventId = getEventId(req);
        if (!eventId) {
            sendError(res, 400, { code: 'EVENT_ID_REQUIRED', message: 'id path parameter is required.' });
            return;
        }
        const result = isAwsPostgres()
            ? await eventsPgRepo.getEventById(eventId, toActor(user))
            : await eventService.getEventById(eventId, toActor(user));
        if (result.error || !result.data) {
            const code = result.error?.code ?? 'EVENT_NOT_FOUND';
            sendError(res, code === 'UNAUTHORIZED_ACCESS' ? 403 : 404, {
                code,
                message: result.error?.message ?? 'Event not found.',
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch {
        sendError(res, 500, {
            code: 'EVENT_GET_ERROR',
            message: 'Unexpected error while fetching event.',
        });
    }
}
async function quickCreateEventController(req, res) {
    try {
        const user = requireAuthedOrgUser(req, res);
        if (!user)
            return;
        const parsed = events_validator_1.quickCreateEventBodySchema.safeParse(req.body ?? {});
        if (!parsed.success) {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'Invalid quick create event payload.',
                details: parsed.error.issues,
            });
            return;
        }
        const actor = toActor(user);
        const result = isAwsPostgres()
            ? await eventsPgRepo.quickCreateEvent(actor, parsed.data)
            : await eventService.quickCreateEvent(actor, { ...parsed.data, org_id: user.org_id });
        if (result.error || !result.data) {
            sendError(res, statusCodeForError(result.error?.code), {
                code: result.error?.code ?? 'EVENT_QUICK_CREATE_FAILED',
                message: result.error?.message ?? 'Failed to quick create event.',
                details: result.error?.details,
            });
            return;
        }
        res.status(201).json({ success: true, data: result.data });
    }
    catch {
        sendError(res, 500, {
            code: 'EVENT_QUICK_CREATE_ERROR',
            message: 'Unexpected error while quick creating event.',
        });
    }
}
async function createEventController(req, res) {
    try {
        const user = requireAuthedOrgUser(req, res);
        if (!user)
            return;
        const validated = events_validator_1.createEventBodySchema.safeParse(req.body ?? {});
        if (!validated.success) {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'Invalid create event payload.',
                details: validated.error.issues,
            });
            return;
        }
        if (validated.data.creation_method === 'plotting_calendar') {
            sendError(res, 400, {
                code: 'PLOTTING_CALENDAR_ENDPOINT_REQUIRED',
                message: 'Use /api/v1/plotting-calendars/:id/plot-event to create plotting-calendar events.',
            });
            return;
        }
        const actor = toActor(user);
        const payload = {
            ...validated.data,
            org_id: user.org_id,
            creation_method: 'manual',
            extra_data: validated.data.extra_data ?? {},
        };
        const result = isAwsPostgres()
            ? await eventsPgRepo.createEvent(actor, payload)
            : await eventService.createEvent(actor, payload);
        if (result.error || !result.data) {
            sendError(res, statusCodeForError(result.error?.code), {
                code: result.error?.code ?? 'EVENT_CREATE_FAILED',
                message: result.error?.message ?? 'Failed to create event.',
                details: result.error?.details,
            });
            return;
        }
        res.status(201).json({ success: true, data: result.data });
    }
    catch {
        sendError(res, 500, {
            code: 'EVENT_CREATE_ERROR',
            message: 'Unexpected error while creating event.',
        });
    }
}
async function createManualEventController(req, res) {
    return createEventController(req, res);
}
async function getEventsController(req, res) {
    try {
        const user = requireAuthedOrgUser(req, res);
        if (!user)
            return;
        const query = req.query ?? {};
        const statusQuery = query.statuses ?? query.status;
        const typeQuery = query.types ?? query.type;
        const includePublic = query.include_public === 'true' || query.include_public === true;
        const filter = {
            org_id: user.org_id,
            statuses: parseStringArray(statusQuery),
            setup_statuses: parseStringArray(query.setup_status ?? query.setup_statuses),
            creation_methods: parseStringArray(query.creation_method ?? query.creation_methods),
            types: parseStringArray(typeQuery),
            from_date: typeof query.from_date === 'string' ? query.from_date : undefined,
            to_date: typeof query.to_date === 'string' ? query.to_date : undefined,
            requested_by_user_id: typeof query.requested_by_user_id === 'string' ? query.requested_by_user_id : undefined,
            include_public: includePublic,
            hosting_organization: typeof query.hosting_organization === 'string' ? query.hosting_organization : undefined,
            search: typeof query.search === 'string' ? query.search : undefined,
            limit: typeof query.limit === 'number' ? query.limit : typeof query.limit === 'string' ? Number(query.limit) : undefined,
            offset: typeof query.offset === 'number' ? query.offset : typeof query.offset === 'string' ? Number(query.offset) : undefined,
        };
        const actor = toActor(user);
        const result = isAwsPostgres()
            ? await eventsPgRepo.listEvents(actor, filter)
            : await eventService.listEvents(actor, { ...filter, include_public: false });
        if (result.error || !result.data) {
            sendError(res, statusCodeForError(result.error?.code), {
                code: result.error?.code ?? 'EVENT_LIST_FAILED',
                message: result.error?.message ?? 'Failed to fetch events.',
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch {
        sendError(res, 500, {
            code: 'EVENT_LIST_ERROR',
            message: 'Unexpected error while fetching events.',
        });
    }
}
async function completeEventDetailsController(req, res) {
    try {
        const user = requireAuthedOrgUser(req, res);
        if (!user)
            return;
        const eventId = getEventId(req);
        if (!eventId) {
            sendError(res, 400, { code: 'EVENT_ID_REQUIRED', message: 'eventId path parameter is required.' });
            return;
        }
        const validated = events_validator_1.completeEventDetailsBodySchema.safeParse(req.body ?? {});
        if (!validated.success) {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'Invalid complete event details payload.',
                details: validated.error.issues,
            });
            return;
        }
        const actor = toActor(user);
        const result = isAwsPostgres()
            ? await eventsPgRepo.completeEventDetails(actor, eventId, validated.data)
            : await eventService.completeEventDetails(actor, eventId, validated.data);
        if (result.error || !result.data) {
            sendError(res, statusCodeForError(result.error?.code), {
                code: result.error?.code ?? 'EVENT_COMPLETE_DETAILS_FAILED',
                message: result.error?.message ?? 'Failed to save event details.',
                details: result.error?.details,
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch {
        sendError(res, 500, {
            code: 'EVENT_COMPLETE_DETAILS_ERROR',
            message: 'Unexpected error while saving event details.',
        });
    }
}
async function patchEventStatusController(req, res) {
    try {
        const user = requireAuthedOrgUser(req, res);
        if (!user)
            return;
        const eventId = getEventId(req);
        if (!eventId) {
            sendError(res, 400, { code: 'EVENT_ID_REQUIRED', message: 'eventId path parameter is required.' });
            return;
        }
        const validated = events_validator_1.eventStatusBodySchema.safeParse(req.body ?? {});
        if (!validated.success) {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'Invalid event status payload.',
                details: validated.error.issues,
            });
            return;
        }
        const actor = toActor(user);
        const result = isAwsPostgres()
            ? await eventsPgRepo.setEventStatus(actor, eventId, validated.data)
            : await eventService.setEventStatus(actor, eventId, validated.data);
        if (result.error || !result.data) {
            sendError(res, statusCodeForError(result.error?.code), {
                code: result.error?.code ?? 'EVENT_STATUS_UPDATE_FAILED',
                message: result.error?.message ?? 'Failed to update event status.',
                details: result.error?.details,
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch {
        sendError(res, 500, {
            code: 'EVENT_STATUS_UPDATE_ERROR',
            message: 'Unexpected error while updating event status.',
        });
    }
}
async function publishEventController(req, res) {
    try {
        const user = requireAuthedOrgUser(req, res);
        if (!user)
            return;
        const eventId = getEventId(req);
        if (!eventId) {
            sendError(res, 400, { code: 'EVENT_ID_REQUIRED', message: 'eventId path parameter is required.' });
            return;
        }
        const actor = toActor(user);
        const result = isAwsPostgres()
            ? await eventsPgRepo.setEventStatus(actor, eventId, { status: 'published' })
            : await eventService.publishEvent(actor, eventId);
        if (result.error || !result.data) {
            sendError(res, statusCodeForError(result.error?.code), {
                code: result.error?.code ?? 'EVENT_PUBLISH_FAILED',
                message: result.error?.message ?? 'Failed to publish event.',
                details: result.error?.details,
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch {
        sendError(res, 500, {
            code: 'EVENT_PUBLISH_ERROR',
            message: 'Unexpected error while publishing event.',
        });
    }
}
async function getPublicEventsController(req, res) {
    try {
        const query = req.query ?? {};
        const typeQuery = query.types ?? query.type;
        const filter = {
            from_date: typeof query.from_date === 'string' ? query.from_date : undefined,
            to_date: typeof query.to_date === 'string' ? query.to_date : undefined,
            types: parseStringArray(typeQuery),
            search: typeof query.search === 'string' ? query.search : undefined,
            limit: typeof query.limit === 'number' ? query.limit : typeof query.limit === 'string' ? Number(query.limit) : undefined,
            offset: typeof query.offset === 'number' ? query.offset : typeof query.offset === 'string' ? Number(query.offset) : undefined,
            province: typeof query.province === 'string' ? query.province : undefined,
            city: typeof query.city === 'string' ? query.city : undefined,
        };
        const result = isAwsPostgres()
            ? await eventsPgRepo.listPublicEvents(filter)
            : await eventService.listPublicEvents(filter);
        if (result.error || !result.data) {
            sendError(res, 400, {
                code: result.error?.code ?? 'PUBLIC_EVENT_LIST_FAILED',
                message: result.error?.message ?? 'Failed to fetch public events.',
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch {
        sendError(res, 500, {
            code: 'PUBLIC_EVENT_LIST_ERROR',
            message: 'Unexpected error while fetching public events.',
        });
    }
}
async function updateEventController(req, res) {
    try {
        const user = requireAuthedOrgUser(req, res);
        if (!user)
            return;
        const eventId = getEventId(req);
        if (!eventId) {
            sendError(res, 400, { code: 'EVENT_ID_REQUIRED', message: 'eventId path parameter is required.' });
            return;
        }
        const validated = events_validator_1.updateEventBodySchema.safeParse(req.body ?? {});
        if (!validated.success) {
            sendError(res, 400, {
                code: 'VALIDATION_ERROR',
                message: 'Invalid update event payload.',
                details: validated.error.issues,
            });
            return;
        }
        const actor = toActor(user);
        const result = isAwsPostgres()
            ? await eventsPgRepo.updateEvent(actor, eventId, validated.data)
            : await eventService.updateEvent(actor, eventId, validated.data);
        if (result.error || !result.data) {
            sendError(res, statusCodeForError(result.error?.code), {
                code: result.error?.code ?? 'EVENT_UPDATE_FAILED',
                message: result.error?.message ?? 'Failed to update event.',
                details: result.error?.details,
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch {
        sendError(res, 500, {
            code: 'EVENT_UPDATE_ERROR',
            message: 'Unexpected error while updating event.',
        });
    }
}
async function deleteEventController(req, res) {
    try {
        const user = requireAuthedOrgUser(req, res);
        if (!user)
            return;
        const eventId = getEventId(req);
        if (!eventId) {
            sendError(res, 400, { code: 'EVENT_ID_REQUIRED', message: 'eventId path parameter is required.' });
            return;
        }
        const actor = toActor(user);
        const result = isAwsPostgres()
            ? await eventsPgRepo.deleteEvent(actor, eventId)
            : await eventService.deleteEvent(actor, eventId);
        if (result.error) {
            sendError(res, statusCodeForError(result.error.code), {
                code: result.error.code,
                message: result.error.message,
            });
            return;
        }
        res.status(200).json({ success: true, data: null });
    }
    catch {
        sendError(res, 500, {
            code: 'EVENT_DELETE_ERROR',
            message: 'Unexpected error while deleting event.',
        });
    }
}
async function deprecatedEventWorkflowController(_req, res) {
    res.status(410).json({
        success: false,
        error: {
            code: 'EVENT_WORKFLOW_DEPRECATED',
            message: 'Approve, reject, and reschedule review actions are deprecated. Use complete-details, publish, or status updates instead.',
        },
    });
}
