import type {
  FacilityRegistrationRow,
  FacilityRegistrationStatus,
  FacilityType,
} from '../models/facility_registrations/types';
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
