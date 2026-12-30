import * as z from 'zod';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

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

export const applyDonorEventBodySchema = z
  .object({
    eligibility: donorEligibilityCheckSchema.optional(),
  })
  .passthrough();

export const donorEventIdParamSchema = z.object({
  id: z.string().uuid('Invalid event ID.'),
});

function formatZodIssues(error: z.ZodError) {
  return error.issues.map((issue) => ({
    field: issue.path.join('.') || 'body',
    message: issue.message,
  }));
}

export const validateListPublicDonorEventsQuery = (data: unknown) => {
  const result = listPublicDonorEventsQuerySchema.safeParse(data);
  if (!result.success) {
    return { success: false, error: formatZodIssues(result.error) };
  }
  return { success: true, data: result.data };
};

export const validateApplyDonorEventBody = (data: unknown) => {
  const result = applyDonorEventBodySchema.safeParse(data ?? {});
  if (!result.success) {
    return { success: false, error: formatZodIssues(result.error) };
  }
  return { success: true, data: result.data };
};

export const validateDonorEventIdParam = (data: unknown) => {
  const result = donorEventIdParamSchema.safeParse(data);
  if (!result.success) {
    return { success: false, error: formatZodIssues(result.error) };
  }
  return { success: true, data: result.data };
};
