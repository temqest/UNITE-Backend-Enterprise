import { PlottingCalendarShareService } from '../../../../services/events/plotting-calendar-share.service';
import { getDatabaseConfig } from '../../../../config/database.config';
import { createPlottingCalendarRepository } from '../../../../repositories/factory';
import { supabaseServer } from '../../../../lib/supabase/supabase.client';
import {
  publicPlotEventBodySchema,
  verifySharedAccessBodySchema,
} from '../../validators/events/events.validator';

interface Request {
  params?: Record<string, string | undefined>;
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
}

interface Response {
  status: (code: number) => Response;
  json: (body: unknown) => void;
}

const plottingCalendarShareService = new PlottingCalendarShareService(supabaseServer);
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

export async function getSharedPlottingCalendarController(req: Request, res: Response): Promise<void> {
  try {
    const shareToken = req.params?.shareToken;
    if (!shareToken) {
      sendError(res, 400, 'SHARE_TOKEN_REQUIRED', 'shareToken path parameter is required.');
      return;
    }

    const result = isAwsPostgres()
      ? await plottingPgRepo.getSharedCalendar(shareToken)
      : await plottingCalendarShareService.getSharedCalendar(shareToken);

    if (result.error || !result.data) {
      sendError(res, 404, result.error?.code ?? 'PLOTTING_CALENDAR_NOT_FOUND', result.error?.message ?? 'Plotting calendar not found.');
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, 'PLOTTING_CALENDAR_GET_ERROR', 'Unexpected error while fetching shared plotting calendar.');
  }
}

export async function verifySharedPlottingCalendarAccessController(req: Request, res: Response): Promise<void> {
  try {
    const shareToken = req.params?.shareToken;
    if (!shareToken) {
      sendError(res, 400, 'SHARE_TOKEN_REQUIRED', 'shareToken path parameter is required.');
      return;
    }

    const validated = verifySharedAccessBodySchema.safeParse(req.body ?? {});
    if (!validated.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid access verification payload.', validated.error.issues);
      return;
    }

    const result = isAwsPostgres()
      ? await plottingPgRepo.verifySharedAccess(shareToken, validated.data)
      : await plottingCalendarShareService.verifyAccessCode(shareToken, validated.data);

    if (result.error || !result.data) {
      sendError(res, 400, result.error?.code ?? 'PLOTTING_CALENDAR_VERIFY_FAILED', result.error?.message ?? 'Failed to verify access code.');
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, 'PLOTTING_CALENDAR_VERIFY_ERROR', 'Unexpected error while verifying access code.');
  }
}

export async function getSharedPlottingCalendarAvailableSlotsController(req: Request, res: Response): Promise<void> {
  try {
    const shareToken = req.params?.shareToken;
    if (!shareToken) {
      sendError(res, 400, 'SHARE_TOKEN_REQUIRED', 'shareToken path parameter is required.');
      return;
    }

    const date = typeof req.query?.date === 'string' ? req.query.date : undefined;
    const accessCode = typeof req.query?.access_code === 'string' ? req.query.access_code : undefined;

    const result = isAwsPostgres()
      ? await plottingPgRepo.getSharedAvailableSlots(shareToken, date, accessCode)
      : await plottingCalendarShareService.getSharedCalendarAvailableSlots(shareToken, date, accessCode);

    if (result.error || !result.data) {
      sendError(res, 400, result.error?.code ?? 'PLOTTING_CALENDAR_SLOTS_FAILED', result.error?.message ?? 'Failed to calculate available slots.');
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, 'PLOTTING_CALENDAR_SLOTS_ERROR', 'Unexpected error while fetching available slots.');
  }
}

export async function plotEventFromSharedCalendarController(req: Request, res: Response): Promise<void> {
  try {
    const shareToken = req.params?.shareToken;
    if (!shareToken) {
      sendError(res, 400, 'SHARE_TOKEN_REQUIRED', 'shareToken path parameter is required.');
      return;
    }

    const validated = publicPlotEventBodySchema.safeParse(req.body ?? {});
    if (!validated.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Invalid public plotting event payload.', validated.error.issues);
      return;
    }

    const result = isAwsPostgres()
      ? await plottingPgRepo.plotEventPublic(shareToken, validated.data)
      : await plottingCalendarShareService.plotEventPublic(shareToken, validated.data);

    if (result.error || !result.data) {
      sendError(res, 400, result.error?.code ?? 'PLOT_EVENT_FAILED', result.error?.message ?? 'Failed to plot event.');
      return;
    }

    res.status(201).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, 'PLOT_EVENT_ERROR', 'Unexpected error while plotting event.');
  }
}
