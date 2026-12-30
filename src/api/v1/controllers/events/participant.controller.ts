import { EventParticipantsService } from '../../../../services/events/participants.service';
import { EventStaffService } from '../../../../services/events/staff.service';
import type { EventActorContext } from '../../../../services/events/event.types';
import type { ParticipantStatus } from '../../../../models/events/types';
import { getDatabaseConfig } from '../../../../config/database.config';
import { createEventsRepository } from '../../../../repositories/factory';
import { supabaseServer } from '../../../../lib/supabase/supabase.client';
import {
  applyParticipantBodySchema,
  assignStaffBodySchema,
  bulkUpdateParticipantStatusBodySchema,
  updateParticipantStatusBodySchema,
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

const participantsService = new EventParticipantsService(supabaseServer);
const staffService = new EventStaffService(supabaseServer);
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

export async function assignStaffController(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
      sendError(res, 401, { code: 'UNAUTHORIZED', message: 'Active authenticated organization user required.' });
      return;
    }

    const parsed = assignStaffBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      sendError(res, 400, {
        code: 'VALIDATION_ERROR',
        message: 'Invalid assign staff payload.',
        details: parsed.error.issues,
      });
      return;
    }

    const eventId = parsed.data.event_id ?? req.params?.eventId ?? req.params?.id;
    if (!eventId) {
      sendError(res, 400, { code: 'EVENT_ID_REQUIRED', message: 'event_id or eventId path parameter is required.' });
      return;
    }

    const payload = {
      event_id: eventId,
      user_id: parsed.data.user_id,
      assignment_role: parsed.data.assignment_role,
      notes: parsed.data.notes ?? undefined,
    };
    const result = isAwsPostgres()
      ? await eventsPgRepo.assignStaff(toActor(req.user), payload)
      : await staffService.assignStaff(toActor(req.user), payload);

    if (result.error || !result.data) {
      const code = result.error?.code ?? 'ASSIGN_STAFF_FAILED';
      sendError(res, code === 'PERMISSION_DENIED' ? 403 : 400, {
        code,
        message: result.error?.message ?? 'Failed to assign staff.',
      });
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, { code: 'ASSIGN_STAFF_ERROR', message: 'Unexpected error while assigning staff.' });
  }
}

export async function applyAsParticipantController(req: Request, res: Response): Promise<void> {
  try {
    const isDonor = req.user?.role?.type === 'donor';
    if (!req.user?.id || req.user.is_active === false || (!isDonor && !req.user.org_id)) {
      sendError(res, 401, {
        code: 'UNAUTHORIZED',
        message: 'Active authenticated organization user or donor required.',
      });
      return;
    }

    const parsed = applyParticipantBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      sendError(res, 400, {
        code: 'VALIDATION_ERROR',
        message: 'Invalid participant apply payload.',
        details: parsed.error.issues,
      });
      return;
    }

    const eventId = parsed.data.event_id ?? req.params?.eventId ?? req.params?.id;
    if (!eventId) {
      sendError(res, 400, { code: 'EVENT_ID_REQUIRED', message: 'event_id or eventId path parameter is required.' });
      return;
    }

    const payload = {
      event_id: eventId,
      participant_type: parsed.data.participant_type,
      participant_user_id: parsed.data.participant_user_id ?? req.user.id,
      participant_donor_id: parsed.data.participant_donor_id,
      notes: parsed.data.notes ?? undefined,
    };

    const result = isAwsPostgres()
      ? await eventsPgRepo.applyParticipant(toActor(req.user), payload)
      : await participantsService.applyToEvent(toActor(req.user), payload);

    if (result.error || !result.data) {
      const code = result.error?.code ?? 'PARTICIPANT_APPLY_FAILED';
      sendError(res, code === 'PERMISSION_DENIED' ? 403 : 400, {
        code,
        message: result.error?.message ?? 'Failed to apply as participant.',
      });
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, { code: 'PARTICIPANT_APPLY_ERROR', message: 'Unexpected error while applying as participant.' });
  }
}

