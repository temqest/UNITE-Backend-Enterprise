"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FacilityRegistrationService = void 0;
const crypto_1 = require("crypto");
const auth_identity_supabase_provider_1 = require("../../repositories/supabase/auth-identity.supabase.provider");
const facility_registration_supabase_repository_1 = require("../../repositories/supabase/facility-registration.supabase.repository");
function isServiceDeps(candidate) {
    return Boolean(candidate &&
        typeof candidate === 'object' &&
        'repository' in candidate &&
        'authProvider' in candidate);
}
function splitRepresentativeName(fullName) {
    const cleaned = fullName.trim().replace(/\s+/g, ' ');
    const parts = cleaned.split(' ');
    if (parts.length <= 1) {
        return { firstName: cleaned || 'Facility', lastName: 'Administrator' };
    }
    return {
        firstName: parts.slice(0, -1).join(' ').slice(0, 50),
        lastName: parts[parts.length - 1].slice(0, 50),
    };
}
function generateOrganizationCode(facilityName) {
    const base = facilityName
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 18);
    const prefix = base.length >= 3 ? base : 'UNITE_FAC';
    const suffix = (0, crypto_1.randomBytes)(3).toString('hex').toUpperCase();
    return `${prefix}_${suffix}`.slice(0, 32);
}
async function sendFacilityEmailBestEffort(input) {
    if (process.env.NODE_ENV === 'test') {
        return;
    }
    const hasSmtp = Boolean(process.env.BREVO_SMPT_Login?.trim()) &&
        Boolean(process.env.BREVO_SMPT_Password?.trim() || process.env.BREVO_SMPT_KEY?.trim());
    if (!hasSmtp) {
        return;
    }
    try {
        // Lazy-load brevo service so missing SMTP env vars do not crash startup/tests
        const brevo = require('../email/brevo.service');
        await brevo.sendEmail(input);
    }
    catch (err) {
        console.warn('[facilities] Email dispatch skipped/failed:', err instanceof Error ? err.message : String(err));
    }
}
class FacilityRegistrationService {
    repository;
    authProvider;
    constructor(depsOrSupabase) {
        if (isServiceDeps(depsOrSupabase)) {
            this.repository = depsOrSupabase.repository;
            this.authProvider = depsOrSupabase.authProvider;
        }
        else {
            this.repository = new facility_registration_supabase_repository_1.SupabaseFacilityRegistrationRepository(depsOrSupabase);
            this.authProvider = new auth_identity_supabase_provider_1.SupabaseAuthIdentityProvider(depsOrSupabase);
        }
    }
    async registerFacility(input) {
        const normalizedEmail = input.email.trim().toLowerCase();
        const normalizedLicenseId = input.licenseId.trim().toUpperCase();
        const facilityName = input.facilityName.trim();
        const representativeName = input.representativeName.trim();
        // 1. Check for existing active/pending registration with same email or license ID
        const dupCheck = await this.repository.checkDuplicates({
            email: normalizedEmail,
            licenseId: normalizedLicenseId,
        });
        if (dupCheck.error || !dupCheck.data) {
            console.error('[facilities] Pre-check query failed:', dupCheck.error?.details);
            return {
                data: null,
                error: {
                    code: 'REGISTRATION_CHECK_FAILED',
                    message: 'Unable to process facility registration right now. Please try again later.',
                    statusCode: 500,
                },
            };
        }
        if (dupCheck.data.emailExists) {
            return {
                data: null,
                error: {
                    code: 'EMAIL_ALREADY_REGISTERED',
                    message: 'An account or pending facility registration already exists for this email address.',
                    statusCode: 409,
                },
            };
        }
        if (dupCheck.data.licenseExists) {
            return {
                data: null,
                error: {
                    code: 'LICENSE_ALREADY_REGISTERED',
                    message: 'A facility registration with this License / Accreditation ID already exists.',
                    statusCode: 409,
                },
            };
        }
        // 2. Create auth identity via configured AuthIdentityProvider (Supabase Auth or AWS Cognito)
        const { firstName, lastName } = splitRepresentativeName(representativeName);
        const authResult = await this.authProvider.createPendingUser({
            email: normalizedEmail,
            password: input.password,
            metadata: {
                role: 'facility_applicant',
                first_name: firstName,
                last_name: lastName,
                facility_name: facilityName,
                facility_type: input.facilityType,
                license_id: normalizedLicenseId,
            },
        });
        if (!authResult.ok) {
            if (authResult.code === 'EMAIL_EXISTS') {
                return {
                    data: null,
                    error: {
                        code: 'EMAIL_ALREADY_REGISTERED',
                        message: authResult.message,
                        statusCode: 409,
                    },
                };
            }
            console.error('[facilities] Auth createPendingUser failed:', authResult.details);
            return {
                data: null,
                error: {
                    code: 'AUTH_ACCOUNT_CREATION_FAILED',
                    message: 'Unable to create facility applicant account.',
                    statusCode: 500,
                },
            };
        }
        const authUserId = authResult.authUserId;
        // 3. Persist pending registration row (rollback auth user if insert fails)
        const createResult = await this.repository.createPending({
            authUserId,
            facilityName,
            facilityType: input.facilityType,
            representativeName,
            contactEmail: normalizedEmail,
            licenseId: normalizedLicenseId,
            metadata: { source: 'web_facility_register' },
        });
        if (createResult.status !== 'created') {
            try {
                await this.authProvider.deleteUser(authUserId);
            }
            catch (cleanupErr) {
                console.error('[facilities] Failed to rollback auth user:', cleanupErr);
            }
            if (createResult.status === 'duplicate') {
                return {
                    data: null,
                    error: {
                        code: 'DUPLICATE_FACILITY_REGISTRATION',
                        message: 'A facility registration with this email or License ID already exists.',
                        statusCode: 409,
                    },
                };
            }
            console.error('[facilities] Failed to insert facility registration:', createResult.details);
            return {
                data: null,
                error: {
                    code: 'FACILITY_REGISTRATION_FAILED',
                    message: 'Failed to submit facility registration. Please try again.',
                    statusCode: 500,
                },
            };
        }
        // 4. Non-blocking receipt email
        void sendFacilityEmailBestEffort({
            to: normalizedEmail,
            subject: `UNITE Facility Registration Received — ${facilityName}`,
            text: `Hello ${representativeName}, we received your facility registration for ${facilityName} (${input.facilityType}, Accreditation ID: ${normalizedLicenseId}). Our verification team will review your credentials and contact you once your workspace is activated.`,
            html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #0f172a; max-width: 580px; margin: 0 auto;">
          <h2 style="color: #ed1010; margin-bottom: 12px;">Facility Registration Received</h2>
          <p>Hello <strong>${representativeName}</strong>,</p>
          <p>We have recorded your registration request for <strong>${facilityName}</strong> (${input.facilityType}) with License / Accreditation ID <code>${normalizedLicenseId}</code>.</p>
          <p>Our verification team will review your credentials and notify you at this address once full platform access is enabled.</p>
          <p style="font-size: 12px; color: #64748b; margin-top: 24px;">UNITE Health Technologies</p>
        </div>
      `,
        });
        return {
            data: createResult.record,
            error: null,
        };
    }
    async listRegistrations(params) {
        const limit = Math.min(Math.max(params.limit ?? 25, 1), 100);
        const offset = Math.max(params.offset ?? 0, 0);
        const res = await this.repository.list({ status: params.status, limit, offset });
        if (res.error || !res.data) {
            console.error('[facilities] Failed to list registrations:', res.error?.details);
            return {
                data: null,
                error: {
                    code: 'FACILITY_REGISTRATIONS_FETCH_FAILED',
                    message: 'Failed to load facility registrations.',
                    statusCode: 500,
                },
            };
        }
        return {
            data: {
                items: res.data.items,
                total: res.data.total,
                limit,
                offset,
            },
            error: null,
        };
    }
    async reviewRegistration(registrationId, reviewerUserId, input) {
        const existingRes = await this.repository.findById(registrationId);
        if (existingRes.error) {
            return {
                data: null,
                error: {
                    code: 'FACILITY_REGISTRATION_FETCH_FAILED',
                    message: 'Failed to load facility registration.',
                    statusCode: 500,
                },
            };
        }
        const existing = existingRes.data;
        if (!existing) {
            return {
                data: null,
                error: {
                    code: 'FACILITY_REGISTRATION_NOT_FOUND',
                    message: 'Facility registration not found.',
                    statusCode: 404,
                },
            };
        }
        if (existing.status !== 'pending_verification') {
            return {
                data: null,
                error: {
                    code: 'FACILITY_REGISTRATION_ALREADY_REVIEWED',
                    message: `This registration has already been ${existing.status}.`,
                    statusCode: 409,
                },
            };
        }
        const nowIso = new Date().toISOString();
        if (input.decision === 'reject') {
            const rejectRes = await this.repository.markRejected({
                id: registrationId,
                reviewedBy: reviewerUserId,
                reviewedAt: nowIso,
                rejectionReason: input.rejectionReason?.trim() ?? null,
            });
            if (rejectRes.error || !rejectRes.data) {
                return {
                    data: null,
                    error: {
                        code: 'FACILITY_REJECT_FAILED',
                        message: 'Failed to reject facility registration.',
                        statusCode: 500,
                    },
                };
            }
            if (existing.auth_user_id) {
                try {
                    await this.authProvider.deleteUser(String(existing.auth_user_id));
                }
                catch (err) {
                    console.warn('[facilities] Failed to delete rejected auth user:', err);
                }
            }
            void sendFacilityEmailBestEffort({
                to: String(existing.contact_email),
                subject: `Update on your UNITE Facility Registration — ${existing.facility_name}`,
                text: `Hello ${existing.representative_name}, your facility registration for ${existing.facility_name} could not be approved at this time. Reason: ${input.rejectionReason ?? 'Credential verification incomplete.'}`,
                html: `
          <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #0f172a; max-width: 580px; margin: 0 auto;">
            <h2 style="color: #0f172a;">Facility Registration Update</h2>
            <p>Hello <strong>${existing.representative_name}</strong>,</p>
            <p>We were unable to approve the facility registration for <strong>${existing.facility_name}</strong> at this time.</p>
            <p><strong>Reason:</strong> ${input.rejectionReason ?? 'Credential verification incomplete.'}</p>
            <p>You may re-submit with updated accreditation details at any time.</p>
          </div>
        `,
            });
            return { data: { registration: rejectRes.data }, error: null };
        }
        // Approve flow: create organization, confirm auth user, create super_admin user profile
        const orgCode = input.organizationCode?.trim().toUpperCase() ||
            generateOrganizationCode(String(existing.facility_name));
        const orgRes = await this.repository.createOrganization({
            name: String(existing.facility_name),
            code: orgCode,
            contactEmail: String(existing.contact_email),
            metadata: {
                facility_type: existing.facility_type,
                license_id: existing.license_id,
                registration_id: existing.id,
            },
        });
        if (orgRes.status !== 'created') {
            return {
                data: null,
                error: {
                    code: 'ORGANIZATION_CREATE_FAILED',
                    message: orgRes.status === 'duplicate_code'
                        ? 'Organization code is already in use.'
                        : 'Failed to provision organization for approved facility.',
                    statusCode: orgRes.status === 'duplicate_code' ? 409 : 500,
                },
            };
        }
        const orgRow = orgRes.organization;
        const authUserId = existing.auth_user_id ? String(existing.auth_user_id) : null;
        if (authUserId) {
            const confirmRes = await this.authProvider.confirmUserEmail(authUserId);
            if (!confirmRes.ok) {
                await this.repository.deleteOrganization(orgRow.id);
                return {
                    data: null,
                    error: {
                        code: 'AUTH_CONFIRM_FAILED',
                        message: 'Failed to activate applicant login credentials.',
                        statusCode: 500,
                    },
                };
            }
            const { firstName, lastName } = splitRepresentativeName(String(existing.representative_name));
            const profileRes = await this.repository.createSuperAdminProfile({
                authUserId,
                orgId: orgRow.id,
                email: String(existing.contact_email),
                firstName,
                lastName,
            });
            if (!profileRes.ok) {
                await this.repository.deleteOrganization(orgRow.id);
                return {
                    data: null,
                    error: {
                        code: 'ADMIN_PROFILE_CREATE_FAILED',
                        message: 'Failed to create facility administrator profile.',
                        statusCode: 500,
                    },
                };
            }
        }
        const approveRes = await this.repository.markApproved({
            id: registrationId,
            organizationId: orgRow.id,
            reviewedBy: reviewerUserId,
            reviewedAt: nowIso,
        });
        if (approveRes.error || !approveRes.data) {
            return {
                data: null,
                error: {
                    code: 'FACILITY_APPROVE_UPDATE_FAILED',
                    message: 'Organization was provisioned, but updating registration status failed.',
                    statusCode: 500,
                },
            };
        }
        void sendFacilityEmailBestEffort({
            to: String(existing.contact_email),
            subject: `Your UNITE Facility Workspace is Approved — ${existing.facility_name}`,
            text: `Hello ${existing.representative_name}, your facility registration for ${existing.facility_name} has been verified and approved. Your organization code is ${orgRow.code}. You can now sign in to UNITE.`,
            html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #0f172a; max-width: 580px; margin: 0 auto;">
          <h2 style="color: #059669;">Facility Approved</h2>
          <p>Hello <strong>${existing.representative_name}</strong>,</p>
          <p>Your facility <strong>${existing.facility_name}</strong> has been verified and activated on UNITE.</p>
          <p><strong>Organization Code:</strong> <code>${orgRow.code}</code></p>
          <p>You can now sign in using your registered email and password.</p>
        </div>
      `,
        });
        return {
            data: {
                registration: approveRes.data,
                organization: orgRow,
            },
            error: null,
        };
    }
}
exports.FacilityRegistrationService = FacilityRegistrationService;
