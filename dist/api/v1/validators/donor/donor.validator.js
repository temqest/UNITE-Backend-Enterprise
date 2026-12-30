"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateActivateDonorAccountBody = exports.validateDonorSignupBody = exports.validateUpdateDonorProfileBody = exports.validateListDonorDonationsQuery = exports.validateDonorDonationIdParam = exports.validateDonorEventIdParam = exports.validateApplyDonorEventBody = exports.validateListPublicDonorEventsQuery = exports.activateDonorAccountBodySchema = exports.donorSignupBodySchema = exports.updateDonorProfileBodySchema = exports.listDonorDonationsQuerySchema = exports.donorDonationIdParamSchema = exports.donorEventIdParamSchema = exports.applyDonorEventBodySchema = exports.donorEligibilityCheckSchema = exports.listPublicDonorEventsQuerySchema = void 0;
const z = __importStar(require("zod"));
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const BLOOD_TYPES = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];
exports.listPublicDonorEventsQuerySchema = z.object({
    search: z.string().trim().max(120).optional(),
    from_date: z.string().regex(ISO_DATE_REGEX, 'from_date must be YYYY-MM-DD.').optional(),
    to_date: z.string().regex(ISO_DATE_REGEX, 'to_date must be YYYY-MM-DD.').optional(),
    type: z.enum(['blood_drive', 'training', 'advocacy', 'assembly']).optional(),
    province: z.string().trim().max(100).optional(),
    city: z.string().trim().max(100).optional(),
    availability: z.enum(['all', 'open', 'limited']).optional().default('all'),
    sort: z.enum(['nearest', 'soonest', 'slots']).optional().default('soonest'),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional().default(50),
    offset: z.coerce.number().int().min(0).optional().default(0),
});
exports.donorEligibilityCheckSchema = z.object({
    ageValid: z.boolean().optional(),
    age_valid: z.boolean().optional(),
    weightKg: z.coerce.number().min(30).max(220).optional(),
    weight_kg: z.coerce.number().min(30).max(220).optional(),
    lastDonationDate: z.string().regex(ISO_DATE_REGEX).nullable().optional(),
    last_donation_date: z.string().regex(ISO_DATE_REGEX).nullable().optional(),
    feelingWell: z.boolean().optional(),
    feeling_well: z.boolean().optional(),
    noRecentIllness: z.boolean().optional(),
    no_recent_illness: z.boolean().optional(),
    noRecentTattooOrSurgery: z.boolean().optional(),
    no_recent_tattoo_or_surgery: z.boolean().optional(),
    advisoryAcknowledged: z.boolean().optional(),
    advisory_acknowledged: z.boolean().optional(),
});
exports.applyDonorEventBodySchema = z.object({
    eligibility: exports.donorEligibilityCheckSchema.optional(),
});
exports.donorEventIdParamSchema = z.object({
    id: z.string().uuid('Invalid event ID.'),
});
exports.donorDonationIdParamSchema = z.object({
    id: z.string().uuid('Invalid donation ID.'),
});
exports.listDonorDonationsQuerySchema = z.object({
    status: z.enum(['all', 'Completed', 'Deferred', 'Scheduled']).optional().default('all'),
    component: z.enum(['all', 'Whole Blood', 'PRBC', 'Platelets']).optional().default('all'),
    search: z.string().trim().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional().default(50),
    offset: z.coerce.number().int().min(0).optional().default(0),
});
const emergencyContactSchema = z.object({
    name: z.string().trim().max(100).optional(),
    relation: z.string().trim().max(60).optional(),
    phone: z.string().trim().max(32).optional(),
});
const notificationPrefsSchema = z.object({
    urgentBloodTypeAppeals: z.boolean().optional(),
    nearbyDriveAlerts: z.boolean().optional(),
    eligibilityReadyReminder: z.boolean().optional(),
    smsChannel: z.boolean().optional(),
    emailChannel: z.boolean().optional(),
});
exports.updateDonorProfileBodySchema = z.object({
    first_name: z.string().trim().min(1).max(80).optional(),
    firstName: z.string().trim().min(1).max(80).optional(),
    last_name: z.string().trim().min(1).max(80).optional(),
    lastName: z.string().trim().min(1).max(80).optional(),
    blood_type: z.preprocess((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v), z.enum(BLOOD_TYPES).optional()),
    bloodType: z.preprocess((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v), z.enum(BLOOD_TYPES).optional()),
    phone_number: z.string().trim().min(7).max(32).optional(),
    phoneNumber: z.string().trim().min(7).max(32).optional(),
    weight_kg: z.coerce.number().min(30).max(220).optional(),
    weightKg: z.coerce.number().min(30).max(220).optional(),
    date_of_birth: z.string().regex(ISO_DATE_REGEX, 'date_of_birth must be YYYY-MM-DD.').nullable().optional(),
    dateOfBirth: z.string().regex(ISO_DATE_REGEX, 'dateOfBirth must be YYYY-MM-DD.').nullable().optional(),
    last_donation_date: z.string().regex(ISO_DATE_REGEX, 'last_donation_date must be YYYY-MM-DD.').nullable().optional(),
    lastDonationDate: z.string().regex(ISO_DATE_REGEX, 'lastDonationDate must be YYYY-MM-DD.').nullable().optional(),
    province: z.string().trim().min(1).max(100).optional(),
    city: z.string().trim().min(1).max(100).optional(),
    emergency_contact: emergencyContactSchema.optional(),
    emergencyContact: emergencyContactSchema.optional(),
    notification_preferences: notificationPrefsSchema.optional(),
    notificationPreferences: notificationPrefsSchema.optional(),
    health_info: z.record(z.string(), z.unknown()).optional(),
    healthInfo: z.record(z.string(), z.unknown()).optional(),
});
exports.donorSignupBodySchema = z.object({
    email: z.string().trim().email('Valid email is required.'),
    password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
    first_name: z.string().trim().min(1).max(80).optional(),
    firstName: z.string().trim().min(1).max(80).optional(),
    last_name: z.string().trim().min(1).max(80).optional(),
    lastName: z.string().trim().min(1).max(80).optional(),
    blood_type: z.preprocess((v) => (typeof v === 'string' && v.trim() !== '' ? v.trim().toUpperCase() : undefined), z.enum(BLOOD_TYPES).optional()),
    bloodType: z.preprocess((v) => (typeof v === 'string' && v.trim() !== '' ? v.trim().toUpperCase() : undefined), z.enum(BLOOD_TYPES).optional()),
    phone_number: z.string().trim().min(7).max(32).optional(),
    phoneNumber: z.string().trim().min(7).max(32).optional(),
    province: z.string().trim().max(100).optional(),
    city: z.string().trim().max(100).optional(),
    org_code: z.string().trim().min(3).max(32).optional(),
    orgCode: z.string().trim().min(3).max(32).optional(),
});
exports.activateDonorAccountBodySchema = z.object({
    first_name: z.string().trim().min(1).max(80).optional(),
    firstName: z.string().trim().min(1).max(80).optional(),
    last_name: z.string().trim().min(1).max(80).optional(),
    lastName: z.string().trim().min(1).max(80).optional(),
    blood_type: z.preprocess((v) => (typeof v === 'string' && v.trim() !== '' ? v.trim().toUpperCase() : undefined), z.enum(BLOOD_TYPES).optional()),
    bloodType: z.preprocess((v) => (typeof v === 'string' && v.trim() !== '' ? v.trim().toUpperCase() : undefined), z.enum(BLOOD_TYPES).optional()),
    phone_number: z.string().trim().min(7).max(32).optional(),
    phoneNumber: z.string().trim().min(7).max(32).optional(),
    province: z.string().trim().max(100).optional(),
    city: z.string().trim().max(100).optional(),
});
function formatZodIssues(error) {
    return error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
    }));
}
function makeValidator(schema) {
    return (data) => {
        const result = schema.safeParse(data ?? {});
        if (!result.success) {
            return { success: false, error: formatZodIssues(result.error) };
        }
        return { success: true, data: result.data };
    };
}
exports.validateListPublicDonorEventsQuery = makeValidator(exports.listPublicDonorEventsQuerySchema);
exports.validateApplyDonorEventBody = makeValidator(exports.applyDonorEventBodySchema);
exports.validateDonorEventIdParam = makeValidator(exports.donorEventIdParamSchema);
exports.validateDonorDonationIdParam = makeValidator(exports.donorDonationIdParamSchema);
exports.validateListDonorDonationsQuery = makeValidator(exports.listDonorDonationsQuerySchema);
exports.validateUpdateDonorProfileBody = makeValidator(exports.updateDonorProfileBodySchema);
exports.validateDonorSignupBody = makeValidator(exports.donorSignupBodySchema);
exports.validateActivateDonorAccountBody = makeValidator(exports.activateDonorAccountBodySchema);