export async function updateParticipantStatusController(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
      sendError(res, 401, { code: 'UNAUTHORIZED', message: 'Active authenticated organization user required.' });
      return;
    }

    const parsed = updateParticipantStatusBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      sendError(res, 400, {
        code: 'VALIDATION_ERROR',
        message: 'Invalid participant status payload.',
        details: parsed.error.issues,
      });
      return;
    }

    const eventId = parsed.data.event_id ?? req.params?.eventId ?? req.params?.id;
    const participantId = parsed.data.participant_id ?? req.params?.participantId;

    if (!eventId || !participantId) {
      sendError(res, 400, {
        code: !eventId ? 'EVENT_ID_REQUIRED' : 'PARTICIPANT_ID_REQUIRED',
        message: !eventId ? 'event_id or eventId path parameter is required.' : 'participant_id path parameter is required.',
      });
      return;
    }

    const payload = {
      event_id: eventId,
      participant_id: participantId,
      status: parsed.data.status as ParticipantStatus,
      notes: parsed.data.notes ?? undefined,
    };

    const result = isAwsPostgres()
      ? await eventsPgRepo.updateParticipantStatus(toActor(req.user), payload)
      : await participantsService.updateParticipantStatus(toActor(req.user), payload);

    if (result.error || !result.data) {
      const code = result.error?.code ?? 'PARTICIPANT_STATUS_UPDATE_FAILED';
      const status = code === 'PERMISSION_DENIED' ? 403 : code === 'PARTICIPANT_NOT_FOUND' ? 404 : 400;
      sendError(res, status, {
        code,
        message: result.error?.message ?? 'Failed to update participant status.',
      });
      return;
    }

    res.status(200).json({ success: true, data: result.data });
  } catch {
    sendError(res, 500, {
      code: 'PARTICIPANT_STATUS_UPDATE_ERROR',
      message: 'Unexpected error while updating participant status.',
    });
  }
}

export async function bulkUpdateParticipantStatusController(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
      sendError(res, 401, { code: 'UNAUTHORIZED', message: 'Active authenticated organization user required.' });
      return;
    }

    const parsed = bulkUpdateParticipantStatusBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      sendError(res, 400, {
        code: 'VALIDATION_ERROR',
        message: 'Invalid bulk participant status payload.',
        details: parsed.error.issues,
      });
      return;
    }

    const eventId = parsed.data.event_id ?? req.params?.eventId ?? req.params?.id;
    if (!eventId) {
      sendError(res, 400, { code: 'EVENT_ID_REQUIRED', message: 'event_id or eventId path parameter is required.' });
      return;
    }

    const actor = toActor(req.user);
    if (isAwsPostgres()) {
      const result = await eventsPgRepo.bulkUpdateParticipantStatus(actor, {
        event_id: eventId,
        participant_ids: parsed.data.participant_ids,
        status: parsed.data.status as ParticipantStatus,
        notes: parsed.data.notes ?? null,
      });
      if (result.error || !result.data) {
        sendError(res, 400, {
          code: result.error?.code ?? 'BULK_PARTICIPANT_STATUS_UPDATE_FAILED',
          message: result.error?.message ?? 'Failed to update participant statuses.',
        });
        return;
      }
      res.status(200).json({ success: true, data: result.data });
      return;
    }

    const updates = await Promise.all(
      parsed.data.participant_ids.map(async (participantId) => {
        const result = await participantsService.updateParticipantStatus(actor, {
          event_id: eventId,
          participant_id: participantId,
          status: parsed.data.status as ParticipantStatus,
          notes: parsed.data.notes ?? undefined,
        });
        return {
          participant_id: participantId,
          success: Boolean(result.data && !result.error),
          data: result.data,
          error: result.error,
        };
      })
    );

    const updated = updates.filter((e) => e.success).map((e) => e.data);
    const failed = updates.filter((e) => !e.success).map((e) => ({ participant_id: e.participant_id, error: e.error }));

    res.status(200).json({
      success: true,
      data: { updated, failed, updated_count: updated.length, failed_count: failed.length },
    });
  } catch {
    sendError(res, 500, {
      code: 'BULK_PARTICIPANT_STATUS_UPDATE_ERROR',
      message: 'Unexpected error while updating participant statuses.',
    });
  }
}
