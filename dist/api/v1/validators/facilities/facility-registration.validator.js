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
exports.validateReviewFacilityRegistration = exports.validateFacilityRegistrationIdParam = exports.validateListFacilityRegistrationsQuery = exports.validateRegisterFacility = exports.reviewFacilityRegistrationSchema = exports.facilityRegistrationIdParamSchema = exports.listFacilityRegistrationsQuerySchema = exports.registerFacilitySchema = exports.FACILITY_TYPES = void 0;
const z = __importStar(require("zod"));
exports.FACILITY_TYPES = ['Hospital', 'Blood Center', 'Clinic'];
exports.registerFacilitySchema = z.object({
    facilityName: z
        .string()
        .trim()
        .min(2, 'Facility name must be at least 2 characters.')
        .max(160, 'Facility name must not exceed 160 characters.'),
    facilityType: z.enum(exports.FACILITY_TYPES, {
        message: 'Facility type must be Hospital, Blood Center, or Clinic.',
    }),
    representativeName: z
        .string()
        .trim()
        .min(2, 'Authorized representative name must be at least 2 characters.')
        .max(120, 'Representative name must not exceed 120 characters.'),
    email: z
        .string()
        .trim()
        .toLowerCase()
        .email('Official contact email must be a valid email address.')
        .max(254, 'Email address is too long.'),
    password: z
        .string()
        .min(8, 'Password must be at least 8 characters long.')
        .max(128, 'Password must not exceed 128 characters.')
        .refine((val) => /[a-zA-Z]/.test(val) && /\d/.test(val), 'Password must include at least one letter and one number.'),
    licenseId: z
        .string()
        .trim()
        .min(3, 'License / Accreditation ID must be at least 3 characters.')
        .max(64, 'License / Accreditation ID must not exceed 64 characters.')
        .regex(/^[A-Za-z0-9\-/._\s]+$/, 'License / Accreditation ID contains invalid characters.'),
    // Optional honeypot field
    website: z.string().max(0, 'Invalid submission.').optional(),
});
exports.listFacilityRegistrationsQuerySchema = z.object({
    status: z.enum(['pending_verification', 'approved', 'rejected']).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional().default(25),
    offset: z.coerce.number().int().min(0).optional().default(0),
});
exports.facilityRegistrationIdParamSchema = z.object({
    id: z.string().uuid('Invalid registration ID.'),
});
exports.reviewFacilityRegistrationSchema = z
    .object({
    decision: z.enum(['approve', 'reject']),
    rejectionReason: z.string().trim().min(5).max(500).optional(),
    organizationCode: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z0-9_-]{3,32}$/, 'Organization code must be 3-32 uppercase letters, digits, _ or -.')
        .optional(),
})
    .superRefine((val, ctx) => {
    if (val.decision === 'reject' && !val.rejectionReason) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'A rejection reason is required when rejecting an application.',
            path: ['rejectionReason'],
        });
    }
});
function formatZodIssues(error) {
    return error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
    }));
}
const validateRegisterFacility = (data) => {
    const result = exports.registerFacilitySchema.safeParse(data);
    if (!result.success) {
        return { success: false, error: formatZodIssues(result.error) };
    }
    return { success: true, data: result.data };
};
exports.validateRegisterFacility = validateRegisterFacility;
const validateListFacilityRegistrationsQuery = (data) => {
    const result = exports.listFacilityRegistrationsQuerySchema.safeParse(data);
    if (!result.success) {
        return { success: false, error: formatZodIssues(result.error) };
    }
    return { success: true, data: result.data };
};
exports.validateListFacilityRegistrationsQuery = validateListFacilityRegistrationsQuery;
const validateFacilityRegistrationIdParam = (data) => {
    const result = exports.facilityRegistrationIdParamSchema.safeParse(data);
    if (!result.success) {
        return { success: false, error: formatZodIssues(result.error) };
    }
    return { success: true, data: result.data };
};
exports.validateFacilityRegistrationIdParam = validateFacilityRegistrationIdParam;
const validateReviewFacilityRegistration = (data) => {
    const result = exports.reviewFacilityRegistrationSchema.safeParse(data);
    if (!result.success) {
        return { success: false, error: formatZodIssues(result.error) };
    }
    return { success: true, data: result.data };
};
exports.validateReviewFacilityRegistration = validateReviewFacilityRegistration;
