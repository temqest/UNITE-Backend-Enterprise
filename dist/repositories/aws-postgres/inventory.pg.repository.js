"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PostgresInventoryRepository = void 0;
const pg_client_1 = require("../../lib/postgres/pg.client");
const types_1 = require("../../models/inventory/types");
function toIsoDate(value) {
    if (!value)
        return null;
    if (value instanceof Date) {
        return value.toISOString().slice(0, 10);
    }
    const str = String(value);
    return str.length >= 10 ? str.slice(0, 10) : str;
}
function toIsoTimestamp(value) {
    if (value instanceof Date) {
        return value.toISOString();
    }
    return value ? String(value) : new Date().toISOString();
}
function mapInventoryRow(row) {
    return {
        id: String(row.id),
        org_id: String(row.org_id),
        blood_type: String(row.blood_type),
        quantity: Number(row.quantity ?? 0),
        min_threshold: Number(row.min_threshold ?? 50),
        expiry_date: toIsoDate(row.expiry_date),
        location: row.location ? String(row.location) : null,
        last_updated: toIsoTimestamp(row.last_updated ?? row.updated_at),
        created_at: toIsoTimestamp(row.created_at),
        updated_at: toIsoTimestamp(row.updated_at),
    };
}
function mapTransactionRow(row) {
    return {
        id: String(row.id),
        org_id: String(row.org_id),
        blood_type: String(row.blood_type),
        transaction_type: String(row.transaction_type),
        direction: String(row.direction),
        quantity: Number(row.quantity ?? 0),
        location: row.location ? String(row.location) : null,
        expiry_date: toIsoDate(row.expiry_date),
        notes: row.notes ? String(row.notes) : null,
        reference_type: row.reference_type ? String(row.reference_type) : null,
        reference_id: row.reference_id ? String(row.reference_id) : null,
        performed_by_user_id: row.performed_by_user_id ? String(row.performed_by_user_id) : null,
        created_at: toIsoTimestamp(row.created_at),
    };
}
class PostgresInventoryRepository {
    async ensureBaselineRows(orgId) {
        const pool = (0, pg_client_1.getPostgresPool)();
        await pool.query(`INSERT INTO public.blood_inventory (org_id, blood_type, quantity, min_threshold, location, expiry_date)
       SELECT $1::uuid, bt, 0, 50, NULL, NULL
       FROM unnest($2::text[]) AS bt
       ON CONFLICT DO NOTHING`, [orgId, types_1.BLOOD_TYPES]);
    }
    async listInventoryAndTransactions(orgId, recentLimit) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const [invRes, txRes, threshRes] = await Promise.all([
                pool.query(`SELECT id, org_id, blood_type, quantity, min_threshold, expiry_date, location, last_updated, created_at, updated_at
           FROM public.blood_inventory
           WHERE org_id = $1`, [orgId]),
                pool.query(`SELECT id, org_id, blood_type, transaction_type, direction, quantity, location, expiry_date, notes, reference_type, reference_id, performed_by_user_id, created_at
           FROM public.blood_inventory_transactions
           WHERE org_id = $1
           ORDER BY created_at DESC
           LIMIT $2`, [orgId, recentLimit]),
                pool.query(`SELECT blood_type, min_threshold
           FROM public.blood_inventory_thresholds
           WHERE org_id = $1`, [orgId]),
            ]);
            const thresholds = {};
            for (const row of threshRes.rows) {
                thresholds[String(row.blood_type)] = Number(row.min_threshold);
            }
            return {
                data: {
                    inventoryRows: invRes.rows.map((r) => mapInventoryRow(r)),
                    transactions: txRes.rows.map((r) => mapTransactionRow(r)),
                    thresholds,
                },
                error: null,
            };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'INVENTORY_FETCH_FAILED',
                    message: 'Failed to load blood inventory.',
                    details: error,
                },
            };
        }
    }
    async getBloodTypeDetailRows(orgId, bloodType) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const [rowsRes, historyRes, threshRes] = await Promise.all([
                pool.query(`SELECT id, org_id, blood_type, quantity, min_threshold, expiry_date, location, last_updated, created_at, updated_at
           FROM public.blood_inventory
           WHERE org_id = $1 AND blood_type = $2
           ORDER BY expiry_date ASC NULLS LAST, id ASC`, [orgId, bloodType]),
                pool.query(`SELECT id, org_id, blood_type, transaction_type, direction, quantity, location, expiry_date, notes, reference_type, reference_id, performed_by_user_id, created_at
           FROM public.blood_inventory_transactions
           WHERE org_id = $1 AND blood_type = $2
           ORDER BY created_at DESC
           LIMIT 30`, [orgId, bloodType]),
                pool.query(`SELECT min_threshold
           FROM public.blood_inventory_thresholds
           WHERE org_id = $1 AND blood_type = $2`, [orgId, bloodType]),
            ]);
            return {
                data: {
                    rows: rowsRes.rows.map((r) => mapInventoryRow(r)),
                    history: historyRes.rows.map((r) => mapTransactionRow(r)),
                    customThreshold: threshRes.rows.length > 0 ? Number(threshRes.rows[0].min_threshold) : null,
                },
                error: null,
            };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'INVENTORY_DETAIL_FETCH_FAILED',
                    message: 'Failed to load blood type detail.',
                    details: error,
                },
            };
        }
    }
    async applyMovementOnClient(client, input) {
        if (input.direction === 'in') {
            const existingRes = await client.query(`SELECT id, quantity
         FROM public.blood_inventory
         WHERE org_id = $1
           AND blood_type = $2
           AND COALESCE(NULLIF(trim(location), ''), 'UNSPECIFIED') = COALESCE(NULLIF(trim($3::text), ''), 'UNSPECIFIED')
           AND COALESCE(expiry_date, DATE '9999-12-31') = COALESCE($4::date, DATE '9999-12-31')
         FOR UPDATE`, [input.org_id, input.blood_type, input.location, input.expiry_date]);
            if (existingRes.rows.length > 0) {
                const row = existingRes.rows[0];
                const nextQty = Math.max(0, Number(row.quantity ?? 0) + input.quantity);
                if (typeof input.min_threshold === 'number') {
                    await client.query(`UPDATE public.blood_inventory
             SET quantity = $1, min_threshold = $2
             WHERE id = $3 AND org_id = $4`, [nextQty, input.min_threshold, row.id, input.org_id]);
                }
                else {
                    await client.query(`UPDATE public.blood_inventory
             SET quantity = $1
             WHERE id = $2 AND org_id = $3`, [nextQty, row.id, input.org_id]);
                }
            }
            else {
                await client.query(`INSERT INTO public.blood_inventory (org_id, blood_type, quantity, min_threshold, location, expiry_date)
           VALUES ($1, $2, $3, $4, $5, $6)`, [
                    input.org_id,
                    input.blood_type,
                    input.quantity,
                    input.min_threshold ?? 50,
                    input.location,
                    input.expiry_date,
                ]);
            }
        }
        else {
            // Lock all positive-stock batches for this org + blood_type in deterministic FEFO order
            const candidateRes = input.location
                ? await client.query(`SELECT id, quantity, expiry_date
             FROM public.blood_inventory
             WHERE org_id = $1 AND blood_type = $2 AND quantity > 0 AND location = $3
             ORDER BY expiry_date ASC NULLS LAST, id ASC
             FOR UPDATE`, [input.org_id, input.blood_type, input.location])
                : await client.query(`SELECT id, quantity, expiry_date
             FROM public.blood_inventory
             WHERE org_id = $1 AND blood_type = $2 AND quantity > 0
             ORDER BY expiry_date ASC NULLS LAST, id ASC
             FOR UPDATE`, [input.org_id, input.blood_type]);
            const available = candidateRes.rows.reduce((sum, row) => sum + Math.max(0, Number(row.quantity ?? 0)), 0);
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
            for (const row of candidateRes.rows) {
                if (remaining <= 0)
                    break;
                const rowQty = Number(row.quantity ?? 0);
                const deduct = Math.min(remaining, rowQty);
                const nextQty = rowQty - deduct;
                await client.query(`UPDATE public.blood_inventory
           SET quantity = $1
           WHERE id = $2 AND org_id = $3`, [nextQty, row.id, input.org_id]);
                remaining -= deduct;
            }
        }
        const txInsert = await client.query(`INSERT INTO public.blood_inventory_transactions
         (org_id, blood_type, transaction_type, direction, quantity, location, expiry_date, notes, reference_type, reference_id, performed_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id, org_id, blood_type, transaction_type, direction, quantity, location, expiry_date, notes, reference_type, reference_id, performed_by_user_id, created_at`, [
            input.org_id,
            input.blood_type,
            input.transaction_type,
            input.direction,
            input.quantity,
            input.location,
            input.expiry_date,
            input.notes,
            input.reference_type,
            input.reference_id,
            input.performed_by_user_id,
        ]);
        return {
            data: mapTransactionRow(txInsert.rows[0]),
            error: null,
        };
    }
    async executeTransaction(input) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const result = await this.applyMovementOnClient(client, input);
            if (result.error || !result.data) {
                await client.query('ROLLBACK');
                return result;
            }
            await client.query('COMMIT');
            return result;
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            return {
                data: null,
                error: {
                    code: 'INVENTORY_TRANSACTION_WRITE_FAILED',
                    message: 'Failed to execute inventory transaction.',
                    details: error,
                },
            };
        }
        finally {
            client.release();
        }
    }
    async executeBatchTransactions(input) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            // Pre-lock all touched blood types in canonical order to avoid deadlocks under concurrency
            const touchedTypes = Array.from(new Set(input.items.map((item) => item.blood_type))).sort((a, b) => types_1.BLOOD_TYPES.indexOf(a) - types_1.BLOOD_TYPES.indexOf(b));
            for (const bt of touchedTypes) {
                await client.query(`SELECT id
           FROM public.blood_inventory
           WHERE org_id = $1 AND blood_type = $2
           ORDER BY id ASC
           FOR UPDATE`, [input.org_id, bt]);
            }
            const transactions = [];
            for (let i = 0; i < input.items.length; i++) {
                const res = await this.applyMovementOnClient(client, input.items[i]);
                if (res.error || !res.data) {
                    await client.query('ROLLBACK');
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
            await client.query('COMMIT');
            return { data: { transactions }, error: null };
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            return {
                data: null,
                error: {
                    code: 'INVENTORY_BATCH_TRANSACTION_FAILED',
                    message: 'Failed to process atomic inventory batch update.',
                    details: error,
                },
            };
        }
        finally {
            client.release();
        }
    }
    async listTransactionsPaginated(orgId, query) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const offset = (query.page - 1) * query.limit;
            const conditions = ['org_id = $1'];
            const params = [orgId];
            if (query.date) {
                const parsed = new Date(`${query.date}T00:00:00.000Z`);
                if (!Number.isNaN(parsed.getTime())) {
                    const nextDate = new Date(parsed);
                    nextDate.setUTCDate(nextDate.getUTCDate() + 1);
                    params.push(parsed.toISOString(), nextDate.toISOString());
                    conditions.push(`created_at >= $${params.length - 1} AND created_at < $${params.length}`);
                }
            }
            const whereSql = conditions.join(' AND ');
            const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM public.blood_inventory_transactions WHERE ${whereSql}`, params);
            const listParams = [...params, query.limit, offset];
            const itemsRes = await pool.query(`SELECT id, org_id, blood_type, transaction_type, direction, quantity, location, expiry_date, notes, reference_type, reference_id, performed_by_user_id, created_at
         FROM public.blood_inventory_transactions
         WHERE ${whereSql}
         ORDER BY created_at DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`, listParams);
            return {
                data: {
                    items: itemsRes.rows.map((r) => mapTransactionRow(r)),
                    total: Number(countRes.rows[0]?.total ?? 0),
                },
                error: null,
            };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'INVENTORY_TRANSACTIONS_FETCH_FAILED',
                    message: 'Failed to load inventory transactions.',
                    details: error,
                },
            };
        }
    }
    async upsertThresholds(orgId, updatedBy, thresholds) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            for (const bt of types_1.BLOOD_TYPES) {
                const value = thresholds[bt];
                if (typeof value !== 'number')
                    continue;
                await client.query(`INSERT INTO public.blood_inventory_thresholds (org_id, blood_type, min_threshold, updated_by)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (org_id, blood_type)
           DO UPDATE SET min_threshold = EXCLUDED.min_threshold, updated_by = EXCLUDED.updated_by, updated_at = NOW()`, [orgId, bt, value, updatedBy]);
            }
            const res = await client.query(`SELECT blood_type, min_threshold
         FROM public.blood_inventory_thresholds
         WHERE org_id = $1`, [orgId]);
            await client.query('COMMIT');
            const map = {};
            for (const row of res.rows) {
                map[String(row.blood_type)] = Number(row.min_threshold);
            }
            return { data: map, error: null };
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            return {
                data: null,
                error: {
                    code: 'INVENTORY_THRESHOLDS_UPDATE_FAILED',
                    message: 'Failed to save inventory safety thresholds.',
                    details: error,
                },
            };
        }
        finally {
            client.release();
        }
    }
    async resetThresholds(orgId) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const res = await pool.query(`DELETE FROM public.blood_inventory_thresholds WHERE org_id = $1`, [orgId]);
            return { data: { deletedCount: res.rowCount ?? 0 }, error: null };
        }
        catch (error) {
            return {
                data: null,
                error: {
                    code: 'INVENTORY_THRESHOLDS_RESET_FAILED',
                    message: 'Failed to reset inventory safety thresholds.',
                    details: error,
                },
            };
        }
    }
}
exports.PostgresInventoryRepository = PostgresInventoryRepository;
