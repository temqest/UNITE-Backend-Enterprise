import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  ActivityLogInsertRecord,
  ActivityLogQueryParams,
  ActivityLogRepository,
  RepositoryResult,
} from '../types';

export class SupabaseActivityLogRepository implements ActivityLogRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async insert(input: ActivityLogInsertRecord): Promise<{ ok: boolean; error?: unknown }> {
    const { error } = await (this.supabase.from('organization_activity_logs') as any).insert(input);
    if (error) {
      return { ok: false, error };
    }
    return { ok: true };
  }

  async query(
    filters: ActivityLogQueryParams
  ): Promise<RepositoryResult<{ logs: Record<string, unknown>[]; total: number }>> {
    const offset = (filters.page - 1) * filters.limit;
    let query = (this.supabase.from('organization_activity_logs') as any)
      .select('*', { count: 'exact' })
      .eq('org_id', filters.orgId);

    if (filters.action) query = query.eq('action', filters.action);
    if (filters.entityType) query = query.eq('entity_type', filters.entityType);
    if (filters.actorUserId) query = query.eq('actor_user_id', filters.actorUserId);
    if (filters.dateFrom) query = query.gte('created_at', filters.dateFrom);
    if (filters.dateTo) query = query.lte('created_at', filters.dateTo);

    const { data, error, count } = await query
      .order('created_at', { ascending: false })
      .range(offset, offset + filters.limit - 1);

    if (error) {
      return {
        data: null,
        error: {
          code: 'ACTIVITY_LOGS_FETCH_FAILED',
          message: 'Failed to load organization activity logs.',
          details: error,
        },
      };
    }

    return {
      data: {
        logs: data ?? [],
        total: count ?? 0,
      },
      error: null,
    };
  }
}
