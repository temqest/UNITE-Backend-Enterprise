"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.donorSignupController = donorSignupController;
exports.getDonorDashboardController = getDonorDashboardController;
exports.getDonorProfileController = getDonorProfileController;
exports.updateDonorProfileController = updateDonorProfileController;
exports.activateDonorAccountController = activateDonorAccountController;
exports.listPublicDonorEventsController = listPublicDonorEventsController;
exports.applyDonorToEventController = applyDonorToEventController;
exports.cancelDonorEventRegistrationController = cancelDonorEventRegistrationController;
exports.listDonorRegistrationsController = listDonorRegistrationsController;
exports.listDonorDonationsController = listDonorDonationsController;
exports.getDonorCertificateController = getDonorCertificateController;
const database_config_1 = require("../../../../config/database.config");
const factory_1 = require("../../../../repositories/factory");
const local_auth_service_1 = require("../../../../services/auth/local-auth.service");
const donor_service_1 = require("../../../../services/users/donor.service");
const supabase_client_1 = require("../../../../lib/supabase/supabase.client");
const donorService = new donor_service_1.DonorService(supabase_client_1.supabaseServer);
function isPostgresMode() {
    const cfg = (0, database_config_1.getDatabaseConfig)();
    return cfg.provider === 'aws_postgres';
}
function sendError(res, statusCode, error) {
    res.status(statusCode).json({ success: false, error });
}
function pickString(body, snake, camel) {
    if (typeof body[snake] === 'string')
        return body[snake];
    if (typeof body[camel] === 'string')
        return body[camel];
    return undefined;
}
function pickNullableString(body, snake, camel) {
    if (body[snake] === null || body[camel] === null)
        return null;
    if (typeof body[snake] === 'string')
        return body[snake] || null;
    if (typeof body[camel] === 'string')
        return body[camel] || null;
    return undefined;
}
function pickNumber(body, snake, camel) {
    const raw = body[snake] !== undefined ? body[snake] : body[camel];
    if (typeof raw === 'number' && Number.isFinite(raw))
        return raw;
    if (typeof raw === 'string' && raw.trim() !== '') {
        const n = Number(raw);
        if (Number.isFinite(n))
            return n;
    }
    return undefined;
}
function pickObject(body, snake, camel) {
    const raw = body[snake] !== undefined ? body[snake] : body[camel];
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        return raw;
    }
    return undefined;
}
function requireActiveDonorId(req, res) {
    if (!req.user?.id || req.user.is_active === false) {
        sendError(res, 401, {
            code: 'UNAUTHORIZED',
            message: 'Active donor account is required.',
        });
        return null;
    }
    return req.user.id;
}
async function donorSignupController(req, res) {
    try {
        const body = req.body ?? {};
        const bloodTypeRaw = pickString(body, 'blood_type', 'bloodType');
        const firstName = pickString(body, 'first_name', 'firstName') ?? '';
        const lastName = pickString(body, 'last_name', 'lastName') ?? '';
        const phoneNumber = pickString(body, 'phone_number', 'phoneNumber');
        const orgCode = pickString(body, 'org_code', 'orgCode');
        const dbConfig = (0, database_config_1.getDatabaseConfig)();
        if (dbConfig.authProvider === 'local_jwt' || dbConfig.provider === 'aws_postgres') {
            const localAuth = new local_auth_service_1.LocalAuthService();
            const localRes = await localAuth.donorSignup({
                email: String(body.email ?? ''),
                password: String(body.password ?? ''),
                first_name: firstName,
                last_name: lastName,
                blood_type: bloodTypeRaw ? bloodTypeRaw.toUpperCase() : undefined,
                phone_number: phoneNumber,
                province: typeof body.province === 'string' ? body.province : undefined,
                city: typeof body.city === 'string' ? body.city : undefined,
            });
            if (localRes.error || !localRes.data) {
                sendError(res, localRes.error?.statusCode ?? 400, {
                    code: localRes.error?.code ?? 'DONOR_SIGNUP_FAILED',
                    message: localRes.error?.message ?? 'Failed to create donor signup.',
                });
                return;
            }
            res.status(201).json({ success: true, data: localRes.data });
            return;
        }
        const result = await donorService.donorSignup({
            email: String(body.email ?? ''),
            password: String(body.password ?? ''),
            first_name: firstName,
            last_name: lastName,
            blood_type: bloodTypeRaw ? bloodTypeRaw.toUpperCase() : undefined,
            phone_number: phoneNumber,
            province: typeof body.province === 'string' ? body.province : undefined,
            city: typeof body.city === 'string' ? body.city : undefined,
            org_code: orgCode,
        });
        if (result.error || !result.data) {
            sendError(res, 400, {
                code: result.error?.code ?? 'DONOR_SIGNUP_FAILED',
                message: result.error?.message ?? 'Failed to create donor signup.',
            });
            return;
        }
        res.status(201).json({ success: true, data: result.data });
    }
    catch (error) {
        console.error('[donor] donorSignupController error:', error);
        sendError(res, 500, {
            code: 'DONOR_SIGNUP_ERROR',
            message: 'Unexpected error during donor signup.',
        });
    }
}
async function getDonorDashboardController(req, res) {
    try {
        const userId = requireActiveDonorId(req, res);
        if (!userId)
            return;
        if (isPostgresMode()) {
            const repo = (0, factory_1.createDonorRepository)();
            const result = await repo.getDashboard(userId);
            if (result.error || !result.data) {
                sendError(res, result.error?.statusCode ?? 400, {
                    code: result.error?.code ?? 'DONOR_DASHBOARD_FAILED',
                    message: result.error?.message ?? 'Failed to load donor dashboard.',
                });
                return;
            }
            res.status(200).json({ success: true, data: result.data });
            return;
        }
        const result = await donorService.getDonorDashboard(userId);
        if (result.error || !result.data) {
            sendError(res, 400, {
                code: result.error?.code ?? 'DONOR_DASHBOARD_FAILED',
                message: result.error?.message ?? 'Failed to load donor dashboard.',
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch (error) {
        console.error('[donor] getDonorDashboardController error:', error);
        sendError(res, 500, {
            code: 'DONOR_DASHBOARD_ERROR',
            message: 'Unexpected error while loading donor dashboard.',
        });
    }
}
async function getDonorProfileController(req, res) {
    try {
        const userId = requireActiveDonorId(req, res);
        if (!userId)
            return;
        if (isPostgresMode()) {
            const repo = (0, factory_1.createDonorRepository)();
            const result = await repo.getProfile(userId);
            if (result.error || !result.data) {
                sendError(res, result.error?.statusCode ?? 400, {
                    code: result.error?.code ?? 'DONOR_PROFILE_FETCH_FAILED',
                    message: result.error?.message ?? 'Failed to load donor profile.',
                });
                return;
            }
            res.status(200).json({ success: true, data: result.data });
            return;
        }
        const result = await donorService.getDonorProfile(userId);
        if (result.error || !result.data) {
            sendError(res, 400, {
                code: result.error?.code ?? 'DONOR_PROFILE_FETCH_FAILED',
                message: result.error?.message ?? 'Failed to load donor profile.',
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch (error) {
        console.error('[donor] getDonorProfileController error:', error);
        sendError(res, 500, {
            code: 'DONOR_PROFILE_FETCH_ERROR',
            message: 'Unexpected error while loading donor profile.',
        });
    }
}
async function updateDonorProfileController(req, res) {
    try {
        const userId = requireActiveDonorId(req, res);
        if (!userId)
            return;
        const body = req.body ?? {};
        const bloodTypeRaw = pickString(body, 'blood_type', 'bloodType');
        if (isPostgresMode()) {
            const repo = (0, factory_1.createDonorRepository)();
            const result = await repo.updateProfile(userId, {
                first_name: pickString(body, 'first_name', 'firstName'),
                last_name: pickString(body, 'last_name', 'lastName'),
                phone_number: pickString(body, 'phone_number', 'phoneNumber'),
                blood_type: bloodTypeRaw ? bloodTypeRaw.toUpperCase() : undefined,
                province: typeof body.province === 'string' ? body.province : undefined,
                city: typeof body.city === 'string' ? body.city : undefined,
                weight_kg: pickNumber(body, 'weight_kg', 'weightKg'),
                date_of_birth: pickNullableString(body, 'date_of_birth', 'dateOfBirth'),
                last_donation_date: pickNullableString(body, 'last_donation_date', 'lastDonationDate'),
                emergency_contact: pickObject(body, 'emergency_contact', 'emergencyContact'),
                notification_preferences: pickObject(body, 'notification_preferences', 'notificationPreferences'),
                health_info: pickObject(body, 'health_info', 'healthInfo'),
            });
            if (result.error || !result.data) {
                sendError(res, result.error?.statusCode ?? 400, {
                    code: result.error?.code ?? 'DONOR_PROFILE_UPDATE_FAILED',
                    message: result.error?.message ?? 'Failed to update donor profile.',
                });
                return;
            }
            res.status(200).json({ success: true, data: result.data });
            return;
        }
        const result = await donorService.updateDonorProfile(userId, {
            first_name: pickString(body, 'first_name', 'firstName'),
            last_name: pickString(body, 'last_name', 'lastName'),
            phone_number: pickString(body, 'phone_number', 'phoneNumber'),
            blood_type: bloodTypeRaw ? bloodTypeRaw.toUpperCase() : undefined,
            province: typeof body.province === 'string' ? body.province : undefined,
            city: typeof body.city === 'string' ? body.city : undefined,
            health_info: pickObject(body, 'health_info', 'healthInfo'),
        });
        if (result.error || !result.data) {
            sendError(res, 400, {
                code: result.error?.code ?? 'DONOR_PROFILE_UPDATE_FAILED',
                message: result.error?.message ?? 'Failed to update donor profile.',
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch (error) {
        console.error('[donor] updateDonorProfileController error:', error);
        sendError(res, 500, {
            code: 'DONOR_PROFILE_UPDATE_ERROR',
            message: 'Unexpected error while updating donor profile.',
        });
    }
}
async function activateDonorAccountController(req, res) {
    try {
        const userId = requireActiveDonorId(req, res);
        if (!userId)
            return;
        const body = req.body ?? {};
        const bloodTypeRaw = pickString(body, 'blood_type', 'bloodType');
        if (isPostgresMode()) {
            const repo = (0, factory_1.createDonorRepository)();
            const result = await repo.activateAccount({
                user_id: userId,
                first_name: pickString(body, 'first_name', 'firstName'),
                last_name: pickString(body, 'last_name', 'lastName'),
                blood_type: bloodTypeRaw ? bloodTypeRaw.toUpperCase() : undefined,
                phone_number: pickString(body, 'phone_number', 'phoneNumber'),
                province: typeof body.province === 'string' ? body.province : undefined,
                city: typeof body.city === 'string' ? body.city : undefined,
            });
            if (result.error || !result.data) {
                sendError(res, result.error?.statusCode ?? 400, {
                    code: result.error?.code ?? 'DONOR_ACTIVATION_FAILED',
                    message: result.error?.message ?? 'Failed to activate donor account.',
                });
                return;
            }
            res.status(200).json({ success: true, data: result.data });
            return;
        }
        const result = await donorService.activateDonorAccount({
            user_id: userId,
            first_name: pickString(body, 'first_name', 'firstName'),
            last_name: pickString(body, 'last_name', 'lastName'),
            blood_type: bloodTypeRaw ? bloodTypeRaw.toUpperCase() : undefined,
            phone_number: pickString(body, 'phone_number', 'phoneNumber'),
            province: typeof body.province === 'string' ? body.province : undefined,
            city: typeof body.city === 'string' ? body.city : undefined,
        });
        if (result.error || !result.data) {
            sendError(res, 400, {
                code: result.error?.code ?? 'DONOR_ACTIVATION_FAILED',
                message: result.error?.message ?? 'Failed to activate donor account.',
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch (error) {
        console.error('[donor] activateDonorAccountController error:', error);
        sendError(res, 500, {
            code: 'DONOR_ACTIVATION_ERROR',
            message: 'Unexpected error while activating donor account.',
        });
    }
}
async function listPublicDonorEventsController(req, res) {
    try {
        const query = req.query ?? {};
        const params = {
            search: typeof query.search === 'string' ? query.search : undefined,
            from_date: typeof query.from_date === 'string' ? query.from_date : undefined,
            to_date: typeof query.to_date === 'string' ? query.to_date : undefined,
            type: typeof query.type === 'string' ? query.type : undefined,
            province: typeof query.province === 'string' ? query.province : undefined,
            city: typeof query.city === 'string' ? query.city : undefined,
            availability: query.availability === 'open' || query.availability === 'limited' || query.availability === 'all'
                ? query.availability
                : undefined,
            sort: query.sort === 'nearest' || query.sort === 'soonest' || query.sort === 'slots'
                ? query.sort
                : undefined,
            lat: query.lat !== undefined && query.lat !== '' ? Number(query.lat) : undefined,
            lng: query.lng !== undefined && query.lng !== '' ? Number(query.lng) : undefined,
            limit: query.limit !== undefined && query.limit !== '' ? Number(query.limit) : undefined,
            offset: query.offset !== undefined && query.offset !== '' ? Number(query.offset) : undefined,
        };
        const result = isPostgresMode()
            ? await (0, factory_1.createDonorRepository)().listPublicEvents(params)
            : await donorService.listPublicEvents(params);
        if (result.error || !result.data) {
            sendError(res, 400, {
                code: result.error?.code ?? 'DONOR_PUBLIC_EVENTS_FAILED',
                message: result.error?.message ?? 'Failed to load donor events.',
            });
            return;
        }
        if (typeof res.setHeader === 'function') {
            res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
        }
        res.status(200).json({
            success: true,
            data: result.data.items,
            pagination: result.data.pagination,
        });
    }
    catch (error) {
        console.error('[donor] listPublicDonorEventsController error:', error);
        sendError(res, 500, {
            code: 'DONOR_PUBLIC_EVENTS_ERROR',
            message: 'Unexpected error while loading donor events.',
        });
    }
}
async function applyDonorToEventController(req, res) {
    try {
        const userId = requireActiveDonorId(req, res);
        if (!userId)
            return;
        const eventId = req.params?.id ?? req.params?.eventId;
        if (!eventId) {
            sendError(res, 400, {
                code: 'EVENT_ID_REQUIRED',
                message: 'Event id is required.',
            });
            return;
        }
        const body = req.body ?? {};
        const eligibility = pickObject(body, 'eligibility', 'eligibility');
        const result = isPostgresMode()
            ? await (0, factory_1.createDonorRepository)().applyToEvent(userId, eventId, eligibility)
            : await donorService.applyToEventAsDonor(userId, eventId, eligibility);
        if (result.error || !result.data) {
            const statusCode = result.error?.code === 'EVENT_FULL'
                ? 409
                : result.error?.code === 'EVENT_NOT_FOUND'
                    ? 404
                    : result.error?.code === 'DONOR_SIGNUP_NOT_ALLOWED'
                        ? 403
                        : 400;
            sendError(res, statusCode, {
                code: result.error?.code ?? 'DONOR_EVENT_APPLY_FAILED',
                message: result.error?.message ?? 'Failed to apply donor to event.',
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch (error) {
        console.error('[donor] applyDonorToEventController error:', error);
        sendError(res, 500, {
            code: 'DONOR_EVENT_APPLY_ERROR',
            message: 'Unexpected error while applying donor to event.',
        });
    }
}
async function cancelDonorEventRegistrationController(req, res) {
    try {
        const userId = requireActiveDonorId(req, res);
        if (!userId)
            return;
        const eventId = req.params?.id ?? req.params?.eventId;
        if (!eventId) {
            sendError(res, 400, {
                code: 'EVENT_ID_REQUIRED',
                message: 'Event id is required.',
            });
            return;
        }
        const result = isPostgresMode()
            ? await (0, factory_1.createDonorRepository)().cancelRegistration(userId, eventId)
            : await donorService.cancelDonorEventRegistration(userId, eventId);
        if (result.error || !result.data) {
            const statusCode = result.error?.code === 'REGISTRATION_NOT_FOUND'
                ? 404
                : result.error?.code === 'REGISTRATION_CANNOT_CANCEL'
                    ? 409
                    : 400;
            sendError(res, statusCode, {
                code: result.error?.code ?? 'DONOR_EVENT_CANCEL_FAILED',
                message: result.error?.message ?? 'Failed to cancel donor registration.',
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch (error) {
        console.error('[donor] cancelDonorEventRegistrationController error:', error);
        sendError(res, 500, {
            code: 'DONOR_EVENT_CANCEL_ERROR',
            message: 'Unexpected error while cancelling donor registration.',
        });
    }
}
async function listDonorRegistrationsController(req, res) {
    try {
        const userId = requireActiveDonorId(req, res);
        if (!userId)
            return;
        const result = isPostgresMode()
            ? await (0, factory_1.createDonorRepository)().listRegistrations(userId)
            : await donorService.listDonorRegistrations(userId);
        if (result.error || !result.data) {
            sendError(res, 400, {
                code: result.error?.code ?? 'DONOR_REGISTRATIONS_FAILED',
                message: result.error?.message ?? 'Failed to load donor registrations.',
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch (error) {
        console.error('[donor] listDonorRegistrationsController error:', error);
        sendError(res, 500, {
            code: 'DONOR_REGISTRATIONS_ERROR',
            message: 'Unexpected error while loading donor registrations.',
        });
    }
}
async function listDonorDonationsController(req, res) {
    try {
        const userId = requireActiveDonorId(req, res);
        if (!userId)
            return;
        const query = req.query ?? {};
        const repo = (0, factory_1.createDonorRepository)();
        const result = await repo.listDonations(userId, {
            status: query.status === 'Completed' || query.status === 'Deferred' || query.status === 'Scheduled'
                ? query.status
                : 'all',
            component: query.component === 'Whole Blood' || query.component === 'PRBC' || query.component === 'Platelets'
                ? query.component
                : 'all',
            search: typeof query.search === 'string' ? query.search : undefined,
            limit: query.limit !== undefined && query.limit !== '' ? Number(query.limit) : undefined,
            offset: query.offset !== undefined && query.offset !== '' ? Number(query.offset) : undefined,
        });
        if (result.error || !result.data) {
            sendError(res, result.error?.statusCode ?? 400, {
                code: result.error?.code ?? 'DONOR_DONATIONS_FAILED',
                message: result.error?.message ?? 'Failed to load donation history.',
            });
            return;
        }
        res.status(200).json({
            success: true,
            data: result.data.items,
            pagination: result.data.pagination,
        });
    }
    catch (error) {
        console.error('[donor] listDonorDonationsController error:', error);
        sendError(res, 500, {
            code: 'DONOR_DONATIONS_ERROR',
            message: 'Unexpected error while loading donation history.',
        });
    }
}
async function getDonorCertificateController(req, res) {
    try {
        const userId = requireActiveDonorId(req, res);
        if (!userId)
            return;
        const donationId = req.params?.id;
        if (!donationId) {
            sendError(res, 400, {
                code: 'DONATION_ID_REQUIRED',
                message: 'Donation ID is required.',
            });
            return;
        }
        const repo = (0, factory_1.createDonorRepository)();
        const result = await repo.getDonationCertificate(userId, donationId);
        if (result.error || !result.data) {
            sendError(res, result.error?.statusCode ?? 404, {
                code: result.error?.code ?? 'CERTIFICATE_NOT_FOUND',
                message: result.error?.message ?? 'Donation certificate was not found.',
            });
            return;
        }
        res.status(200).json({ success: true, data: result.data });
    }
    catch (error) {
        console.error('[donor] getDonorCertificateController error:', error);
        sendError(res, 500, {
            code: 'DONOR_CERTIFICATE_ERROR',
            message: 'Unexpected error while loading donation certificate.',
        });
    }
}
