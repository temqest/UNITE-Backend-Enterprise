import { type Request, type Response } from 'express';
import { z } from 'zod';
import { type BloodType, BLOOD_TYPES } from '../../../../models/inventory/types';
import { InventoryService } from '../../../../services/inventory/inventory.service';

interface AuthenticatedUser {
  id: string;
  org_id?: string;
  is_active?: boolean;
}

interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

function getInventoryService(): InventoryService {
  return new InventoryService();
}

const dashboardQuerySchema = z.object({
  filter: z.enum(['all', 'low_stock', 'expiring_soon']).optional(),
  include_recent_transactions: z.coerce.number().int().min(1).max(100).optional(),
});

const transactionSchema = z.object({
  blood_type: z.enum(BLOOD_TYPES),
  transaction_type: z.enum(['add_stock', 'usage', 'wastage', 'adjustment']),
  direction: z.enum(['in', 'out']).optional(),
  quantity: z.coerce.number().int().min(1).max(100000),
  min_threshold: z.coerce.number().int().min(0).max(100000).optional(),
  location: z.string().trim().max(160).optional().nullable(),
  expiry_date: z.string().date().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  reference_type: z.string().trim().max(80).optional().nullable(),
  reference_id: z.string().uuid().optional().nullable(),
});

const thresholdsBodySchema = z.object({
  thresholds: z.record(z.string(), z.coerce.number().int().min(0).max(100000)),
});

function sendError(res: Response, statusCode: number, error: ApiError): void {
  res.status(statusCode).json({ success: false, error });
}

function mapErrorStatus(code?: string): number {
  if (code === 'INVENTORY_INSUFFICIENT_STOCK') return 409;
  if (code?.endsWith('_INVALID')) return 400;
  return 400;
}

function requireOrgUser(
  req: AuthenticatedRequest,
  res: Response
): req is AuthenticatedRequest & { user: Required<AuthenticatedUser> } {
  if (!req.user?.id || !req.user.org_id || req.user.is_active === false) {
    sendError(res, 401, {
      code: 'UNAUTHORIZED',
      message: 'Active authenticated organization user required.',
    });
    return false;
  }

  return true;
}

export async function getInventoryDashboardController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  if (!requireOrgUser(req, res)) return;

  const parsedQuery = dashboardQuerySchema.safeParse(req.query ?? {});
  if (!parsedQuery.success) {
    sendError(res, 400, {
      code: 'INVENTORY_FILTER_INVALID',
      message: 'Invalid dashboard query parameters.',
      details: parsedQuery.error.issues,
    });
    return;
  }

  const result = await getInventoryService().getDashboard(req.user.org_id, {
    filter: parsedQuery.data.filter,
    include_recent_transactions: parsedQuery.data.include_recent_transactions,
  });

  if (result.error || !result.data) {
    sendError(res, mapErrorStatus(result.error?.code), {
      code: result.error?.code ?? 'INVENTORY_DASHBOARD_FAILED',
      message: result.error?.message ?? 'Failed to load inventory dashboard.',
      details: result.error?.details,
    });
    return;
  }

  res.status(200).json({ success: true, data: result.data });
}

export async function getBloodTypeDetailController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  if (!requireOrgUser(req, res)) return;

  const bloodType = req.params?.bloodType as BloodType | undefined;
  if (!bloodType || !BLOOD_TYPES.includes(bloodType)) {
    sendError(res, 400, {
      code: 'INVENTORY_BLOOD_TYPE_INVALID',
      message: 'bloodType must be one of O+, O-, A+, A-, B+, B-, AB+, AB-.',
    });
    return;
  }

  const result = await getInventoryService().getBloodTypeDetail(req.user.org_id, bloodType);

  if (result.error || !result.data) {
    sendError(res, mapErrorStatus(result.error?.code), {
      code: result.error?.code ?? 'INVENTORY_DETAIL_FAILED',
      message: result.error?.message ?? 'Failed to load blood type detail.',
      details: result.error?.details,
    });
    return;
  }

  res.status(200).json({ success: true, data: result.data });
}

