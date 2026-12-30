"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getSharedPlottingCalendarController = getSharedPlottingCalendarController;
exports.verifySharedPlottingCalendarAccessController = verifySharedPlottingCalendarAccessController;
exports.getSharedPlottingCalendarAvailableSlotsController = getSharedPlottingCalendarAvailableSlotsController;
exports.plotEventFromSharedCalendarController = plotEventFromSharedCalendarController;
const plotting_calendar_share_service_1 = require("../../../../services/events/plotting-calendar-share.service");
const database_config_1 = require("../../../../config/database.config");
const factory_1 = require("../../../../repositories/factory");
const supabase_client_1 = require("../../../../lib/supabase/supabase.client");
const events_validator_1 = require("../../validators/events/events.validator");
const plottingCalendarShareService = new plotting_calendar_share_service_1.PlottingCalendarShareService(supabase_client_1.supabaseServer);
const plottingPgRepo = (0, factory_1.createPlottingCalendarRepository)();
function isAwsPostgres() {
    return (0, database_config_1.getDatabaseConfig)().provider === 'aws_postgres';
}
function sendError(res, statusCode, code, message, details) {
    res.status(statusCode).json({
        success: false,
        error: { code, message, ...(details !== undefined ? { details } : {}) },
    });
}
async function getSharedPlottingCalendarController(req, res) {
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
    }
    catch {
        sendError(res, 500, 'PLOTTING_CALENDAR_GET_ERROR', 'Unexpected error while fetching shared plotting calendar.');
    }
}
async function verifySharedPlottingCalendarAccessController(req, res) {
    try {
        const shareToken = req.params?.shareToken;
        if (!shareToken) {
            sendError(res, 400, 'SHARE_TOKEN_REQUIRED', 'shareToken path parameter is required.');
            return;
        }
        const validated = events_validator_1.verifySharedAccessBodySchema.safeParse(req.body ?? {});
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
    }
    catch {
        sendError(res, 500, 'PLOTTING_CALENDAR_VERIFY_ERROR', 'Unexpected error while verifying access code.');
    }
}
async function getSharedPlottingCalendarAvailableSlotsController(req, res) {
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
    }
    catch {
        sendError(res, 500, 'PLOTTING_CALENDAR_SLOTS_ERROR', 'Unexpected error while fetching available slots.');
    }
}
async function plotEventFromSharedCalendarController(req, res) {
    try {
        const shareToken = req.params?.shareToken;
        if (!shareToken) {
            sendError(res, 400, 'SHARE_TOKEN_REQUIRED', 'shareToken path parameter is required.');
            return;
        }
        const validated = events_validator_1.publicPlotEventBodySchema.safeParse(req.body ?? {});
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
    }
    catch {
        sendError(res, 500, 'PLOT_EVENT_ERROR', 'Unexpected error while plotting event.');
    }
}
