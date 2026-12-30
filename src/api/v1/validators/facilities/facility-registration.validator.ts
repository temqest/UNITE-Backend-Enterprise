import * as z from 'zod';

export const FACILITY_TYPES = ['Hospital', 'Blood Center', 'Clinic'] as const;

export const registerFacilitySchema = z.object({
  facilityName: z
    .string()
    .trim()
    .min(2, 'Facility name must be at least 2 characters.')
    .max(160, 'Facility name must not exceed 160 characters.'),
  facilityType: z.enum(FACILITY_TYPES, {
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
    .refine(
      (val) => /[a-zA-Z]/.test(val) && /\d/.test(val),
      'Password must include at least one letter and one number.'
    ),
  licenseId: z
    .string()
    .trim()
    .min(3, 'License / Accreditation ID must be at least 3 characters.')
    .max(64, 'License / Accreditation ID must not exceed 64 characters.')
    .regex(
      /^[A-Za-z0-9\-/._\s]+$/,
      'License / Accreditation ID contains invalid characters.'
    ),
  // Optional honeypot field
  website: z.string().max(0, 'Invalid submission.').optional(),
});

export const listFacilityRegistrationsQuerySchema = z.object({
  status: z.enum(['pending_verification', 'approved', 'rejected']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

export const facilityRegistrationIdParamSchema = z.object({
  id: z.string().uuid('Invalid registration ID.'),
});

export const reviewFacilityRegistrationSchema = z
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

function formatZodIssues(error: z.ZodError) {
  return error.issues.map((issue) => ({
    field: issue.path.join('.') || 'body',
    message: issue.message,
  }));
}

export const validateRegisterFacility = (data: unknown) => {
  const result = registerFacilitySchema.safeParse(data);
  if (!result.success) {
    return { success: false, error: formatZodIssues(result.error) };
  }
  return { success: true, data: result.data };
};

export const validateListFacilityRegistrationsQuery = (data: unknown) => {
  const result = listFacilityRegistrationsQuerySchema.safeParse(data);
  if (!result.success) {
    return { success: false, error: formatZodIssues(result.error) };
  }
  return { success: true, data: result.data };
};

export const validateFacilityRegistrationIdParam = (data: unknown) => {
  const result = facilityRegistrationIdParamSchema.safeParse(data);
  if (!result.success) {
    return { success: false, error: formatZodIssues(result.error) };
  }
  return { success: true, data: result.data };
};

export const validateReviewFacilityRegistration = (data: unknown) => {
  const result = reviewFacilityRegistrationSchema.safeParse(data);
  if (!result.success) {
    return { success: false, error: formatZodIssues(result.error) };
  }
  return { success: true, data: result.data };
};
