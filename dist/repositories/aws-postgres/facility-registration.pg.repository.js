"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PostgresFacilityRegistrationRepository = void 0;
const pg_client_1 = require("../../lib/postgres/pg.client");
class PostgresFacilityRegistrationRepository {
    async checkDuplicates(input) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const [byEmail, byLicense, byUser] = await Promise.all([
                pool.query(`SELECT id FROM public.facility_registrations
           WHERE lower(contact_email) = lower($1) AND status IN ('pending_verification', 'approved')
           LIMIT 1`, [input.email]),
                pool.query(`SELECT id FROM public.facility_registrations
           WHERE upper(license_id) = upper($1) AND status IN ('pending_verification', 'approved')
           LIMIT 1`, [input.licenseId]),
                pool.query(`SELECT id FROM public.users WHERE lower(email) = lower($1) LIMIT 1`, [input.email]),
            ]);
            return {
                data: {
                    emailExists: byEmail.rows.length > 0 || byUser.rows.length > 0,
                    licenseExists: byLicense.rows.length > 0,
                },
                error: null,
            };
        }
        catch (error) {
            return {
                data: null,
                error: { code: 'REGISTRATION_CHECK_FAILED', message: 'Duplicate check failed.', details: error },
            };
        }
    }
    async createPending(input) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const res = await pool.query(`INSERT INTO public.facility_registrations
          (auth_user_id, facility_name, facility_type, representative_name, contact_email, license_id, status, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending_verification', $7::jsonb)
         RETURNING id, facility_name, facility_type, representative_name, contact_email, license_id, status, created_at`, [
                input.authUserId,
                input.facilityName,
                input.facilityType,
                input.representativeName,
                input.contactEmail,
                input.licenseId,
                JSON.stringify(input.metadata),
            ]);
            const data = res.rows[0];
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
        catch (error) {
            if (error?.code === '23505')
                return { status: 'duplicate' };
            return { status: 'error', details: error };
        }
    }
    async list(params) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const where = params.status ? `WHERE status = $1` : '';
            const values = params.status
                ? [params.status, params.limit, params.offset]
                : [params.limit, params.offset];
            const limitIdx = params.status ? '$2' : '$1';
            const offsetIdx = params.status ? '$3' : '$2';
            const [rowsRes, countRes] = await Promise.all([
                pool.query(`SELECT * FROM public.facility_registrations ${where} ORDER BY created_at DESC LIMIT ${limitIdx} OFFSET ${offsetIdx}`, values),
                pool.query(`SELECT COUNT(*)::int AS total FROM public.facility_registrations ${where}`, params.status ? [params.status] : []),
            ]);
            return {
                data: {
                    items: rowsRes.rows,
                    total: Number(countRes.rows[0]?.total ?? rowsRes.rows.length),
                },
                error: null,
            };
        }
        catch (error) {
            return {
                data: null,
                error: { code: 'FACILITY_REGISTRATIONS_FETCH_FAILED', message: 'Query failed', details: error },
            };
        }
    }
    async findById(id) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const res = await pool.query(`SELECT * FROM public.facility_registrations WHERE id = $1 LIMIT 1`, [id]);
            return { data: (res.rows[0] ?? null), error: null };
        }
        catch (error) {
            return {
                data: null,
                error: { code: 'FACILITY_REGISTRATION_FETCH_FAILED', message: 'Lookup failed', details: error },
            };
        }
    }
    async markRejected(input) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const res = await pool.query(`UPDATE public.facility_registrations
         SET status = 'rejected', reviewed_by = $2, reviewed_at = $3, rejection_reason = $4
         WHERE id = $1 RETURNING *`, [input.id, input.reviewedBy, input.reviewedAt, input.rejectionReason]);
            return { data: res.rows[0], error: null };
        }
        catch (error) {
            return {
                data: null,
                error: { code: 'FACILITY_REJECT_FAILED', message: 'Reject update failed', details: error },
            };
        }
    }
    async createOrganization(input) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const res = await pool.query(`INSERT INTO public.organizations (name, code, contact_email, is_active, metadata)
         VALUES ($1, $2, $3, true, $4::jsonb) RETURNING *`, [input.name, input.code, input.contactEmail, JSON.stringify(input.metadata)]);
            return {
                status: 'created',
                organization: res.rows[0],
            };
        }
        catch (error) {
            if (error?.code === '23505')
                return { status: 'duplicate_code' };
            return { status: 'error', details: error };
        }
    }
    async deleteOrganization(orgId) {
        const pool = (0, pg_client_1.getPostgresPool)();
        await pool.query(`DELETE FROM public.organizations WHERE id = $1`, [orgId]);
    }
    async createSuperAdminProfile(input) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            await pool.query(`INSERT INTO public.users (auth_id, org_id, email, first_name, last_name, role, is_active, email_verified_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, true, NOW())`, [
                input.authUserId,
                input.orgId,
                input.email,
                input.firstName,
                input.lastName,
                JSON.stringify({ type: 'super_admin', permissions: ['*'] }),
            ]);
            return { ok: true };
        }
        catch (error) {
            return { ok: false, error };
        }
    }
    async markApproved(input) {
        try {
            const pool = (0, pg_client_1.getPostgresPool)();
            const res = await pool.query(`UPDATE public.facility_registrations
         SET status = 'approved', organization_id = $2, reviewed_by = $3, reviewed_at = $4
         WHERE id = $1 RETURNING *`, [input.id, input.organizationId, input.reviewedBy, input.reviewedAt]);
            return { data: res.rows[0], error: null };
        }
        catch (error) {
            return {
                data: null,
                error: { code: 'FACILITY_APPROVE_UPDATE_FAILED', message: 'Approve update failed', details: error },
            };
        }
    }
}
exports.PostgresFacilityRegistrationRepository = PostgresFacilityRegistrationRepository;
