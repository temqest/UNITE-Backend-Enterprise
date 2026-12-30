import type { SupabaseClient } from '@supabase/supabase-js';
import {
  BLOOD_TYPES,
  type BloodInventoryRow,
  type BloodInventoryTransactionRow,
  type BloodType,
} from '../../models/inventory/types';
import type {
  InventoryRepository,
  NormalizedInventoryTransactionInput,
  RepositoryResult,
} from '../types';

export class SupabaseInventoryRepository implements InventoryRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async ensureBaselineRows(orgId: string): Promise<void> {
    const inventoryTable = this.supabase.from('blood_inventory') as any;
    const { data, error } = await inventoryTable
      .select('blood_type')
      .eq('org_id', orgId)
      .is('location', null)
      .is('expiry_date', null);

    if (error) return;

    const existing = new Set<string>(
      (data ?? []).map((row: Record<string, unknown>) => String(row.blood_type))
    );
    const missingRows = BLOOD_TYPES.filter((bt) => !existing.has(bt)).map((bloodType) => ({
      org_id: orgId,
      blood_type: bloodType,
      quantity: 0,
      min_threshold: 50,
      location: null,
      expiry_date: null,
    }));

    if (missingRows.length > 0) {
      await inventoryTable.insert(missingRows);
    }
  }

  async listInventoryAndTransactions(
    orgId: string,
    recentLimit: number
  ): Promise<
    RepositoryResult<{
      inventoryRows: BloodInventoryRow[];
      transactions: BloodInventoryTransactionRow[];
      thresholds: Record<string, number>;
    }>
  > {
    const inventoryTable = this.supabase.from('blood_inventory') as any;
    const transactionsTable = this.supabase.from('blood_inventory_transactions') as any;
    const thresholdsTable = this.supabase.from('blood_inventory_thresholds') as any;

    const [inventoryResult, transactionsResult, thresholdsResult] = await Promise.all([
      inventoryTable.select('*').eq('org_id', orgId),
      transactionsTable
        .select('*')
        .eq('org_id', orgId)
        .order('created_at', { ascending: false })
        .limit(recentLimit),
      thresholdsTable.select('blood_type, min_threshold').eq('org_id', orgId),
    ]);

    if (inventoryResult.error) {
      return {
        data: null,
        error: {
          code: 'INVENTORY_FETCH_FAILED',
          message: 'Failed to load blood inventory.',
          details: inventoryResult.error,
        },
      };
    }

    if (transactionsResult.error) {
      return {
        data: null,
        error: {
          code: 'INVENTORY_TRANSACTIONS_FETCH_FAILED',
          message: 'Failed to load inventory transactions.',
          details: transactionsResult.error,
        },
      };
    }

    const thresholds: Record<string, number> = {};
    if (!thresholdsResult.error && Array.isArray(thresholdsResult.data)) {
      for (const row of thresholdsResult.data) {
        thresholds[String(row.blood_type)] = Number(row.min_threshold);
      }
    }

    return {
      data: {
        inventoryRows: (inventoryResult.data ?? []) as BloodInventoryRow[],
        transactions: (transactionsResult.data ?? []) as BloodInventoryTransactionRow[],
        thresholds,
      },
      error: null,
    };
  }

  async getBloodTypeDetailRows(
    orgId: string,
    bloodType: BloodType
  ): Promise<
    RepositoryResult<{
      rows: BloodInventoryRow[];
      history: BloodInventoryTransactionRow[];
      customThreshold: number | null;
    }>
  > {
    const inventoryTable = this.supabase.from('blood_inventory') as any;
    const transactionsTable = this.supabase.from('blood_inventory_transactions') as any;
    const thresholdsTable = this.supabase.from('blood_inventory_thresholds') as any;

    const [inventoryResult, historyResult, thresholdResult] = await Promise.all([
      inventoryTable
        .select('*')
        .eq('org_id', orgId)
        .eq('blood_type', bloodType)
        .order('expiry_date', { ascending: true, nullsFirst: false }),
      transactionsTable
        .select('*')
        .eq('org_id', orgId)
        .eq('blood_type', bloodType)
        .order('created_at', { ascending: false })
        .limit(30),
      thresholdsTable
        .select('min_threshold')
        .eq('org_id', orgId)
        .eq('blood_type', bloodType)
        .maybeSingle(),
    ]);

    if (inventoryResult.error) {
      return {
        data: null,
        error: {
          code: 'INVENTORY_DETAIL_FETCH_FAILED',
          message: 'Failed to load blood type detail.',
          details: inventoryResult.error,
        },
      };
    }

    if (historyResult.error) {
      return {
        data: null,
        error: {
          code: 'INVENTORY_HISTORY_FETCH_FAILED',
          message: 'Failed to load blood type history.',
          details: historyResult.error,
        },
      };
    }

    const customThreshold =
      !thresholdResult.error && thresholdResult.data
        ? Number(thresholdResult.data.min_threshold)
        : null;

    return {
      data: {
        rows: (inventoryResult.data ?? []) as BloodInventoryRow[],
        history: (historyResult.data ?? []) as BloodInventoryTransactionRow[],
        customThreshold,
      },
      error: null,
    };
  }

  async executeTransaction(
    input: NormalizedInventoryTransactionInput
  ): Promise<RepositoryResult<BloodInventoryTransactionRow>> {
    const inventoryTable = this.supabase.from('blood_inventory') as any;
    const transactionsTable = this.supabase.from('blood_inventory_transactions') as any;

    if (input.direction === 'in') {
      let batchQuery = inventoryTable
        .select('*')
        .eq('org_id', input.org_id)
        .eq('blood_type', input.blood_type);

      batchQuery = input.location
        ? batchQuery.eq('location', input.location)
        : batchQuery.is('location', null);
      batchQuery = input.expiry_date
        ? batchQuery.eq('expiry_date', input.expiry_date)
        : batchQuery.is('expiry_date', null);

      const existingBatch = await batchQuery.maybeSingle();
      if (existingBatch.error && existingBatch.error.code !== 'PGRST116') {
        return {
          data: null,
          error: {
            code: 'INVENTORY_BATCH_LOOKUP_FAILED',
            message: 'Unable to find inventory batch for add stock.',
            details: existingBatch.error,
          },
        };
      }

      if (existingBatch.data) {
        const updatedQuantity = Math.max(0, Number(existingBatch.data.quantity ?? 0) + input.quantity);
        const updatePayload: Record<string, unknown> = { quantity: updatedQuantity };
        if (typeof input.min_threshold === 'number') {
          updatePayload.min_threshold = input.min_threshold;
        }
        const { error: updateError } = await inventoryTable
          .update(updatePayload)
          .eq('id', existingBatch.data.id)
          .eq('org_id', input.org_id);
        if (updateError) {
          return {
            data: null,
            error: {
              code: 'INVENTORY_BATCH_UPDATE_FAILED',
              message: 'Unable to add stock to existing batch.',
              details: updateError,
            },
          };
        }
      } else {
        const { error: insertError } = await inventoryTable.insert({
          org_id: input.org_id,
          blood_type: input.blood_type,
          quantity: input.quantity,
          min_threshold: input.min_threshold ?? 50,
          location: input.location,
          expiry_date: input.expiry_date,
        });
        if (insertError) {
          return {
            data: null,
            error: {
              code: 'INVENTORY_BATCH_INSERT_FAILED',
              message: 'Unable to create inventory batch.',
              details: insertError,
            },
          };
        }
      }
    } else {
      let rowsQuery = inventoryTable
        .select('*')
        .eq('org_id', input.org_id)
        .eq('blood_type', input.blood_type)
        .gt('quantity', 0);

      if (input.location) {
        rowsQuery = rowsQuery.eq('location', input.location);
      }

      const { data: candidateRows, error: stockLookupError } = await rowsQuery;
      if (stockLookupError) {
        return {
          data: null,
          error: {
            code: 'INVENTORY_STOCK_LOOKUP_FAILED',
            message: 'Unable to fetch current stock for deduction.',
            details: stockLookupError,
          },
        };
      }

      const sortedRows = ((candidateRows ?? []) as BloodInventoryRow[])
        .slice()
        .sort((a, b) => (a.expiry_date ?? '9999-12-31').localeCompare(b.expiry_date ?? '9999-12-31'));

      const available = sortedRows.reduce((sum, row) => sum + Math.max(0, row.quantity), 0);
      if (available < input.quantity) {
        return {
          data: null,
          error: {
            code: 'INVENTORY_INSUFFICIENT_STOCK',
            message: `Insufficient stock for ${input.blood_type}. Requested ${input.quantity}, available ${available}.`,
          },
        };
      }

      let remaining = input.quantity;
      for (const row of sortedRows) {
        if (remaining <= 0) break;
        const deduct = Math.min(remaining, row.quantity);
        const { error: updateError } = await inventoryTable
          .update({ quantity: row.quantity - deduct })
          .eq('id', row.id)
          .eq('org_id', input.org_id);
        if (updateError) {
          return {
            data: null,
            error: {
              code: 'INVENTORY_STOCK_DEDUCTION_FAILED',
              message: 'Unable to deduct inventory stock.',
              details: updateError,
            },
          };
        }
        remaining -= deduct;
      }
    }

    const { data: transactionRow, error: transactionError } = await transactionsTable
      .insert({
        org_id: input.org_id,
        blood_type: input.blood_type,
        transaction_type: input.transaction_type,
        direction: input.direction,
        quantity: input.quantity,
        location: input.location,
        expiry_date: input.expiry_date,
        notes: input.notes,
        reference_type: input.reference_type,
        reference_id: input.reference_id,
        performed_by_user_id: input.performed_by_user_id,
      })
      .select('*')
      .single();

    if (transactionError || !transactionRow) {
      return {
        data: null,
        error: {
          code: 'INVENTORY_TRANSACTION_WRITE_FAILED',
          message: 'Inventory updated but transaction logging failed.',
          details: transactionError,
        },
      };
    }

    return { data: transactionRow as BloodInventoryTransactionRow, error: null };
  }

  async executeBatchTransactions(input: {
    org_id: string;
    performed_by_user_id: string;
    items: NormalizedInventoryTransactionInput[];
  }): Promise<RepositoryResult<{ transactions: BloodInventoryTransactionRow[] }>> {
    const transactions: BloodInventoryTransactionRow[] = [];
    for (let i = 0; i < input.items.length; i++) {
      const res = await this.executeTransaction(input.items[i]);
      if (res.error || !res.data) {
        return {
          data: null,
          error: {
            code: res.error?.code ?? 'INVENTORY_BATCH_TRANSACTION_FAILED',
            message: `Batch item #${i + 1} (${input.items[i].blood_type}): ${res.error?.message ?? 'Failed to apply movement.'}`,
            details: { index: i, blood_type: input.items[i].blood_type },
          },
        };
      }
      transactions.push(res.data);
    }
    return { data: { transactions }, error: null };
  }

  async listTransactionsPaginated(
    orgId: string,
    query: { page: number; limit: number; date?: string }
  ): Promise<RepositoryResult<{ items: BloodInventoryTransactionRow[]; total: number }>> {
    const transactionsTable = this.supabase.from('blood_inventory_transactions') as any;
    let dbQuery = transactionsTable.select('*', { count: 'exact' }).eq('org_id', orgId);

    if (query.date) {
      const nextDate = new Date(query.date);
      if (!Number.isNaN(nextDate.getTime())) {
        nextDate.setUTCDate(nextDate.getUTCDate() + 1);
        const nextDateStr = nextDate.toISOString().slice(0, 10);
        dbQuery = dbQuery
          .gte('created_at', `${query.date}T00:00:00.000Z`)
          .lt('created_at', `${nextDateStr}T00:00:00.000Z`);
      }
    }

    const from = (query.page - 1) * query.limit;
    const to = query.page * query.limit - 1;
    const { data, error, count } = await dbQuery
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      return {
        data: null,
        error: {
          code: 'INVENTORY_TRANSACTIONS_FETCH_FAILED',
          message: 'Failed to load inventory transactions.',
          details: error,
        },
      };
    }

    return {
      data: {
        items: (data ?? []) as BloodInventoryTransactionRow[],
        total: count ?? 0,
      },
      error: null,
    };
  }

  async upsertThresholds(
    orgId: string,
    updatedBy: string,
    thresholds: Partial<Record<BloodType, number>>
  ): Promise<RepositoryResult<Record<string, number>>> {
    const rows = BLOOD_TYPES.filter((bt) => typeof thresholds[bt] === 'number').map((bt) => ({
      org_id: orgId,
      blood_type: bt,
      min_threshold: thresholds[bt] as number,
      updated_by: updatedBy,
    }));

    const table = this.supabase.from('blood_inventory_thresholds') as any;
    if (rows.length > 0) {
      const { error } = await table.upsert(rows, { onConflict: 'org_id,blood_type' });
      if (error) {
        return {
          data: null,
          error: {
            code: 'INVENTORY_THRESHOLDS_UPDATE_FAILED',
            message: 'Failed to save inventory safety thresholds.',
            details: error,
          },
        };
      }
    }

    const { data, error } = await table
      .select('blood_type, min_threshold')
      .eq('org_id', orgId);

    if (error) {
      return {
        data: null,
        error: {
          code: 'INVENTORY_THRESHOLDS_FETCH_FAILED',
          message: 'Failed to fetch saved inventory thresholds.',
          details: error,
        },
      };
    }

    const map: Record<string, number> = {};
    for (const row of data ?? []) {
      map[String(row.blood_type)] = Number(row.min_threshold);
    }
    return { data: map, error: null };
  }

  async resetThresholds(orgId: string): Promise<RepositoryResult<{ deletedCount: number }>> {
    const table = this.supabase.from('blood_inventory_thresholds') as any;
    const { data, error } = await table
      .delete()
      .eq('org_id', orgId)
      .select('blood_type');

    if (error) {
      return {
        data: null,
        error: {
          code: 'INVENTORY_THRESHOLDS_RESET_FAILED',
          message: 'Failed to reset inventory safety thresholds.',
          details: error,
        },
      };
    }

    return { data: { deletedCount: Array.isArray(data) ? data.length : 0 }, error: null };
  }
}
