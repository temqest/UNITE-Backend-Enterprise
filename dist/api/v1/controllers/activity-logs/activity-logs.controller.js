"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getActivityLogs = void 0;
const zod_1 = require("zod");
const activity_log_service_1 = require("../../../../services/activity-logs/activity-log.service");
const activityLogsQuerySchema = zod_1.z.object({
    page: zod_1.z.coerce.number().int().min(1).max(10000).default(1),
    limit: zod_1.z.coerce.number().int().min(1).max(100).default(20),
    action: zod_1.z.string().trim().max(120).optional(),
    entity_type: zod_1.z.string().trim().max(80).optional(),
    actor_user_id: zod_1.z.string().uuid().optional(),
    date_from: zod_1.z.string().trim().max(64).optional(),
    date_to: zod_1.z.string().trim().max(64).optional(),
    search: zod_1.z.string().trim().max(160).optional(),
});
const getActivityLogs = async (req, res) => {
    const user = req.user;
    if (!user?.org_id) {
        res.status(401).json({
            success: false,
            error: {
                code: 'UNAUTHORIZED',
                message: 'Organization context is required.',
            },
        });
        return;
    }
    const parsed = activityLogsQuerySchema.safeParse(req.query ?? {});
    if (!parsed.success) {
        res.status(400).json({
            success: false,
            error: {
                code: 'VALIDATION_ERROR',
                message: 'Invalid activity log query parameters.',
                details: parsed.error.issues,
            },
        });
        return;
    }
    const result = await activity_log_service_1.ActivityLogService.queryLogs({
        orgId: user.org_id,
        action: parsed.data.action || undefined,
        entityType: parsed.data.entity_type || undefined,
        actorUserId: parsed.data.actor_user_id || undefined,
        dateFrom: parsed.data.date_from || undefined,
        dateTo: parsed.data.date_to || undefined,
        search: parsed.data.search || undefined,
        page: parsed.data.page,
        limit: parsed.data.limit,
    });
    res.status(200).json({
        success: true,
        data: result,
    });
};
exports.getActivityLogs = getActivityLogs;
