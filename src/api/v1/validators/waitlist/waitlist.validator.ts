import * as z from 'zod';

export const joinWaitlistSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'A valid email address is required.')
    .max(254, 'Email address is too long.')
    .email('A valid email address is required.'),
  source: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_\-./]+$/, 'Invalid source format.')
    .optional(),
  // Optional honeypot field: legitimate users leave this empty.
  website: z.string().max(0, 'Invalid submission.').optional(),
});

export type JoinWaitlistInput = z.infer<typeof joinWaitlistSchema>;

export const validateJoinWaitlist = (data: unknown) => {
  const result = joinWaitlistSchema.safeParse(data);
  if (!result.success) {
    const formattedError = result.error.issues.map((issue) => ({
      field: issue.path.join('.') || 'body',
      message: issue.message,
    }));
    return { success: false, error: formattedError };
  }
  return { success: true, data: result.data };
};
