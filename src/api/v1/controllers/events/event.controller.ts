import { EventService } from '../../../../services/events/event.service';
import type { EventActorContext, EventFilter } from '../../../../services/events/event.types';
import type { EventCreateInput, EventStatus, EventUpdateInput } from '../../../../models/events/types';
import { getDatabaseConfig } from '../../../../config/database.config';
import { createEventsRepository } from '../../../../repositories/factory';
import { supabaseServer } from '../../../../lib/supabase/supabase.client';
import {
  completeEventDetailsBodySchema,
  createEventBodySchema,
  eventStatusBodySchema,
  quickCreateEventBodySchema,
  updateEventBodySchema,
} from '../../validators/events/events.validator';

interface UserRole {
  type?: string;
  permissions?: string[];
}

interface AuthenticatedUser {
  id: string;
  org_id?: string;
  role?: UserRole;
  geographic_area?: Record<string, unknown> | null;
  is_active?: boolean;
}

interface Request {
  params?: Record<string, string | undefined>;
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
  user?: AuthenticatedUser;
}

interface Response {
  status: (code: number) => Response;
  json: (body: unknown) => void;
}

interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

const eventService = new EventService(supabaseServer);
const eventsPgRepo = createEventsRepository();

function isAwsPostgres(): boolean {
  return getDatabaseConfig().provider === 'aws_postgres';
}

function sendError(res: Response, statusCode: number, error: ApiError): void {
  res.status(statusCode).json({ success: false, error });
}

function toActor(user: AuthenticatedUser): EventActorContext {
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

function parseStringArray(input: unknown): string[] | undefined {
  if (Array.isArray(input)) {
    return input.filter((item): item is string => typeof item === 'string');
  }
  if (typeof input === 'string') {
    return input
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  return undefined;
}

function requireAuthedOrgUser(req: Request, res: Response): AuthenticatedUser | null {
  if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
    sendError(res, 401, {
      code: 'UNAUTHORIZED',
      message: 'Active authenticated organization user required.',
    });
    return null;
  }
  return req.user;
}

function getEventId(req: Request): string | null {
  return req.params?.eventId ?? req.params?.id ?? null;
}

function statusCodeForError(code?: string): number {
  if (!code) return 400;
  if (code === 'PERMISSION_DENIED' || code === 'UNAUTHORIZED_ACCESS') return 403;
  if (code === 'EVENT_NOT_FOUND' || code === 'EVENT_NOT_VISIBLE') return 404;
  return 400;
}

export async function getEventByIdController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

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
  } catch {
    sendError(res, 500, {
      code: 'EVENT_GET_ERROR',
      message: 'Unexpected error while fetching event.',
    });
  }
}

export async function quickCreateEventController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

    const parsed = quickCreateEventBodySchema.safeParse(req.body ?? {});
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
  } catch {
    sendError(res, 500, {
      code: 'EVENT_QUICK_CREATE_ERROR',
      message: 'Unexpected error while quick creating event.',
    });
  }
}

export async function createEventController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

    const validated = createEventBodySchema.safeParse(req.body ?? {});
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
    const payload: EventCreateInput = {
      ...validated.data,
      org_id: user.org_id!,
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
  } catch {
    sendError(res, 500, {
      code: 'EVENT_CREATE_ERROR',
      message: 'Unexpected error while creating event.',
    });
  }
}

export async function createManualEventController(req: Request, res: Response): Promise<void> {
  return createEventController(req, res);
}

export async function getEventsController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

    const query = req.query ?? {};
    const statusQuery = query.statuses ?? query.status;
    const typeQuery = query.types ?? query.type;
    const includePublic = query.include_public === 'true' || query.include_public === true;

    const filter: EventFilter = {
      org_id: user.org_id,
      statuses: parseStringArray(statusQuery) as EventStatus[] | undefined,
      setup_statuses: parseStringArray(query.setup_status ?? query.setup_statuses) as EventFilter['setup_statuses'],
      creation_methods: parseStringArray(query.creation_method ?? query.creation_methods) as EventFilter['creation_methods'],
      types: parseStringArray(typeQuery) as EventFilter['types'],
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
  } catch {
    sendError(res, 500, {
      code: 'EVENT_LIST_ERROR',
      message: 'Unexpected error while fetching events.',
    });
  }
}

export async function completeEventDetailsController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

    const eventId = getEventId(req);
    if (!eventId) {
      sendError(res, 400, { code: 'EVENT_ID_REQUIRED', message: 'eventId path parameter is required.' });
      return;
    }

    const validated = completeEventDetailsBodySchema.safeParse(req.body ?? {});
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
  } catch {
    sendError(res, 500, {
      code: 'EVENT_COMPLETE_DETAILS_ERROR',
      message: 'Unexpected error while saving event details.',
    });
  }
}

export async function patchEventStatusController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

    const eventId = getEventId(req);
    if (!eventId) {
      sendError(res, 400, { code: 'EVENT_ID_REQUIRED', message: 'eventId path parameter is required.' });
      return;
    }

    const validated = eventStatusBodySchema.safeParse(req.body ?? {});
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
  } catch {
    sendError(res, 500, {
      code: 'EVENT_STATUS_UPDATE_ERROR',
      message: 'Unexpected error while updating event status.',
    });
  }
}

export async function publishEventController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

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
  } catch {
    sendError(res, 500, {
      code: 'EVENT_PUBLISH_ERROR',
      message: 'Unexpected error while publishing event.',
    });
  }
}

export async function getPublicEventsController(req: Request, res: Response): Promise<void> {
  try {
    const query = req.query ?? {};
    const typeQuery = query.types ?? query.type;
    const filter = {
      from_date: typeof query.from_date === 'string' ? query.from_date : undefined,
      to_date: typeof query.to_date === 'string' ? query.to_date : undefined,
      types: parseStringArray(typeQuery) as EventFilter['types'],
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
  } catch {
    sendError(res, 500, {
      code: 'PUBLIC_EVENT_LIST_ERROR',
      message: 'Unexpected error while fetching public events.',
    });
  }
}

export async function updateEventController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

    const eventId = getEventId(req);
    if (!eventId) {
      sendError(res, 400, { code: 'EVENT_ID_REQUIRED', message: 'eventId path parameter is required.' });
      return;
    }

    const validated = updateEventBodySchema.safeParse(req.body ?? {});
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
      ? await eventsPgRepo.updateEvent(actor, eventId, validated.data as EventUpdateInput)
      : await eventService.updateEvent(actor, eventId, validated.data as EventUpdateInput);

    if (result.error || !result.data) {
      sendError(res, statusCodeForError(result.error?.code), {
        code: result.error?.code ?? 'EVENT_UPDATE_FAILED',
        message: result.error?.message ?? 'Failed to update event.',
        details: result.error?.details,
      });
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, {
      code: 'EVENT_UPDATE_ERROR',
      message: 'Unexpected error while updating event.',
    });
  }
}

export async function deleteEventController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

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
  } catch {
    sendError(res, 500, {
      code: 'EVENT_DELETE_ERROR',
      message: 'Unexpected error while deleting event.',
    });
  }
}

export async function deprecatedEventWorkflowController(_req: Request, res: Response): Promise<void> {
  res.status(410).json({
    success: false,
    error: {
      code: 'EVENT_WORKFLOW_DEPRECATED',
      message: 'Approve, reject, and reschedule review actions are deprecated. Use complete-details, publish, or status updates instead.',
    },
  });
}
