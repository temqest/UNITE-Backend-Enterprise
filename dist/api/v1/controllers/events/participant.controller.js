"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assignStaffController = assignStaffController;
exports.applyAsParticipantController = applyAsParticipantController;
exports.updateParticipantStatusController = updateParticipantStatusController;
exports.bulkUpdateParticipantStatusController = bulkUpdateParticipantStatusController;
const participants_service_1 = require("../../../../services/events/participants.service");
const staff_service_1 = require("../../../../services/events/staff.service");
const database_config_1 = require("../../../../config/database.config");
const factory_1 = require("../../../../repositories/factory");
const supabase_client_1 = require("../../../../lib/supabase/supabase.client");
const events_validator_1 = require("../../validators/events/events.validator");
const participantsService = new participants_service_1.EventParticipantsService(supabase_client_1.supabaseServer);
const staffService = new staff_service_1.EventStaffService(supabase_client_1.supabaseServer);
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
async function assignStaffController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
            sendError(res, 401, { code: 'UNAUTHORIZED', message: 'Active authenticated organization user required.' });
            return;
        }
        const parsed = events_validator_1.assignStaffBodySchema.safeParse(req.body ?? {});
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
    }
    catch {
        sendError(res, 500, { code: 'ASSIGN_STAFF_ERROR', message: 'Unexpected error while assigning staff.' });
    }
}
async function applyAsParticipantController(req, res) {
    try {
        const isDonor = req.user?.role?.type === 'donor';
        if (!req.user?.id || req.user.is_active === false || (!isDonor && !req.user.org_id)) {
            sendError(res, 401, {
                code: 'UNAUTHORIZED',
                message: 'Active authenticated organization user or donor required.',
            });
            return;
        }
        const parsed = events_validator_1.applyParticipantBodySchema.safeParse(req.body ?? {});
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
    }
    catch {
        sendError(res, 500, { code: 'PARTICIPANT_APPLY_ERROR', message: 'Unexpected error while applying as participant.' });
    }
}
async function updateParticipantStatusController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
            sendError(res, 401, { code: 'UNAUTHORIZED', message: 'Active authenticated organization user required.' });
            return;
        }
        const parsed = events_validator_1.updateParticipantStatusBodySchema.safeParse(req.body ?? {});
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
            status: parsed.data.status,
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
    }
    catch {
        sendError(res, 500, {
            code: 'PARTICIPANT_STATUS_UPDATE_ERROR',
            message: 'Unexpected error while updating participant status.',
        });
    }
}
async function bulkUpdateParticipantStatusController(req, res) {
    try {
        if (!req.user?.id || req.user.is_active === false || !req.user.org_id) {
            sendError(res, 401, { code: 'UNAUTHORIZED', message: 'Active authenticated organization user required.' });
            return;
        }
        const parsed = events_validator_1.bulkUpdateParticipantStatusBodySchema.safeParse(req.body ?? {});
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
                status: parsed.data.status,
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
        const updates = await Promise.all(parsed.data.participant_ids.map(async (participantId) => {
            const result = await participantsService.updateParticipantStatus(actor, {
                event_id: eventId,
                participant_id: participantId,
                status: parsed.data.status,
                notes: parsed.data.notes ?? undefined,
            });
            return {
                participant_id: participantId,
                success: Boolean(result.data && !result.error),
                data: result.data,
                error: result.error,
            };
        }));
        const updated = updates.filter((e) => e.success).map((e) => e.data);
        const failed = updates.filter((e) => !e.success).map((e) => ({ participant_id: e.participant_id, error: e.error }));
        res.status(200).json({
            success: true,
            data: { updated, failed, updated_count: updated.length, failed_count: failed.length },
        });
    }
    catch {
        sendError(res, 500, {
            code: 'BULK_PARTICIPANT_STATUS_UPDATE_ERROR',
            message: 'Unexpected error while updating participant statuses.',
        });
    }
}
