import { PlottingCalendarService } from '../../../../services/events/plotting-calendar.service';
import type { EventActorContext, PlottingCalendarFilter } from '../../../../services/events/event.types';
import type {
  PlottingCalendarAvailabilityInput,
  PlottingCalendarCreateInput,
  PlottingCalendarUpdateInput,
} from '../../../../models/events/types';
import { getDatabaseConfig } from '../../../../config/database.config';
import { createPlottingCalendarRepository } from '../../../../repositories/factory';
import { supabaseServer } from '../../../../lib/supabase/supabase.client';
import {
  availabilityQuerySchema,
  createPlottingCalendarBodySchema,
  plotEventBodySchema,
  saveAvailabilityBodySchema,
  updatePlottingCalendarBodySchema,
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

const plottingCalendarService = new PlottingCalendarService(supabaseServer);
const plottingPgRepo = createPlottingCalendarRepository();

function isAwsPostgres(): boolean {
  return getDatabaseConfig().provider === 'aws_postgres';
}

function sendError(res: Response, statusCode: number, code: string, message: string, details?: unknown): void {
  res.status(statusCode).json({
    success: false,
    error: { code, message, ...(details !== undefined ? { details } : {}) },
  });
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

function requireAuthedOrgUser(req: Request, res: Response): AuthenticatedUser | null {
  if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
    sendError(res, 401, 'UNAUTHORIZED', 'Active authenticated organization user required.');
    return null;
  }
  return req.user;
}

function parseStringArray(input: unknown): string[] | undefined {
  if (Array.isArray(input)) {
    return input.filter((item): item is string => typeof item === 'string');
  }
  if (typeof input === 'string') {
    return input.split(',').map((item) => item.trim()).filter(Boolean);
  }
  return undefined;
}

function statusCodeForError(code?: string): number {
  if (code === 'PERMISSION_DENIED') return 403;
  if (code === 'PLOTTING_CALENDAR_NOT_FOUND') return 404;
  return 400;
}

export async function listPlottingCalendarsController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

    const query = req.query ?? {};
    const filter: PlottingCalendarFilter = {
      org_id: user.org_id,
      statuses: parseStringArray(query.status ?? query.statuses) as PlottingCalendarFilter['statuses'],
      search: typeof query.search === 'string' ? query.search : undefined,
      limit: typeof query.limit === 'number' ? query.limit : typeof query.limit === 'string' ? Number.parseInt(query.limit, 10) : undefined,
      offset: typeof query.offset === 'number' ? query.offset : typeof query.offset === 'string' ? Number.parseInt(query.offset, 10) : undefined,
    };

    const actor = toActor(user);
    const result = isAwsPostgres()
      ? await plottingPgRepo.listCalendars(actor, filter)
      : await plottingCalendarService.listCalendars(actor, filter);

    if (result.error || !result.data) {
      sendError(res, statusCodeForError(result.error?.code), result.error?.code ?? 'PLOTTING_CALENDAR_LIST_FAILED', result.error?.message ?? 'Failed to list plotting calendars.');
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, 'PLOTTING_CALENDAR_LIST_ERROR', 'Unexpected error while listing plotting calendars.');
  }
}

export async function getPlottingCalendarController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

    const calendarId = req.params?.id;
    if (!calendarId) {
      sendError(res, 400, 'PLOTTING_CALENDAR_ID_REQUIRED', 'id path parameter is required.');
      return;
    }

    const actor = toActor(user);
    const result = isAwsPostgres()
      ? await plottingPgRepo.getCalendar(actor, calendarId)
      : await plottingCalendarService.getCalendar(actor, calendarId);

    if (result.error || !result.data) {
      sendError(res, statusCodeForError(result.error?.code), result.error?.code ?? 'PLOTTING_CALENDAR_NOT_FOUND', result.error?.message ?? 'Plotting calendar not found.');
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, 'PLOTTING_CALENDAR_GET_ERROR', 'Unexpected error while fetching plotting calendar.');
  }
}

