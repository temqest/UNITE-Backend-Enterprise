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
exports.validateDonorEventIdParam = exports.validateApplyDonorEventBody = exports.validateListPublicDonorEventsQuery = exports.donorEventIdParamSchema = exports.applyDonorEventBodySchema = exports.donorEligibilityCheckSchema = exports.listPublicDonorEventsQuerySchema = void 0;
const z = __importStar(require("zod"));
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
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
exports.applyDonorEventBodySchema = z
    .object({
    eligibility: exports.donorEligibilityCheckSchema.optional(),
})
    .passthrough();
exports.donorEventIdParamSchema = z.object({
    id: z.string().uuid('Invalid event ID.'),
});
function formatZodIssues(error) {
    return error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
    }));
}
const validateListPublicDonorEventsQuery = (data) => {
    const result = exports.listPublicDonorEventsQuerySchema.safeParse(data);
    if (!result.success) {
        return { success: false, error: formatZodIssues(result.error) };
    }
    return { success: true, data: result.data };
};
exports.validateListPublicDonorEventsQuery = validateListPublicDonorEventsQuery;
const validateApplyDonorEventBody = (data) => {
    const result = exports.applyDonorEventBodySchema.safeParse(data ?? {});
    if (!result.success) {
        return { success: false, error: formatZodIssues(result.error) };
    }
    return { success: true, data: result.data };
};
exports.validateApplyDonorEventBody = validateApplyDonorEventBody;
const validateDonorEventIdParam = (data) => {
    const result = exports.donorEventIdParamSchema.safeParse(data);
    if (!result.success) {
        return { success: false, error: formatZodIssues(result.error) };
    }
    return { success: true, data: result.data };
};
exports.validateDonorEventIdParam = validateDonorEventIdParam;
