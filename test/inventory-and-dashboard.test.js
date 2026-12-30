process.env.NODE_ENV = 'test';
process.env.DB_PROVIDER = 'aws_postgres';
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_ANON_KEY;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.BREVO_SMPT_Login;
delete process.env.BREVO_SMPT_Password;

require('ts-node/register/transpile-only');

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const {
  InventoryService,
  clearInventoryBaselineCache,
  deriveStatus,
} = require('../src/services/inventory/inventory.service.ts');
const { ActivityLogService } = require('../src/services/activity-logs/activity-log.service.ts');
const { BLOOD_TYPES } = require('../src/models/inventory/types.ts');

/**
 * In-memory transactional InventoryRepository double that simulates PostgreSQL
 * row-level FOR UPDATE locking, atomic BEGIN/COMMIT/ROLLBACK, and strict org_id scoping.
 */
function createTransactionalInMemoryInventoryRepo() {
  let rows = [];
  let transactions = [];
  let thresholds = new Map(); // key: `${orgId}:${bloodType}` -> number
  let lockChain = Promise.resolve();

  function withLock(fn) {
    const run = lockChain.then(fn, fn);
    lockChain = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  function applyMovement(stateRows, stateTx, input) {
    const now = new Date().toISOString();
    if (input.direction === 'in') {
      const existing = stateRows.find(
        (r) =>
          r.org_id === input.org_id &&
          r.blood_type === input.blood_type &&
          (r.location ?? null) === (input.location ?? null) &&
          (r.expiry_date ?? null) === (input.expiry_date ?? null)
      );
      if (existing) {
        existing.quantity += input.quantity;
        if (typeof input.min_threshold === 'number') {
          existing.min_threshold = input.min_threshold;
        }
        existing.updated_at = now;
        existing.last_updated = now;
      } else {
        stateRows.push({
          id: crypto.randomUUID(),
          org_id: input.org_id,
          blood_type: input.blood_type,
          quantity: input.quantity,
          min_threshold: input.min_threshold ?? 50,
          location: input.location ?? null,
          expiry_date: input.expiry_date ?? null,
          last_updated: now,
          created_at: now,
          updated_at: now,
        });
      }
    } else {
      const candidates = stateRows
        .filter(
          (r) =>
            r.org_id === input.org_id &&
            r.blood_type === input.blood_type &&
            r.quantity > 0 &&
            (!input.location || r.location === input.location)
        )
        .sort((a, b) => (a.expiry_date ?? '9999-12-31').localeCompare(b.expiry_date ?? '9999-12-31'));

      const available = candidates.reduce((sum, r) => sum + r.quantity, 0);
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
      for (const batch of candidates) {
        if (remaining <= 0) break;
        const deduct = Math.min(remaining, batch.quantity);
        batch.quantity -= deduct;
        batch.updated_at = now;
        batch.last_updated = now;
        remaining -= deduct;
      }
    }

    const tx = {
      id: crypto.randomUUID(),
      org_id: input.org_id,
      blood_type: input.blood_type,
      transaction_type: input.transaction_type,
      direction: input.direction,
      quantity: input.quantity,
      location: input.location ?? null,
      expiry_date: input.expiry_date ?? null,
      notes: input.notes ?? null,
      reference_type: input.reference_type ?? null,
      reference_id: input.reference_id ?? null,
      performed_by_user_id: input.performed_by_user_id,
      created_at: now,
    };
    stateTx.unshift(tx);
    return { data: tx, error: null };
  }

  return {
    getRawRows: () => rows,
    async ensureBaselineRows(orgId) {
      const now = new Date().toISOString();
      for (const bt of BLOOD_TYPES) {
        const exists = rows.some(
          (r) => r.org_id === orgId && r.blood_type === bt && r.location === null && r.expiry_date === null
        );
        if (!exists) {
          rows.push({
            id: crypto.randomUUID(),
            org_id: orgId,
            blood_type: bt,
            quantity: 0,
            min_threshold: 50,
            location: null,
            expiry_date: null,
            last_updated: now,
            created_at: now,
            updated_at: now,
          });
        }
      }
    },
    async listInventoryAndTransactions(orgId, recentLimit) {
      const orgThresholds = {};
      for (const [key, val] of thresholds.entries()) {
        const [kOrg, bt] = key.split(':');
        if (kOrg === orgId) orgThresholds[bt] = val;
      }
      return {
        data: {
          inventoryRows: rows.filter((r) => r.org_id === orgId).map((r) => ({ ...r })),
          transactions: transactions.filter((t) => t.org_id === orgId).slice(0, recentLimit),
          thresholds: orgThresholds,
        },
        error: null,
      };
    },
    async getBloodTypeDetailRows(orgId, bloodType) {
      const key = `${orgId}:${bloodType}`;
      return {
        data: {
          rows: rows
            .filter((r) => r.org_id === orgId && r.blood_type === bloodType)
            .map((r) => ({ ...r })),
          history: transactions
            .filter((t) => t.org_id === orgId && t.blood_type === bloodType)
            .slice(0, 30),
          customThreshold: thresholds.has(key) ? thresholds.get(key) : null,
        },
        error: null,
      };
    },
    async executeTransaction(input) {
      return withLock(async () => {
        // Artificial microtask delay to stress concurrent race conditions
        await new Promise((resolve) => setTimeout(resolve, 5));
        const draftRows = rows.map((r) => ({ ...r }));
        const draftTx = [...transactions];
        const res = applyMovement(draftRows, draftTx, input);
        if (res.error) return res;
        rows = draftRows;
        transactions = draftTx;
        return res;
      });
    },
    async executeBatchTransactions(input) {
      return withLock(async () => {
        const draftRows = rows.map((r) => ({ ...r }));
        const draftTx = [...transactions];
        const created = [];
        for (let i = 0; i < input.items.length; i++) {
          const res = applyMovement(draftRows, draftTx, input.items[i]);
          if (res.error) {
            return {
              data: null,
              error: {
                code: res.error.code,
                message: `Batch item #${i + 1} (${input.items[i].blood_type}): ${res.error.message}`,
                details: { index: i },
              },
            };
          }
          created.push(res.data);
        }
        rows = draftRows;
        transactions = draftTx;
        return { data: { transactions: created }, error: null };
      });
    },
    async listTransactionsPaginated(orgId, query) {
      let items = transactions.filter((t) => t.org_id === orgId);
      if (query.date) {
        items = items.filter((t) => t.created_at.slice(0, 10) === query.date);
      }
      const start = (query.page - 1) * query.limit;
      return {
        data: {
          items: items.slice(start, start + query.limit),
          total: items.length,
        },
        error: null,
      };
    },
    async upsertThresholds(orgId, _updatedBy, nextThresholds) {
      for (const [bt, val] of Object.entries(nextThresholds)) {
        if (typeof val === 'number') {
          thresholds.set(`${orgId}:${bt}`, val);
        }
      }
      const map = {};
      for (const [key, val] of thresholds.entries()) {
        const [kOrg, bt] = key.split(':');
        if (kOrg === orgId) map[bt] = val;
      }
      return { data: map, error: null };
    },
    async resetThresholds(orgId) {
      let deletedCount = 0;
      for (const key of Array.from(thresholds.keys())) {
        if (key.startsWith(`${orgId}:`)) {
          thresholds.delete(key);
          deletedCount++;
        }
      }
      return { data: { deletedCount }, error: null };
    },
  };
}

test('Inventory routes and controllers boot cleanly without SUPABASE_URL or Brevo SMTP', () => {
  const { inventoryRouter } = require('../src/api/v1/routes/inventory/inventory.routes.ts');
  assert.ok(inventoryRouter);
  assert.equal(deriveStatus(0, 20), 'critical');
  assert.equal(deriveStatus(10, 20), 'critical');
  assert.equal(deriveStatus(11, 20), 'low');
  assert.equal(deriveStatus(20, 20), 'safe');
});

test('FEFO deduction deducts earliest expiring batch first and prevents negative stock', async () => {
  clearInventoryBaselineCache();
  const auditLogs = [];
  ActivityLogService.setRepositoryOverride({
    async insert(rec) {
      auditLogs.push(rec);
      return { ok: true };
    },
    async query() {
      return { data: { logs: auditLogs, total: auditLogs.length }, error: null };
    },
  });

  const repo = createTransactionalInMemoryInventoryRepo();
  const service = new InventoryService(repo);
  const orgId = crypto.randomUUID();
  const userId = crypto.randomUUID();

  // Add two batches with different expiry dates
  const addLater = await service.recordTransaction({
    org_id: orgId,
    performed_by_user_id: userId,
    blood_type: 'O-',
    transaction_type: 'add_stock',
    quantity: 10,
    location: 'Cold Room A',
    expiry_date: '2027-02-15',
  });
  assert.equal(addLater.error, null);

  const addEarlier = await service.recordTransaction({
    org_id: orgId,
    performed_by_user_id: userId,
    blood_type: 'O-',
    transaction_type: 'add_stock',
    quantity: 6,
    location: 'Cold Room A',
    expiry_date: '2027-01-10',
  });
  assert.equal(addEarlier.error, null);

  // Deduct 8 units -> must exhaust 6 from 2027-01-10 and take 2 from 2027-02-15
  const dispatch = await service.recordTransaction({
    org_id: orgId,
    performed_by_user_id: userId,
    blood_type: 'O-',
    transaction_type: 'usage',
    direction: 'out',
    quantity: 8,
    notes: 'ER trauma dispatch',
  });
  assert.equal(dispatch.error, null);

  const detail = await service.getBloodTypeDetail(orgId, 'O-');
  assert.equal(detail.error, null);
  assert.equal(detail.data.summary.current_stock, 8);
  assert.equal(detail.data.expiry_distribution.length, 1);
  assert.equal(detail.data.expiry_distribution[0].expiry_date, '2027-02-15');
  assert.equal(detail.data.expiry_distribution[0].quantity, 8);

  // Attempting to deduct 9 units must fail with INVENTORY_INSUFFICIENT_STOCK
  const overdraw = await service.recordTransaction({
    org_id: orgId,
    performed_by_user_id: userId,
    blood_type: 'O-',
    transaction_type: 'usage',
    direction: 'out',
    quantity: 9,
  });
  assert.equal(overdraw.data, null);
  assert.equal(overdraw.error.code, 'INVENTORY_INSUFFICIENT_STOCK');
  assert.equal(auditLogs.length, 3);

  ActivityLogService.setRepositoryOverride(null);
});

test('Concurrent stock deductions serialize cleanly and never produce negative stock', async () => {
  clearInventoryBaselineCache();
  ActivityLogService.setRepositoryOverride({
    async insert() {
      return { ok: true };
    },
    async query() {
      return { data: { logs: [], total: 0 }, error: null };
    },
  });

  const repo = createTransactionalInMemoryInventoryRepo();
  const service = new InventoryService(repo);
  const orgId = crypto.randomUUID();
  const userId = crypto.randomUUID();

  await service.recordTransaction({
    org_id: orgId,
    performed_by_user_id: userId,
    blood_type: 'A+',
    transaction_type: 'add_stock',
    quantity: 5,
  });

  // Fire 3 concurrent deductions of 3 units each (total requested = 9, available = 5)
  const results = await Promise.all([
    service.recordTransaction({
      org_id: orgId,
      performed_by_user_id: userId,
      blood_type: 'A+',
      transaction_type: 'usage',
      direction: 'out',
      quantity: 3,
    }),
    service.recordTransaction({
      org_id: orgId,
      performed_by_user_id: userId,
      blood_type: 'A+',
      transaction_type: 'usage',
      direction: 'out',
      quantity: 3,
    }),
    service.recordTransaction({
      org_id: orgId,
      performed_by_user_id: userId,
      blood_type: 'A+',
      transaction_type: 'usage',
      direction: 'out',
      quantity: 3,
    }),
  ]);

  const succeeded = results.filter((r) => !r.error);
  const failed = results.filter((r) => r.error?.code === 'INVENTORY_INSUFFICIENT_STOCK');
  assert.equal(succeeded.length, 1);
  assert.equal(failed.length, 2);

  const detail = await service.getBloodTypeDetail(orgId, 'A+');
  assert.equal(detail.data.summary.current_stock, 2);

  ActivityLogService.setRepositoryOverride(null);
});

test('Atomic batch update rolls back completely if any item has insufficient stock', async () => {
  clearInventoryBaselineCache();
  ActivityLogService.setRepositoryOverride({
    async insert() {
      return { ok: true };
    },
    async query() {
      return { data: { logs: [], total: 0 }, error: null };
    },
  });

  const repo = createTransactionalInMemoryInventoryRepo();
  const service = new InventoryService(repo);
  const orgId = crypto.randomUUID();
  const userId = crypto.randomUUID();

  await service.recordTransaction({
    org_id: orgId,
    performed_by_user_id: userId,
    blood_type: 'B+',
    transaction_type: 'add_stock',
    quantity: 4,
  });

  // First item adds 10 O+, second item tries to deduct 10 B+ (only 4 available)
  const batchRes = await service.recordBatchTransactions({
    org_id: orgId,
    performed_by_user_id: userId,
    reason: 'Shift audit',
    items: [
      { blood_type: 'O+', transaction_type: 'add_stock', direction: 'in', quantity: 10 },
      { blood_type: 'B+', transaction_type: 'usage', direction: 'out', quantity: 10 },
    ],
  });

  assert.equal(batchRes.data, null);
  assert.equal(batchRes.error.code, 'INVENTORY_INSUFFICIENT_STOCK');

  // Verify O+ addition was rolled back atomically
  const dash = await service.getDashboard(orgId);
  const oPlus = dash.data.blood_type_cards.find((c) => c.blood_type === 'O+');
  const bPlus = dash.data.blood_type_cards.find((c) => c.blood_type === 'B+');
  assert.equal(oPlus.current_stock, 0);
  assert.equal(bPlus.current_stock, 4);

  ActivityLogService.setRepositoryOverride(null);
});

test('Threshold validation, server-side persistence, reset, and audit logging', async () => {
  clearInventoryBaselineCache();
  const auditLogs = [];
  ActivityLogService.setRepositoryOverride({
    async insert(rec) {
      auditLogs.push(rec);
      return { ok: true };
    },
    async query() {
      return { data: { logs: auditLogs, total: auditLogs.length }, error: null };
    },
  });

  const repo = createTransactionalInMemoryInventoryRepo();
  const service = new InventoryService(repo);
  const orgId = crypto.randomUUID();
  const userId = crypto.randomUUID();

  // Reject negative threshold
  const negRes = await service.updateThresholds({
    org_id: orgId,
    updated_by_user_id: userId,
    thresholds: { 'O-': -5 },
  });
  assert.equal(negRes.data, null);
  assert.equal(negRes.error.code, 'INVENTORY_THRESHOLDS_INVALID');

  // Reject invalid blood type key
  const badKeyRes = await service.updateThresholds({
    org_id: orgId,
    updated_by_user_id: userId,
    thresholds: { 'X+': 10 },
  });
  assert.equal(badKeyRes.data, null);
  assert.equal(badKeyRes.error.code, 'INVENTORY_THRESHOLDS_INVALID');

  // Accept valid custom thresholds
  const saveRes = await service.updateThresholds({
    org_id: orgId,
    updated_by_user_id: userId,
    thresholds: { 'O-': 15, 'O+': 30 },
  });
  assert.equal(saveRes.error, null);
  assert.equal(saveRes.data.thresholds['O-'], 15);
  assert.equal(saveRes.data.thresholds['O+'], 30);

  const dashAfterSave = await service.getDashboard(orgId);
  const oNegCard = dashAfterSave.data.blood_type_cards.find((c) => c.blood_type === 'O-');
  assert.equal(oNegCard.min_threshold, 15);
  assert.equal(oNegCard.system_min_threshold, 50);
  assert.equal(oNegCard.is_custom_threshold, true);

  // Reset thresholds back to system defaults
  const resetRes = await service.resetThresholds(orgId, userId);
  assert.equal(resetRes.error, null);
  assert.equal(resetRes.data.deleted_count, 2);

  const dashAfterReset = await service.getDashboard(orgId);
  const oNegReset = dashAfterReset.data.blood_type_cards.find((c) => c.blood_type === 'O-');
  assert.equal(oNegReset.min_threshold, 50);
  assert.equal(oNegReset.is_custom_threshold, false);

  assert.equal(auditLogs.some((l) => l.action === 'inventory.thresholds_updated'), true);
  assert.equal(auditLogs.some((l) => l.action === 'inventory.thresholds_reset'), true);

  ActivityLogService.setRepositoryOverride(null);
});

test('Strict tenant (org_id) isolation across inventory stock, transactions, and thresholds', async () => {
  clearInventoryBaselineCache();
  ActivityLogService.setRepositoryOverride({
    async insert() {
      return { ok: true };
    },
    async query() {
      return { data: { logs: [], total: 0 }, error: null };
    },
  });

  const repo = createTransactionalInMemoryInventoryRepo();
  const service = new InventoryService(repo);
  const orgA = crypto.randomUUID();
  const orgB = crypto.randomUUID();
  const userA = crypto.randomUUID();
  const userB = crypto.randomUUID();

  await service.recordTransaction({
    org_id: orgA,
    performed_by_user_id: userA,
    blood_type: 'AB-',
    transaction_type: 'add_stock',
    quantity: 25,
    notes: 'Org A vault',
  });
  await service.updateThresholds({
    org_id: orgA,
    updated_by_user_id: userA,
    thresholds: { 'AB-': 12 },
  });

  // Org B must see 0 AB- stock, 0 transactions, and default 50 threshold
  const dashB = await service.getDashboard(orgB);
  assert.equal(dashB.error, null);
  assert.equal(dashB.data.summary.total_bags, 0);
  assert.equal(dashB.data.recent_transactions.length, 0);
  const abNegB = dashB.data.blood_type_cards.find((c) => c.blood_type === 'AB-');
  assert.equal(abNegB.current_stock, 0);
  assert.equal(abNegB.min_threshold, 50);
  assert.equal(abNegB.is_custom_threshold, false);

  // Org B cannot deduct Org A's stock
  const deductB = await service.recordTransaction({
    org_id: orgB,
    performed_by_user_id: userB,
    blood_type: 'AB-',
    transaction_type: 'usage',
    direction: 'out',
    quantity: 1,
  });
  assert.equal(deductB.data, null);
  assert.equal(deductB.error.code, 'INVENTORY_INSUFFICIENT_STOCK');

  // Org A's stock remains untouched
  const detailA = await service.getBloodTypeDetail(orgA, 'AB-');
  assert.equal(detailA.data.summary.current_stock, 25);

  ActivityLogService.setRepositoryOverride(null);
});
