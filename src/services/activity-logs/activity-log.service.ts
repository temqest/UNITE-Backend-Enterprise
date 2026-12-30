import { createActivityLogRepository } from '../../repositories/factory';
import type { ActivityLogRepository } from '../../repositories/types';

export interface ActivityLogCreateInput {
  orgId: string;
  actorUserId?: string;
  actorName?: string;
  actorEmail?: string;
  action: string;
  entityType: string;
  entityId?: string;
  entityLabel?: string;
  description: string;
  metadata?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
}

export interface ActivityLogQueryFilters {
  orgId: string;
  action?: string;
  entityType?: string;
  actorUserId?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  page?: number;
  limit?: number;
}

let customRepositoryOverride: ActivityLogRepository | null = null;

export class ActivityLogService {
  static setRepositoryOverride(repo: ActivityLogRepository | null): void {
    customRepositoryOverride = repo;
  }

  private static getRepository(): ActivityLogRepository {
    return customRepositoryOverride ?? createActivityLogRepository();
  }

  /**
   * Records an activity log.
   * Uses fire-and-forget / safe catch so audit logging never breaks the main request flow.
   */
  static async recordActivityLog(input: ActivityLogCreateInput): Promise<void> {
    try {
      const cleanMetadata = input.metadata ? JSON.parse(JSON.stringify(input.metadata)) : {};

      const payload = {
        org_id: input.orgId,
        actor_user_id: input.actorUserId || null,
        actor_name: input.actorName || null,
        actor_email: input.actorEmail || null,
        action: input.action,
        entity_type: input.entityType,
        entity_id: input.entityId || null,
        entity_label: input.entityLabel || null,
        description: input.description,
        metadata: cleanMetadata,
        ip_address: input.ipAddress || null,
        user_agent: input.userAgent || null,
      };

      const repo = ActivityLogService.getRepository();
      const result = await repo.insert(payload);
      if (!result.ok) {
        const message =
          result.error instanceof Error
            ? result.error.message
            : typeof result.error === 'object' && result.error && 'message' in result.error
              ? String((result.error as { message?: unknown }).message)
              : String(result.error ?? 'Unknown error');
        console.error('[ActivityLogService] Failed to record activity log:', message);
      }
    } catch (err) {
      console.error('[ActivityLogService] Exception in recordActivityLog:', err);
    }
  }

  static async queryLogs(filters: ActivityLogQueryFilters) {
    const limit = filters.limit || 50;
    const page = filters.page || 1;

    const repo = ActivityLogService.getRepository();
    const result = await repo.query({
      orgId: filters.orgId,
      action: filters.action,
      entityType: filters.entityType,
      actorUserId: filters.actorUserId,
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      search: filters.search,
      page,
      limit,
    });

    if (result.error || !result.data) {
      throw result.error ?? new Error('Failed to query activity logs.');
    }

    return {
      logs: result.data.logs,
      total: result.data.total,
      page,
      limit,
      totalPages: result.data.total ? Math.ceil(result.data.total / limit) : 0,
    };
  }
}