export async function createPlottingCalendarController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

    const validated = createPlottingCalendarBodySchema.safeParse(req.body ?? {});
    if (!validated.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid plotting calendar payload.', validated.error.issues);
      return;
    }

    const payload: PlottingCalendarCreateInput = {
      ...validated.data,
      org_id: user.org_id!,
    };

    const actor = toActor(user);
    const result = isAwsPostgres()
      ? await plottingPgRepo.createCalendar(actor, payload)
      : await plottingCalendarService.createCalendar(actor, payload);

    if (result.error || !result.data) {
      sendError(res, statusCodeForError(result.error?.code), result.error?.code ?? 'PLOTTING_CALENDAR_CREATE_FAILED', result.error?.message ?? 'Failed to create plotting calendar.');
      return;
    }

    res.status(201).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, 'PLOTTING_CALENDAR_CREATE_ERROR', 'Unexpected error while creating plotting calendar.');
  }
}

export async function updatePlottingCalendarController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

    const calendarId = req.params?.id;
    if (!calendarId) {
      sendError(res, 400, 'PLOTTING_CALENDAR_ID_REQUIRED', 'id path parameter is required.');
      return;
    }

    const validated = updatePlottingCalendarBodySchema.safeParse(req.body ?? {});
    if (!validated.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid plotting calendar update payload.', validated.error.issues);
      return;
    }

    const actor = toActor(user);
    const result = isAwsPostgres()
      ? await plottingPgRepo.updateCalendar(actor, calendarId, validated.data as PlottingCalendarUpdateInput)
      : await plottingCalendarService.updateCalendar(actor, calendarId, validated.data as PlottingCalendarUpdateInput);

    if (result.error || !result.data) {
      sendError(res, statusCodeForError(result.error?.code), result.error?.code ?? 'PLOTTING_CALENDAR_UPDATE_FAILED', result.error?.message ?? 'Failed to update plotting calendar.');
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, 'PLOTTING_CALENDAR_UPDATE_ERROR', 'Unexpected error while updating plotting calendar.');
  }
}

export async function deletePlottingCalendarController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

    const calendarId = req.params?.id;
    if (!calendarId) {
      sendError(res, 400, 'PLOTTING_CALENDAR_ID_REQUIRED', 'id path parameter is required.');
      return;
    }

    const actor = toActor(user);
    const result = isAwsPostgres()
      ? await plottingPgRepo.deleteCalendar(actor, calendarId)
      : await plottingCalendarService.deleteCalendar(actor, calendarId);

    if (result.error) {
      sendError(res, statusCodeForError(result.error.code), result.error.code, result.error.message);
      return;
    }

    res.status(200).json({ success: true, data: null });
  } catch {
    sendError(res, 500, 'PLOTTING_CALENDAR_DELETE_ERROR', 'Unexpected error while deleting plotting calendar.');
  }
}

export async function regeneratePlottingCalendarAccessCodeController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

    const calendarId = req.params?.id;
    if (!calendarId) {
      sendError(res, 400, 'PLOTTING_CALENDAR_ID_REQUIRED', 'id path parameter is required.');
      return;
    }

    const actor = toActor(user);
    const result = isAwsPostgres()
      ? await plottingPgRepo.regenerateAccessCode(actor, calendarId)
      : await plottingCalendarService.regenerateAccessCode(actor, calendarId);

    if (result.error || !result.data) {
      sendError(res, statusCodeForError(result.error?.code), result.error?.code ?? 'PLOTTING_CALENDAR_REGENERATE_FAILED', result.error?.message ?? 'Failed to regenerate access code.');
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, 'PLOTTING_CALENDAR_REGENERATE_ERROR', 'Unexpected error while regenerating access code.');
  }
}

