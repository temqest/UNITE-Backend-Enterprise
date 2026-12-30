import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  FacilityRegistrationRow,
  FacilityRegistrationStatus,
  FacilityType,
} from '../../models/facility_registrations/types';
import type { FacilityRegistrationRepository } from '../types';

export class SupabaseFacilityRegistrationRepository implements FacilityRegistrationRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async checkDuplicates(input: { email: string; licenseId: string }) {
    const registrationsTable = this.supabase.from('facility_registrations') as any;
    const usersTable = this.supabase.from('users') as any;

    const [existingByEmail, existingByLicense, existingUser] = await Promise.all([
      registrationsTable
        .select('id, status')
        .ilike('contact_email', input.email)
        .in('status', ['pending_verification', 'approved'])
        .maybeSingle(),
      registrationsTable
        .select('id, status')
        .ilike('license_id', input.licenseId)
        .in('status', ['pending_verification', 'approved'])
        .maybeSingle(),
      usersTable.select('id').ilike('email', input.email).maybeSingle(),
    ]);

    if (existingByEmail.error || existingByLicense.error || existingUser.error) {
      return {
        data: null,
        error: {
          code: 'REGISTRATION_CHECK_FAILED',
          message: 'Duplicate check failed.',
          details: {
            emailErr: existingByEmail.error,
            licenseErr: existingByLicense.error,
            userErr: existingUser.error,
          },
        },
      };
    }

    return {
      data: {
        emailExists: Boolean(existingByEmail.data || existingUser.data),
        licenseExists: Boolean(existingByLicense.data),
      },
      error: null,
    };
  }

  async createPending(input: {
    authUserId: string | null;
    facilityName: string;
    facilityType: FacilityType;
    representativeName: string;
    contactEmail: string;
    licenseId: string;
    metadata: Record<string, unknown>;
  }) {
    const registrationsTable = this.supabase.from('facility_registrations') as any;
    const { data, error } = await registrationsTable
      .insert({
        auth_user_id: input.authUserId,
        facility_name: input.facilityName,
        facility_type: input.facilityType,
        representative_name: input.representativeName,
        contact_email: input.contactEmail,
        license_id: input.licenseId,
        status: 'pending_verification',
        metadata: input.metadata,
      })
      .select('id, facility_name, facility_type, representative_name, contact_email, license_id, status, created_at')
      .single();

    if (error || !data) {
      if (error?.code === '23505') {
        return { status: 'duplicate' as const };
      }
      return { status: 'error' as const, details: error };
    }

    return {
      status: 'created' as const,
      record: {
        id: String(data.id),
        facility_name: String(data.facility_name),
        facility_type: data.facility_type as FacilityType,
        representative_name: String(data.representative_name),
        contact_email: String(data.contact_email),
        license_id: String(data.license_id),
        status: data.status as FacilityRegistrationStatus,
        created_at: String(data.created_at),
      },
    };
  }

  async list(params: { status?: FacilityRegistrationStatus; limit: number; offset: number }) {
    const registrationsTable = this.supabase.from('facility_registrations') as any;
    let query = registrationsTable
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(params.offset, params.offset + params.limit - 1);

    if (params.status) {
      query = query.eq('status', params.status);
    }

    const { data, count, error } = await query;
    if (error) {
      return {
        data: null,
        error: { code: 'FACILITY_REGISTRATIONS_FETCH_FAILED', message: 'Query failed', details: error },
      };
    }

    return {
      data: {
        items: (data ?? []) as FacilityRegistrationRow[],
        total: typeof count === 'number' ? count : (data ?? []).length,
      },
      error: null,
    };
  }

  async findById(id: string) {
    const registrationsTable = this.supabase.from('facility_registrations') as any;
    const { data, error } = await registrationsTable.select('*').eq('id', id).maybeSingle();
    if (error) {
      return {
        data: null,
        error: { code: 'FACILITY_REGISTRATION_FETCH_FAILED', message: 'Lookup failed', details: error },
      };
    }
    return { data: (data ?? null) as FacilityRegistrationRow | null, error: null };
  }

  async markRejected(input: {
    id: string;
    reviewedBy: string;
    reviewedAt: string;
    rejectionReason: string | null;
  }) {
    const registrationsTable = this.supabase.from('facility_registrations') as any;
    const { data, error } = await registrationsTable
      .update({
        status: 'rejected',
        reviewed_by: input.reviewedBy,
        reviewed_at: input.reviewedAt,
        rejection_reason: input.rejectionReason,
      })
      .eq('id', input.id)
      .select('*')
      .single();

    if (error || !data) {
      return {
        data: null,
        error: { code: 'FACILITY_REJECT_FAILED', message: 'Reject update failed', details: error },
      };
    }
    return { data: data as FacilityRegistrationRow, error: null };
  }

  async createOrganization(input: {
    name: string;
    code: string;
    contactEmail: string;
    metadata: Record<string, unknown>;
  }) {
    const organizationsTable = this.supabase.from('organizations') as any;
    const { data, error } = await organizationsTable
      .insert({
        name: input.name,
        code: input.code,
        contact_email: input.contactEmail,
        is_active: true,
        metadata: input.metadata,
      })
      .select('*')
      .single();

    if (error || !data) {
      if (error?.code === '23505') {
        return { status: 'duplicate_code' as const };
      }
      return { status: 'error' as const, details: error };
    }

    return {
      status: 'created' as const,
      organization: data as Record<string, unknown> & { id: string; code: string },
    };
  }

  async deleteOrganization(orgId: string) {
    const organizationsTable = this.supabase.from('organizations') as any;
    await organizationsTable.delete().eq('id', orgId);
  }

  async createSuperAdminProfile(input: {
    authUserId: string;
    orgId: string;
    email: string;
    firstName: string;
    lastName: string;
  }) {
    const usersTable = this.supabase.from('users') as any;
    const { error } = await usersTable.insert({
      auth_id: input.authUserId,
      org_id: input.orgId,
      email: input.email,
      first_name: input.firstName,
      last_name: input.lastName,
      role: { type: 'super_admin', permissions: ['*'] },
      is_active: true,
    });
    return { ok: !error, error };
  }

  async markApproved(input: {
    id: string;
    organizationId: string;
    reviewedBy: string;
    reviewedAt: string;
  }) {
    const registrationsTable = this.supabase.from('facility_registrations') as any;
    const { data, error } = await registrationsTable
      .update({
        status: 'approved',
        organization_id: input.organizationId,
        reviewed_by: input.reviewedBy,
        reviewed_at: input.reviewedAt,
      })
      .eq('id', input.id)
      .select('*')
      .single();

    if (error || !data) {
      return {
        data: null,
        error: { code: 'FACILITY_APPROVE_UPDATE_FAILED', message: 'Approve update failed', details: error },
      };
    }
    return { data: data as FacilityRegistrationRow, error: null };
  }
}
