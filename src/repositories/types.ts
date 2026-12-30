import type {
  FacilityRegistrationRow,
  FacilityRegistrationStatus,
  FacilityType,
} from '../models/facility_registrations/types';
import type {
  BloodInventoryRow,
  BloodInventoryTransactionRow,
  BloodType,
  InventoryTransactionDirection,
  InventoryTransactionType,
} from '../models/inventory/types';
import type { WaitlistRecord } from '../models/waitlist/types';

export interface RepositoryResult<T> {
  data: T | null;
  error: {
    code: string;
    message: string;
    details?: unknown;
  } | null;
}

export interface WaitlistRepository {
  insert(input: {
    email: string;
    source: string;
  }): Promise<
    | { status: 'created'; record: Pick<WaitlistRecord, 'id' | 'created_at'> }
    | { status: 'duplicate' }
    | { status: 'error'; message: string; details?: unknown }
  >;
}

export interface AuthIdentityProvider {
  createPendingUser(input: {
    email: string;
    password: string;
    metadata: Record<string, unknown>;
  }): Promise<
    | { ok: true; authUserId: string }
    | { ok: false; code: 'EMAIL_EXISTS' | 'AUTH_ERROR'; message: string; details?: unknown }
  >;
  confirmUserEmail(authUserId: string): Promise<{ ok: boolean; error?: unknown }>;
  deleteUser(authUserId: string): Promise<{ ok: boolean; error?: unknown }>;
}

export interface FacilityRegistrationRepository {
  checkDuplicates(input: {
    email: string;
    licenseId: string;
  }): Promise<
    RepositoryResult<{
      emailExists: boolean;
      licenseExists: boolean;
    }>
  >;

  createPending(input: {
    authUserId: string | null;
    facilityName: string;
    facilityType: FacilityType;
    representativeName: string;
    contactEmail: string;
    licenseId: string;
    metadata: Record<string, unknown>;
  }): Promise<
    | {
        status: 'created';
        record: {
          id: string;
          facility_name: string;
          facility_type: FacilityType;
          representative_name: string;
          contact_email: string;
          license_id: string;
          status: FacilityRegistrationStatus;
          created_at: string;
        };
      }
    | { status: 'duplicate' }
    | { status: 'error'; details?: unknown }
  >;

  list(params: {
    status?: FacilityRegistrationStatus;
    limit: number;
    offset: number;
  }): Promise<RepositoryResult<{ items: FacilityRegistrationRow[]; total: number }>>;

  findById(id: string): Promise<RepositoryResult<FacilityRegistrationRow | null>>;

  markRejected(input: {
    id: string;
    reviewedBy: string;
    reviewedAt: string;
    rejectionReason: string | null;
  }): Promise<RepositoryResult<FacilityRegistrationRow>>;

  createOrganization(input: {
    name: string;
    code: string;
    contactEmail: string;
    metadata: Record<string, unknown>;
  }): Promise<
    | { status: 'created'; organization: Record<string, unknown> & { id: string; code: string } }
    | { status: 'duplicate_code' }
    | { status: 'error'; details?: unknown }
  >;

  deleteOrganization(orgId: string): Promise<void>;

  createSuperAdminProfile(input: {
    authUserId: string;
    orgId: string;
    email: string;
    firstName: string;
    lastName: string;
  }): Promise<{ ok: boolean; error?: unknown }>;

  markApproved(input: {
    id: string;
    organizationId: string;
    reviewedBy: string;
    reviewedAt: string;
  }): Promise<RepositoryResult<FacilityRegistrationRow>>;
}

export interface NormalizedInventoryTransactionInput {
  org_id: string;
  performed_by_user_id: string;
  blood_type: BloodType;
  transaction_type: InventoryTransactionType;
  direction: InventoryTransactionDirection;
  quantity: number;
  min_threshold?: number;
  location: string | null;
  expiry_date: string | null;
  notes: string | null;
  reference_type: string | null;
  reference_id: string | null;
}

export interface InventoryRepository {
  ensureBaselineRows(orgId: string): Promise<void>;

  listInventoryAndTransactions(
    orgId: string,
    recentLimit: number
  ): Promise<
    RepositoryResult<{
      inventoryRows: BloodInventoryRow[];
      transactions: BloodInventoryTransactionRow[];
      thresholds: Record<string, number>;
    }>
  >;

  getBloodTypeDetailRows(
    orgId: string,
    bloodType: BloodType
  ): Promise<
    RepositoryResult<{
      rows: BloodInventoryRow[];
      history: BloodInventoryTransactionRow[];
      customThreshold: number | null;
    }>
  >;

  executeTransaction(
    input: NormalizedInventoryTransactionInput
  ): Promise<RepositoryResult<BloodInventoryTransactionRow>>;

  executeBatchTransactions(input: {
    org_id: string;
    performed_by_user_id: string;
    items: NormalizedInventoryTransactionInput[];
  }): Promise<RepositoryResult<{ transactions: BloodInventoryTransactionRow[] }>>;

  listTransactionsPaginated(
    orgId: string,
    query: { page: number; limit: number; date?: string }
  ): Promise<RepositoryResult<{ items: BloodInventoryTransactionRow[]; total: number }>>;

  upsertThresholds(
    orgId: string,
    updatedBy: string,
    thresholds: Partial<Record<BloodType, number>>
  ): Promise<RepositoryResult<Record<string, number>>>;

  resetThresholds(orgId: string): Promise<RepositoryResult<{ deletedCount: number }>>;
}

export interface ActivityLogInsertRecord {
  org_id: string;
  actor_user_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  entity_label: string | null;
  description: string;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  user_agent: string | null;
}

export interface ActivityLogQueryParams {
  orgId: string;
  action?: string;
  entityType?: string;
  actorUserId?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  page: number;
  limit: number;
}

export interface ActivityLogRepository {
  insert(input: ActivityLogInsertRecord): Promise<{ ok: boolean; error?: unknown }>;
  query(
    filters: ActivityLogQueryParams
  ): Promise<RepositoryResult<{ logs: Record<string, unknown>[]; total: number }>>;
}

export interface DashboardReadRepository {
  listEvents(input: {
    orgId: string;
    includePublic?: boolean;
    limit?: number;
    statuses?: string[];
    types?: string[];
    fromDate?: string;
    toDate?: string;
  }): Promise<RepositoryResult<Record<string, unknown>[]>>;

  listCoverageAreas(
    orgId: string,
    filters?: { status?: string; area_type?: string; search?: string }
  ): Promise<RepositoryResult<Record<string, unknown>[]>>;

  listStaff(input: {
    orgId: string;
    excludeUserId: string;
    requesterRole?: string;
    roleFilter?: string;
    search?: string;
  }): Promise<RepositoryResult<Record<string, unknown>[]>>;
}