export async function getPlottingCalendarAvailableSlotsController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

    const calendarId = req.params?.id;
    if (!calendarId) {
      sendError(res, 400, 'PLOTTING_CALENDAR_ID_REQUIRED', 'id path parameter is required.');
      return;
    }

    const actor = toActor(user);
    const result = isAwsPostgres()
      ? await plottingPgRepo.getAvailableSlots(actor, calendarId)
      : await plottingCalendarService.getAvailableSlots(actor, calendarId);

    if (result.error || !result.data) {
      sendError(res, statusCodeForError(result.error?.code), result.error?.code ?? 'PLOTTING_CALENDAR_SLOTS_FAILED', result.error?.message ?? 'Failed to calculate available slots.');
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, 'PLOTTING_CALENDAR_SLOTS_ERROR', 'Unexpected error while fetching available slots.');
  }
}

export async function getPlottingCalendarAvailabilityController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

    const calendarId = req.params?.id;
    if (!calendarId) {
      sendError(res, 400, 'PLOTTING_CALENDAR_ID_REQUIRED', 'id path parameter is required.');
      return;
    }

    const validatedQuery = availabilityQuerySchema.safeParse(req.query ?? {});
    if (!validatedQuery.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid availability date range.', validatedQuery.error.issues);
      return;
    }

    const actor = toActor(user);
    const result = isAwsPostgres()
      ? await plottingPgRepo.getAvailability(actor, calendarId, validatedQuery.data)
      : await plottingCalendarService.getAvailability(actor, calendarId, validatedQuery.data);

    if (result.error || !result.data) {
      sendError(res, statusCodeForError(result.error?.code), result.error?.code ?? 'PLOTTING_AVAILABILITY_FAILED', result.error?.message ?? 'Failed to load availability.');
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, 'PLOTTING_AVAILABILITY_ERROR', 'Unexpected error while fetching availability.');
  }
}

export async function savePlottingCalendarAvailabilityController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

    const calendarId = req.params?.id;
    if (!calendarId) {
      sendError(res, 400, 'PLOTTING_CALENDAR_ID_REQUIRED', 'id path parameter is required.');
      return;
    }

    const validated = saveAvailabilityBodySchema.safeParse(req.body ?? {});
    if (!validated.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid availability payload.', validated.error.issues);
      return;
    }

    const actor = toActor(user);
    const result = isAwsPostgres()
      ? await plottingPgRepo.upsertAvailability(actor, calendarId, validated.data as PlottingCalendarAvailabilityInput)
      : await plottingCalendarService.upsertAvailability(actor, calendarId, validated.data as PlottingCalendarAvailabilityInput);

    if (result.error || !result.data) {
      sendError(res, statusCodeForError(result.error?.code), result.error?.code ?? 'PLOTTING_AVAILABILITY_SAVE_FAILED', result.error?.message ?? 'Failed to save availability.');
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, 'PLOTTING_AVAILABILITY_SAVE_ERROR', 'Unexpected error while saving availability.');
  }
}

export async function plotEventFromCalendarController(req: Request, res: Response): Promise<void> {
  try {
    const user = requireAuthedOrgUser(req, res);
    if (!user) return;

    const calendarId = req.params?.id;
    if (!calendarId) {
      sendError(res, 400, 'PLOTTING_CALENDAR_ID_REQUIRED', 'id path parameter is required.');
      return;
    }

    const validated = plotEventBodySchema.safeParse(req.body ?? {});
    if (!validated.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid plot event payload.', validated.error.issues);
      return;
    }

    const actor = toActor(user);
    const result = isAwsPostgres()
      ? await plottingPgRepo.plotEvent(actor, calendarId, validated.data)
      : await plottingCalendarService.plotEvent(actor, calendarId, validated.data);

    if (result.error || !result.data) {
      sendError(res, statusCodeForError(result.error?.code), result.error?.code ?? 'PLOT_EVENT_FAILED', result.error?.message ?? 'Failed to plot event.');
      return;
    }

    res.status(201).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, 'PLOT_EVENT_ERROR', 'Unexpected error while plotting event.');
  }
}
