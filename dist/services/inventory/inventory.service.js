"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.InventoryService = exports.UpdateThresholdsSchema = void 0;
exports.clearInventoryBaselineCache = clearInventoryBaselineCache;
exports.deriveStatus = deriveStatus;
const zod_1 = require("zod");
const types_1 = require("../../models/inventory/types");
const factory_1 = require("../../repositories/factory");
const activity_log_service_1 = require("../activity-logs/activity-log.service");
const inventory_types_1 = require("./inventory.types");
const DEFAULT_MIN_THRESHOLD = 50;
const DashboardFilterSchema = zod_1.z.object({
    filter: zod_1.z.enum(['all', 'low_stock', 'expiring_soon']).optional(),
    include_recent_transactions: zod_1.z.number().int().min(1).max(100).optional(),
});
const RecordTransactionSchema = zod_1.z.object({
    org_id: zod_1.z.string().uuid(),
    performed_by_user_id: zod_1.z.string().uuid(),
    blood_type: zod_1.z.enum(types_1.BLOOD_TYPES),
    transaction_type: zod_1.z.enum(['add_stock', 'usage', 'wastage', 'adjustment']),
    direction: zod_1.z.enum(['in', 'out']).optional(),
    quantity: zod_1.z.number().int().min(1).max(100000),
    min_threshold: zod_1.z.number().int().min(0).max(100000).optional(),
    location: zod_1.z.string().trim().min(1).max(160).optional().nullable(),
    expiry_date: zod_1.z.string().date().optional().nullable(),
    notes: zod_1.z.string().trim().max(1000).optional().nullable(),
    reference_type: zod_1.z.string().trim().max(80).optional().nullable(),
    reference_id: zod_1.z.string().uuid().optional().nullable(),
});
const RecordBatchTransactionSchema = zod_1.z.object({
    org_id: zod_1.z.string().uuid(),
    performed_by_user_id: zod_1.z.string().uuid(),
    reason: zod_1.z.string().trim().max(500).optional(),
    source: zod_1.z.string().trim().max(80).optional(),
    items: zod_1.z
        .array(zod_1.z.object({
        blood_type: zod_1.z.enum(types_1.BLOOD_TYPES),
        transaction_type: zod_1.z.enum(['add_stock', 'usage', 'wastage', 'adjustment']),
        direction: zod_1.z.enum(['in', 'out']).optional(),
        quantity: zod_1.z.number().int().min(1).max(100000),
        min_threshold: zod_1.z.number().int().min(0).max(100000).optional(),
        location: zod_1.z.string().trim().min(1).max(160).optional().nullable(),
        expiry_date: zod_1.z.string().date().optional().nullable(),
        notes: zod_1.z.string().trim().max(1000).optional().nullable(),
    }))
        .min(1)
        .max(50),
});
exports.UpdateThresholdsSchema = zod_1.z.object({
    org_id: zod_1.z.string().uuid(),
    updated_by_user_id: zod_1.z.string().uuid(),
    thresholds: zod_1.z
        .record(zod_1.z.string(), zod_1.z.number().int().min(0).max(100000))
        .refine((obj) => {
        const keys = Object.keys(obj);
        if (keys.length === 0)
            return false;
        return keys.every((key) => types_1.BLOOD_TYPES.includes(key));
    }, { message: 'Thresholds must contain at least one valid blood type (O+, O-, A+, A-, B+, B-, AB+, AB-).' }),
});
const BASELINE_ROWS_TTL_MS = 10 * 60 * 1000;
const baselineRowsEnsuredAtByOrg = new Map();
function clearInventoryBaselineCache(orgId) {
    if (orgId) {
        baselineRowsEnsuredAtByOrg.delete(orgId);
    }
    else {
        baselineRowsEnsuredAtByOrg.clear();
    }
}
function deriveStatus(currentStock, minThreshold) {
    if (currentStock <= 0) {
        return 'critical';
    }
    if (minThreshold <= 0) {
        return 'safe';
    }
    if (currentStock < minThreshold) {
        return currentStock <= Math.max(1, Math.floor(minThreshold * 0.5)) ? 'critical' : 'low';
    }
    return 'safe';
}
function normalizeLocation(location) {
    if (typeof location !== 'string') {
        return null;
    }
    const trimmed = location.trim();
    return trimmed.length > 0 ? trimmed : null;
}
function daysUntil(dateString) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(`${dateString}T00:00:00.000Z`);
    if (Number.isNaN(target.getTime())) {
        return Number.MAX_SAFE_INTEGER;
    }
    const diffMs = target.getTime() - today.getTime();
    return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}
