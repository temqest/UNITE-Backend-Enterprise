"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SupabaseFacilityRegistrationRepository = void 0;
class SupabaseFacilityRegistrationRepository {
    supabase;
    constructor(supabase) {
        this.supabase = supabase;
    }
    async checkDuplicates(input) {
        const registrationsTable = this.supabase.from('facility_registrations');
        const usersTable = this.supabase.from('users');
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
    async createPending(input) {
        const registrationsTable = this.supabase.from('facility_registrations');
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
                return { status: 'duplicate' };
            }
            return { status: 'error', details: error };
        }
        return {
            status: 'created',
            record: {
                id: String(data.id),
                facility_name: String(data.facility_name),
                facility_type: data.facility_type,
                representative_name: String(data.representative_name),
                contact_email: String(data.contact_email),
                license_id: String(data.license_id),
                status: data.status,
                created_at: String(data.created_at),
            },
        };
    }
    async list(params) {
        const registrationsTable = this.supabase.from('facility_registrations');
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
                items: (data ?? []),
                total: typeof count === 'number' ? count : (data ?? []).length,
            },
            error: null,
        };
    }
    async findById(id) {
        const registrationsTable = this.supabase.from('facility_registrations');
        const { data, error } = await registrationsTable.select('*').eq('id', id).maybeSingle();
        if (error) {
            return {
                data: null,
                error: { code: 'FACILITY_REGISTRATION_FETCH_FAILED', message: 'Lookup failed', details: error },
            };
        }
        return { data: (data ?? null), error: null };
    }
    async markRejected(input) {
        const registrationsTable = this.supabase.from('facility_registrations');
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
        return { data: data, error: null };
    }
    async createOrganization(input) {
        const organizationsTable = this.supabase.from('organizations');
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
                return { status: 'duplicate_code' };
            }
            return { status: 'error', details: error };
        }
        return {
            status: 'created',
            organization: data,
        };
    }
    async deleteOrganization(orgId) {
        const organizationsTable = this.supabase.from('organizations');
        await organizationsTable.delete().eq('id', orgId);
    }
    async createSuperAdminProfile(input) {
        const usersTable = this.supabase.from('users');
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
    async markApproved(input) {
        const registrationsTable = this.supabase.from('facility_registrations');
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
        return { data: data, error: null };
    }
}
exports.SupabaseFacilityRegistrationRepository = SupabaseFacilityRegistrationRepository;