export async function recordInventoryTransactionController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  if (!requireOrgUser(req, res)) return;

  const parsed = transactionSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    sendError(res, 400, {
      code: 'INVENTORY_TRANSACTION_INVALID',
      message: 'Invalid inventory transaction payload.',
      details: parsed.error.issues,
    });
    return;
  }

  const result = await getInventoryService().recordTransaction({
    ...parsed.data,
    org_id: req.user.org_id,
    performed_by_user_id: req.user.id,
  });

  if (result.error || !result.data) {
    sendError(res, mapErrorStatus(result.error?.code), {
      code: result.error?.code ?? 'INVENTORY_TRANSACTION_FAILED',
      message: result.error?.message ?? 'Failed to record inventory transaction.',
      details: result.error?.details,
    });
    return;
  }

  res.status(201).json({ success: true, data: result.data });
}

export async function batchUpdateInventoryController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  if (!requireOrgUser(req, res)) return;

  if (!req.body || !Array.isArray(req.body.items) || req.body.items.length === 0) {
    sendError(res, 400, {
      code: 'INVENTORY_BATCH_TRANSACTION_INVALID',
      message: 'Payload must include a non-empty items array.',
    });
    return;
  }

  const result = await getInventoryService().recordBatchTransactions({
    org_id: req.user.org_id,
    performed_by_user_id: req.user.id,
    reason: req.body.reason,
    source: req.body.source,
    items: req.body.items,
  });

  if (result.error || !result.data) {
    sendError(res, mapErrorStatus(result.error?.code), {
      code: result.error?.code ?? 'INVENTORY_BATCH_TRANSACTION_FAILED',
      message: result.error?.message ?? 'Failed to process inventory batch transaction.',
      details: result.error?.details,
    });
    return;
  }

  res.status(201).json({ success: true, data: result.data });
}

const transactionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  date: z.string().trim().optional(),
});

export async function getInventoryTransactionsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  if (!requireOrgUser(req, res)) return;

  const parsedQuery = transactionsQuerySchema.safeParse(req.query ?? {});
  if (!parsedQuery.success) {
    sendError(res, 400, {
      code: 'INVENTORY_TRANSACTIONS_QUERY_INVALID',
      message: 'Invalid transactions query parameters.',
      details: parsedQuery.error.issues,
    });
    return;
  }

  const result = await getInventoryService().getTransactions(req.user.org_id, {
    page: parsedQuery.data.page,
    limit: parsedQuery.data.limit,
    date: parsedQuery.data.date,
  });

  if (result.error || !result.data) {
    sendError(res, mapErrorStatus(result.error?.code), {
      code: result.error?.code ?? 'INVENTORY_TRANSACTIONS_FETCH_FAILED',
      message: result.error?.message ?? 'Failed to load inventory transactions.',
      details: result.error?.details,
    });
    return;
  }

  res.status(200).json({ success: true, data: result.data });
}

export async function updateInventoryThresholdsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  if (!requireOrgUser(req, res)) return;

  const parsed = thresholdsBodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    sendError(res, 400, {
      code: 'INVENTORY_THRESHOLDS_INVALID',
      message: 'Invalid safety thresholds payload.',
      details: parsed.error.issues,
    });
    return;
  }

  const result = await getInventoryService().updateThresholds({
    org_id: req.user.org_id,
    updated_by_user_id: req.user.id,
    thresholds: parsed.data.thresholds,
  });

  if (result.error || !result.data) {
    sendError(res, mapErrorStatus(result.error?.code), {
      code: result.error?.code ?? 'INVENTORY_THRESHOLDS_UPDATE_FAILED',
      message: result.error?.message ?? 'Failed to save inventory safety thresholds.',
      details: result.error?.details,
    });
    return;
  }

  res.status(200).json({ success: true, data: result.data });
}

export async function resetInventoryThresholdsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  if (!requireOrgUser(req, res)) return;

  const result = await getInventoryService().resetThresholds(req.user.org_id, req.user.id);

  if (result.error || !result.data) {
    sendError(res, mapErrorStatus(result.error?.code), {
      code: result.error?.code ?? 'INVENTORY_THRESHOLDS_RESET_FAILED',
      message: result.error?.message ?? 'Failed to reset inventory safety thresholds.',
      details: result.error?.details,
    });
    return;
  }

  res.status(200).json({ success: true, data: result.data });
}
