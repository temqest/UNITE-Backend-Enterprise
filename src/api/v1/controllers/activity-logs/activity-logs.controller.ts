import { Request, Response } from 'express';
import { z } from 'zod';
import { ActivityLogService } from '../../../../services/activity-logs/activity-log.service';

const activityLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  action: z.string().trim().max(120).optional(),
  entity_type: z.string().trim().max(80).optional(),
  actor_user_id: z.string().uuid().optional(),
  date_from: z.string().trim().max(64).optional(),
  date_to: z.string().trim().max(64).optional(),
  search: z.string().trim().max(160).optional(),
});

export const getActivityLogs = async (req: Request, res: Response) => {
  const user = (req as any).user;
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

  const result = await ActivityLogService.queryLogs({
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
