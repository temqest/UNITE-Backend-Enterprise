import * as z from 'zod';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const BLOOD_TYPES = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'] as const;

export const listPublicDonorEventsQuerySchema = z.object({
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

export const donorEligibilityCheckSchema = z.object({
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

export const applyDonorEventBodySchema = z.object({
  eligibility: donorEligibilityCheckSchema.optional(),
});

export const donorEventIdParamSchema = z.object({
  id: z.string().uuid('Invalid event ID.'),
});

export const donorDonationIdParamSchema = z.object({
  id: z.string().uuid('Invalid donation ID.'),
});

export const listDonorDonationsQuerySchema = z.object({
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

export const updateDonorProfileBodySchema = z.object({
  first_name: z.string().trim().min(1).max(80).optional(),
  firstName: z.string().trim().min(1).max(80).optional(),
  last_name: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  blood_type: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v),
    z.enum(BLOOD_TYPES).optional()
  ),
  bloodType: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v),
    z.enum(BLOOD_TYPES).optional()
  ),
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

export const donorSignupBodySchema = z.object({
  email: z.string().trim().email('Valid email is required.'),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  first_name: z.string().trim().min(1).max(80).optional(),
  firstName: z.string().trim().min(1).max(80).optional(),
  last_name: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  blood_type: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim().toUpperCase() : undefined),
    z.enum(BLOOD_TYPES).optional()
  ),
  bloodType: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim().toUpperCase() : undefined),
    z.enum(BLOOD_TYPES).optional()
  ),
  phone_number: z.string().trim().min(7).max(32).optional(),
  phoneNumber: z.string().trim().min(7).max(32).optional(),
  province: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  org_code: z.string().trim().min(3).max(32).optional(),
  orgCode: z.string().trim().min(3).max(32).optional(),
});

export const activateDonorAccountBodySchema = z.object({
  first_name: z.string().trim().min(1).max(80).optional(),
  firstName: z.string().trim().min(1).max(80).optional(),
  last_name: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  blood_type: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim().toUpperCase() : undefined),
    z.enum(BLOOD_TYPES).optional()
  ),
  bloodType: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim().toUpperCase() : undefined),
    z.enum(BLOOD_TYPES).optional()
  ),
  phone_number: z.string().trim().min(7).max(32).optional(),
  phoneNumber: z.string().trim().min(7).max(32).optional(),
  province: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
});

function formatZodIssues(error: z.ZodError) {
  return error.issues.map((issue) => ({
    field: issue.path.join('.') || 'body',
    message: issue.message,
  }));
}

function makeValidator<T extends z.ZodTypeAny>(schema: T) {
  return (data: unknown) => {
    const result = schema.safeParse(data ?? {});
    if (!result.success) {
      return { success: false, error: formatZodIssues(result.error) };
    }
    return { success: true, data: result.data };
  };
}

export const validateListPublicDonorEventsQuery = makeValidator(listPublicDonorEventsQuerySchema);
export const validateApplyDonorEventBody = makeValidator(applyDonorEventBodySchema);
export const validateDonorEventIdParam = makeValidator(donorEventIdParamSchema);
export const validateDonorDonationIdParam = makeValidator(donorDonationIdParamSchema);
export const validateListDonorDonationsQuery = makeValidator(listDonorDonationsQuerySchema);
export const validateUpdateDonorProfileBody = makeValidator(updateDonorProfileBodySchema);
export const validateDonorSignupBody = makeValidator(donorSignupBodySchema);
export const validateActivateDonorAccountBody = makeValidator(activateDonorAccountBodySchema);
