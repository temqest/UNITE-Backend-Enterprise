"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getNotificationsController = getNotificationsController;
exports.markNotificationReadController = markNotificationReadController;
exports.markAllNotificationsReadController = markAllNotificationsReadController;
exports.getUnreadCountController = getUnreadCountController;
const database_config_1 = require("../../../../config/database.config");
const factory_1 = require("../../../../repositories/factory");
const notification_service_1 = require("../../../../services/notifications/notification.service");
function sendError(res, statusCode, error) {
    res.status(statusCode).json({ success: false, error });
}
function parseBoolean(value, defaultValue = false) {
    if (typeof value === 'boolean')
        return value;
    if (typeof value === 'string')
        return value.toLowerCase() === 'true';
    return defaultValue;
}
function parseNumber(value) {
    if (typeof value === 'number' && Number.isFinite(value))
        return value;
    if (typeof value === 'string') {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : undefined;
    }
    return undefined;
}
function parseTypes(value) {
    const raw = Array.isArray(value)
        ? value
        : typeof value === 'string'
            ? value.split(',').map((item) => item.trim())
            : [];
    const allowed = new Set([
        'new_review_needed',
        'event_accepted',
        'event_rejected',
        'event_rescheduled',
        'event_canceled',
        'signup_approval_needed',
        'broadcast',
    ]);
    const filtered = raw.filter((item) => typeof item === 'string' && allowed.has(item));
    return filtered.length > 0 ? filtered : undefined;
}
async function getNotificationsController(req, res) {
    try {
        if (!req.user?.id || !req.user.org_id || req.user.is_active === false) {
            sendError(res, 401, {
                code: 'UNAUTHORIZED',
                message: 'Active authenticated organization user required.',
            });
            return;
        }
        const includeRead = parseBoolean(req.query?.include_read);
        const includeBroadcast = parseBoolean(req.query?.include_broadcast, true);
        const types = parseTypes(req.query?.types);
        const limit = parseNumber(req.query?.limit);
        const offset = parseNumber(req.query?.offset);
        if ((0, database_config_1.getDatabaseConfig)().provider === 'aws_postgres') {
            const repo = (0, factory_1.createNotificationsRepository)();
            const pgRes = await repo.listNotifications({
                orgId: req.user.org_id,
                userId: req.user.id,
                includeRead,
                includeBroadcast,
                types,
                limit,
                offset,
            });
            if (pgRes.error || !pgRes.data) {
                sendError(res, 400, {
                    code: pgRes.error?.code ?? 'NOTIFICATION_LIST_FAILED',
                    message: pgRes.error?.message ?? 'Failed to fetch notifications.',
                    details: process.env.NODE_ENV === 'production' ? undefined : pgRes.error?.details,
                });
                return;
            }
            res.status(200).json({ success: true, data: pgRes.data });
            return;
        }
        const result = await notification_service_1.notificationService.listNotifications({
            org_id: req.user.org_id,
            user_id: req.user.id,
            include_read: includeRead,
            include_broadcast: includeBroadcast,
            types,
            limit,
            offset,
        });
        if (result.error || !result.data) {
            sendError(res, 400, {
                code: result.error?.code ?? 'NOTIFICATION_LIST_FAILED',
                message: result.error?.message ?? 'Failed to fetch notifications.',
                details: process.env.NODE_ENV === 'production' ? undefined : result.error?.details,
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch (error) {
        sendError(res, 500, {
            code: 'NOTIFICATION_LIST_ERROR',
            message: 'Unexpected error while fetching notifications.',
            details: process.env.NODE_ENV === 'production' ? undefined : error,
        });
    }
}
async function markNotificationReadController(req, res) {
    try {
        if (!req.user?.id || !req.user.org_id || req.user.is_active === false) {
            sendError(res, 401, {
                code: 'UNAUTHORIZED',
                message: 'Active authenticated organization user required.',
            });
            return;
        }
        const rawNotificationId = req.params?.notificationId ?? req.params?.id;
        const notificationId = Array.isArray(rawNotificationId)
            ? rawNotificationId[0]
            : rawNotificationId;
        if (!notificationId) {
            sendError(res, 400, {
                code: 'NOTIFICATION_ID_REQUIRED',
                message: 'notificationId path parameter is required.',
            });
            return;
        }
        if ((0, database_config_1.getDatabaseConfig)().provider === 'aws_postgres') {
            const repo = (0, factory_1.createNotificationsRepository)();
            const pgRes = await repo.markRead(req.user.org_id, req.user.id, notificationId);
            if (pgRes.error || !pgRes.data) {
                const status = pgRes.error?.code === 'NOTIFICATION_NOT_FOUND' ? 404 : 400;
                sendError(res, status, {
                    code: pgRes.error?.code ?? 'NOTIFICATION_MARK_READ_FAILED',
                    message: pgRes.error?.message ?? 'Failed to mark notification as read.',
                    details: process.env.NODE_ENV === 'production' ? undefined : pgRes.error?.details,
                });
                return;
            }
            res.status(200).json({ success: true, data: pgRes.data });
            return;
        }
        const result = await notification_service_1.notificationService.markRead(req.user.org_id, req.user.id, notificationId);
        if (result.error || !result.data) {
            sendError(res, 400, {
                code: result.error?.code ?? 'NOTIFICATION_MARK_READ_FAILED',
                message: result.error?.message ?? 'Failed to mark notification as read.',
                details: process.env.NODE_ENV === 'production' ? undefined : result.error?.details,
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch (error) {
        sendError(res, 500, {
            code: 'NOTIFICATION_MARK_READ_ERROR',
            message: 'Unexpected error while marking notification as read.',
            details: process.env.NODE_ENV === 'production' ? undefined : error,
        });
    }
}
async function markAllNotificationsReadController(req, res) {
    try {
        if (!req.user?.id || !req.user.org_id || req.user.is_active === false) {
            sendError(res, 401, {
                code: 'UNAUTHORIZED',
                message: 'Active authenticated organization user required.',
            });
            return;
        }
        if ((0, database_config_1.getDatabaseConfig)().provider === 'aws_postgres') {
            const repo = (0, factory_1.createNotificationsRepository)();
            const pgRes = await repo.markAllRead(req.user.org_id, req.user.id);
            if (pgRes.error || !pgRes.data) {
                sendError(res, 400, {
                    code: pgRes.error?.code ?? 'NOTIFICATION_MARK_ALL_READ_FAILED',
                    message: pgRes.error?.message ?? 'Failed to mark all notifications as read.',
                    details: process.env.NODE_ENV === 'production' ? undefined : pgRes.error?.details,
                });
                return;
            }
            res.status(200).json({ success: true, data: pgRes.data });
            return;
        }
        // Fallback for Supabase mode: list unread and mark each
        const listRes = await notification_service_1.notificationService.listNotifications({
            org_id: req.user.org_id,
            user_id: req.user.id,
            include_read: false,
            include_broadcast: true,
            limit: 100,
        });
        const items = listRes.data?.items ?? [];
        await Promise.allSettled(items.map((item) => notification_service_1.notificationService.markRead(req.user.org_id, req.user.id, item.id)));
        res.status(200).json({ success: true, data: { updated_count: items.length } });
    }
    catch (error) {
        sendError(res, 500, {
            code: 'NOTIFICATION_MARK_ALL_READ_ERROR',
            message: 'Unexpected error while marking all notifications as read.',
            details: process.env.NODE_ENV === 'production' ? undefined : error,
        });
    }
}
async function getUnreadCountController(req, res) {
    try {
        if (!req.user?.id || !req.user.org_id || req.user.is_active === false) {
            sendError(res, 401, {
                code: 'UNAUTHORIZED',
                message: 'Active authenticated organization user required.',
            });
            return;
        }
        if ((0, database_config_1.getDatabaseConfig)().provider === 'aws_postgres') {
            const repo = (0, factory_1.createNotificationsRepository)();
            const pgRes = await repo.getUnreadCount(req.user.org_id, req.user.id);
            if (pgRes.error || pgRes.data === null) {
                sendError(res, 400, {
                    code: pgRes.error?.code ?? 'NOTIFICATION_UNREAD_COUNT_FAILED',
                    message: pgRes.error?.message ?? 'Failed to get unread notification count.',
                    details: process.env.NODE_ENV === 'production' ? undefined : pgRes.error?.details,
                });
                return;
            }
            res.status(200).json({
                success: true,
                data: {
                    unread_count: pgRes.data,
                    count: pgRes.data,
                },
            });
            return;
        }
        const result = await notification_service_1.notificationService.getUnreadCount(req.user.org_id, req.user.id);
        if (result.error || result.data === null) {
            sendError(res, 400, {
                code: result.error?.code ?? 'NOTIFICATION_UNREAD_COUNT_FAILED',
                message: result.error?.message ?? 'Failed to get unread notification count.',
                details: process.env.NODE_ENV === 'production' ? undefined : result.error?.details,
            });
            return;
        }
        res.status(200).json({
            success: true,
            data: {
                unread_count: result.data,
                count: result.data,
            },
        });
    }
    catch (error) {
        sendError(res, 500, {
            code: 'NOTIFICATION_UNREAD_COUNT_ERROR',
            message: 'Unexpected error while getting unread notification count.',
            details: process.env.NODE_ENV === 'production' ? undefined : error,
        });
    }
}