class InventoryService {
    repository;
    constructor(repository) {
        this.repository = repository ?? (0, factory_1.createInventoryRepository)();
    }
    async ensureBaselineRows(orgId) {
        const lastEnsuredAt = baselineRowsEnsuredAtByOrg.get(orgId);
        if (lastEnsuredAt && Date.now() - lastEnsuredAt < BASELINE_ROWS_TTL_MS) {
            return;
        }
        try {
            await this.repository.ensureBaselineRows(orgId);
        }
        catch {
            return;
        }
        const now = Date.now();
        if (baselineRowsEnsuredAtByOrg.size > 100) {
            for (const [k, timestamp] of baselineRowsEnsuredAtByOrg.entries()) {
                if (now - timestamp > BASELINE_ROWS_TTL_MS) {
                    baselineRowsEnsuredAtByOrg.delete(k);
                }
            }
        }
        baselineRowsEnsuredAtByOrg.set(orgId, now);
    }
    toCard(bloodType, rows, customThreshold) {
        const currentStock = rows.reduce((sum, row) => sum + Math.max(0, row.quantity ?? 0), 0);
        const systemMin = rows.reduce((max, row) => Math.max(max, row.min_threshold ?? 0), 0) || DEFAULT_MIN_THRESHOLD;
        const hasCustom = typeof customThreshold === 'number' && Number.isFinite(customThreshold) && customThreshold >= 0;
        const effectiveMin = hasCustom ? customThreshold : systemMin;
        const fillRatio = effectiveMin > 0
            ? Math.min(100, Math.round((currentStock / effectiveMin) * 100))
            : currentStock > 0
                ? 100
                : 0;
        const status = deriveStatus(currentStock, effectiveMin);
        let lastUpdated = null;
        for (const row of rows) {
            if (!row.updated_at)
                continue;
            if (!lastUpdated || row.updated_at > lastUpdated) {
                lastUpdated = row.updated_at;
            }
        }
        return {
            blood_type: bloodType,
            current_stock: currentStock,
            min_threshold: effectiveMin,
            system_min_threshold: systemMin,
            is_custom_threshold: hasCustom && customThreshold !== systemMin,
            fill_ratio: fillRatio,
            status,
            last_updated: lastUpdated,
        };
    }
    async getDashboard(orgId, filterInput = {}) {
        const parsedFilter = DashboardFilterSchema.safeParse(filterInput);
        if (!parsedFilter.success) {
            return {
                data: null,
                error: (0, inventory_types_1.toInventoryError)('INVENTORY_FILTER_INVALID', 'Invalid inventory dashboard filter.', parsedFilter.error.issues),
            };
        }
        await this.ensureBaselineRows(orgId);
        const repoResult = await this.repository.listInventoryAndTransactions(orgId, parsedFilter.data.include_recent_transactions ?? 15);
        if (repoResult.error || !repoResult.data) {
            return {
                data: null,
                error: (0, inventory_types_1.toInventoryError)(repoResult.error?.code ?? 'INVENTORY_FETCH_FAILED', repoResult.error?.message ?? 'Failed to load blood inventory.', repoResult.error?.details),
            };
        }
        const { inventoryRows, transactions, thresholds } = repoResult.data;
        const rowsByType = new Map();
        for (const bloodType of types_1.BLOOD_TYPES) {
            rowsByType.set(bloodType, []);
        }
        for (const row of inventoryRows) {
            if (!rowsByType.has(row.blood_type))
                continue;
            rowsByType.get(row.blood_type)?.push(row);
        }
        const cards = types_1.BLOOD_TYPES.map((bloodType) => this.toCard(bloodType, rowsByType.get(bloodType) ?? [], typeof thresholds[bloodType] === 'number' ? thresholds[bloodType] : null));
        const now = new Date();
        const soon7 = new Date(now);
        soon7.setDate(soon7.getDate() + 7);
        const soon30 = new Date(now);
        soon30.setDate(soon30.getDate() + 30);
        const nowIso = now.toISOString().slice(0, 10);
        const soon7Iso = soon7.toISOString().slice(0, 10);
        const soon30Iso = soon30.toISOString().slice(0, 10);
        const expiringSoon = inventoryRows
            .filter((row) => row.quantity > 0 &&
            !!row.expiry_date &&
            row.expiry_date >= nowIso &&
            row.expiry_date <= soon30Iso)
            .map((row) => ({
            blood_type: row.blood_type,
            quantity: row.quantity,
            expiry_date: row.expiry_date,
            location: row.location,
            days_until_expiry: daysUntil(row.expiry_date),
        }))
            .sort((a, b) => a.days_until_expiry - b.days_until_expiry || b.quantity - a.quantity)
            .slice(0, 20);
        const cardsView = parsedFilter.data.filter === 'low_stock'
            ? cards.filter((card) => card.status === 'low' || card.status === 'critical')
            : parsedFilter.data.filter === 'expiring_soon'
                ? cards.filter((card) => expiringSoon.some((item) => item.blood_type === card.blood_type))
                : cards;
        const totalBags = cards.reduce((sum, card) => sum + card.current_stock, 0);
        const totalCriticalItems = cards.filter((card) => card.status === 'critical').length;
        const expiringNext7Days = inventoryRows
            .filter((row) => row.quantity > 0 &&
            !!row.expiry_date &&
            row.expiry_date >= nowIso &&
            row.expiry_date <= soon7Iso)
            .reduce((sum, row) => sum + row.quantity, 0);
        const lastUpdated = inventoryRows.reduce((latest, row) => {
            if (!row.updated_at)
                return latest;
            if (!latest || row.updated_at > latest)
                return row.updated_at;
            return latest;
        }, null);
        return {
            data: {
                summary: {
                    total_bags: totalBags,
                    total_critical_items: totalCriticalItems,
                    expiring_next_7_days: expiringNext7Days,
                    last_updated: lastUpdated,
                },
                blood_type_cards: cardsView,
                low_stock_alerts: cards.filter((card) => card.status === 'low' || card.status === 'critical'),
                expiring_soon: expiringSoon,
                recent_transactions: transactions,
            },
            error: null,
        };
    }
    async getBloodTypeDetail(orgId, bloodType) {
        await this.ensureBaselineRows(orgId);
        const repoResult = await this.repository.getBloodTypeDetailRows(orgId, bloodType);
        if (repoResult.error || !repoResult.data) {
            return {
                data: null,
                error: (0, inventory_types_1.toInventoryError)(repoResult.error?.code ?? 'INVENTORY_DETAIL_FETCH_FAILED', repoResult.error?.message ?? 'Failed to load blood type detail.', repoResult.error?.details),
            };
        }
        const { rows, history, customThreshold } = repoResult.data;
        const card = this.toCard(bloodType, rows, customThreshold);
        const byLocationMap = new Map();
        for (const row of rows) {
            const location = row.location?.trim() || 'Unspecified';
            byLocationMap.set(location, (byLocationMap.get(location) ?? 0) + Math.max(0, row.quantity));
        }
        const byLocation = Array.from(byLocationMap.entries())
            .map(([location, quantity]) => ({ location, quantity }))
            .sort((a, b) => b.quantity - a.quantity);
        const expiryDistribution = rows
            .filter((row) => row.quantity > 0 && !!row.expiry_date)
            .map((row) => ({
            expiry_date: row.expiry_date,
            quantity: row.quantity,
            days_until_expiry: daysUntil(row.expiry_date),
        }))
            .sort((a, b) => a.days_until_expiry - b.days_until_expiry || b.quantity - a.quantity);
        return {
            data: {
                blood_type: bloodType,
                summary: card,
                by_location: byLocation,
                expiry_distribution: expiryDistribution,
                history,
            },
            error: null,
        };
    }
    async recordTransaction(input) {
        const parsed = RecordTransactionSchema.safeParse(input);
        if (!parsed.success) {
            return {
                data: null,
                error: (0, inventory_types_1.toInventoryError)('INVENTORY_TRANSACTION_INVALID', 'Invalid inventory transaction payload.', parsed.error.issues),
            };
        }
        const payload = parsed.data;
        const direction = payload.transaction_type === 'add_stock' ? 'in' : (payload.direction ?? 'out');
        const normalized = {
            org_id: payload.org_id,
            performed_by_user_id: payload.performed_by_user_id,
            blood_type: payload.blood_type,
            transaction_type: payload.transaction_type,
            direction,
            quantity: payload.quantity,
            min_threshold: payload.min_threshold,
            location: normalizeLocation(payload.location),
            expiry_date: payload.expiry_date ?? null,
            notes: payload.notes ?? null,
            reference_type: payload.reference_type ?? null,
            reference_id: payload.reference_id ?? null,
        };
        const result = await this.repository.executeTransaction(normalized);
        if (result.error || !result.data) {
            return {
                data: null,
                error: (0, inventory_types_1.toInventoryError)(result.error?.code ?? 'INVENTORY_TRANSACTION_FAILED', result.error?.message ?? 'Failed to record inventory transaction.', result.error?.details),
            };
        }
        void activity_log_service_1.ActivityLogService.recordActivityLog({
            orgId: payload.org_id,
            actorUserId: payload.performed_by_user_id,
            action: 'inventory.transaction_created',
            entityType: 'inventory',
            entityId: result.data.id,
            entityLabel: `${payload.quantity} units of ${payload.blood_type}`,
            description: `Recorded inventory transaction: ${payload.transaction_type} (${direction}) of ${payload.quantity} units of ${payload.blood_type}.`,
            metadata: {
                transaction_type: payload.transaction_type,
                blood_type: payload.blood_type,
                quantity: payload.quantity,
                direction,
                location: normalized.location,
                expiry_date: normalized.expiry_date,
            },
        });
        return { data: result.data, error: null };
    }
    async recordBatchTransactions(payload) {
        const parsed = RecordBatchTransactionSchema.safeParse(payload);
        if (!parsed.success) {
            return {
                data: null,
                error: (0, inventory_types_1.toInventoryError)('INVENTORY_BATCH_TRANSACTION_INVALID', 'Invalid inventory batch transaction payload.', parsed.error.issues),
            };
        }
        const { items, org_id, performed_by_user_id, reason, source } = parsed.data;
        const normalizedItems = items.map((item) => {
            const direction = item.transaction_type === 'add_stock' ? 'in' : (item.direction ?? 'out');
            return {
                org_id,
                performed_by_user_id,
                blood_type: item.blood_type,
                transaction_type: item.transaction_type,
                direction,
                quantity: item.quantity,
                min_threshold: item.min_threshold,
                location: normalizeLocation(item.location),
                expiry_date: item.expiry_date ?? null,
                notes: item.notes || reason || null,
                reference_type: source ?? 'batch_update',
                reference_id: null,
            };
        });
        const result = await this.repository.executeBatchTransactions({
            org_id,
            performed_by_user_id,
            items: normalizedItems,
        });
        if (result.error || !result.data) {
            return {
                data: null,
                error: (0, inventory_types_1.toInventoryError)(result.error?.code ?? 'INVENTORY_BATCH_TRANSACTION_FAILED', result.error?.message ?? 'Failed to process inventory batch update.', result.error?.details),
            };
        }
        void activity_log_service_1.ActivityLogService.recordActivityLog({
            orgId: org_id,
            actorUserId: performed_by_user_id,
            action: 'inventory.batch_updated',
            entityType: 'inventory',
            entityLabel: `${result.data.transactions.length} batch movements`,
            description: `Processed atomic batch inventory update (${result.data.transactions.length} movements).`,
            metadata: {
                reason: reason ?? null,
                source: source ?? 'batch_update',
                count: result.data.transactions.length,
                blood_types: Array.from(new Set(normalizedItems.map((i) => i.blood_type))),
            },
        });
        return {
            data: {
                success_count: result.data.transactions.length,
                error_count: 0,
                errors: [],
            },
            error: null,
        };
    }
    async getTransactions(orgId, query) {
        const page = Math.max(1, query.page ?? 1);
        const limit = Math.max(1, Math.min(100, query.limit ?? 10));
        const result = await this.repository.listTransactionsPaginated(orgId, {
            page,
            limit,
            date: query.date,
        });
        if (result.error || !result.data) {
            return {
                data: null,
                error: (0, inventory_types_1.toInventoryError)(result.error?.code ?? 'INVENTORY_TRANSACTIONS_FETCH_FAILED', result.error?.message ?? 'Failed to load inventory transactions.', result.error?.details),
            };
        }
        return {
            data: {
                items: result.data.items,
                total: result.data.total,
                page,
                limit,
            },
            error: null,
        };
    }
    async updateThresholds(input) {
        const parsed = exports.UpdateThresholdsSchema.safeParse(input);
        if (!parsed.success) {
            return {
                data: null,
                error: (0, inventory_types_1.toInventoryError)('INVENTORY_THRESHOLDS_INVALID', 'Invalid safety thresholds payload.', parsed.error.issues),
            };
        }
        const { org_id, updated_by_user_id, thresholds } = parsed.data;
        const typedThresholds = {};
        for (const bt of types_1.BLOOD_TYPES) {
            if (typeof thresholds[bt] === 'number') {
                typedThresholds[bt] = thresholds[bt];
            }
        }
        const result = await this.repository.upsertThresholds(org_id, updated_by_user_id, typedThresholds);
        if (result.error || !result.data) {
            return {
                data: null,
                error: (0, inventory_types_1.toInventoryError)(result.error?.code ?? 'INVENTORY_THRESHOLDS_UPDATE_FAILED', result.error?.message ?? 'Failed to save inventory safety thresholds.', result.error?.details),
            };
        }
        void activity_log_service_1.ActivityLogService.recordActivityLog({
            orgId: org_id,
            actorUserId: updated_by_user_id,
            action: 'inventory.thresholds_updated',
            entityType: 'inventory',
            entityLabel: 'Safety thresholds',
            description: `Updated blood inventory safety thresholds for ${Object.keys(typedThresholds).length} blood type(s).`,
            metadata: { thresholds: typedThresholds },
        });
        return {
            data: { thresholds: result.data },
            error: null,
        };
    }
    async resetThresholds(orgId, actorUserId) {
        const result = await this.repository.resetThresholds(orgId);
        if (result.error || !result.data) {
            return {
                data: null,
                error: (0, inventory_types_1.toInventoryError)(result.error?.code ?? 'INVENTORY_THRESHOLDS_RESET_FAILED', result.error?.message ?? 'Failed to reset inventory safety thresholds.', result.error?.details),
            };
        }
        void activity_log_service_1.ActivityLogService.recordActivityLog({
            orgId,
            actorUserId,
            action: 'inventory.thresholds_reset',
            entityType: 'inventory',
            entityLabel: 'Safety thresholds',
            description: 'Reset blood inventory safety thresholds to system defaults.',
            metadata: { deleted_count: result.data.deletedCount },
        });
        return {
            data: { reset: true, deleted_count: result.data.deletedCount },
            error: null,
        };
    }
}
exports.InventoryService = InventoryService;
