import { z } from 'zod';
import { BLOOD_TYPES } from '../../../../models/inventory/types';

export const AnalyticsDashboardQuerySchema = z.object({
  from: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  to: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  date_range: z
    .enum(['last_30_days', 'this_month', 'last_3_months', 'this_year'])
    .default('last_30_days')
    .optional(),
  event_type: z.enum(['blood_drive', 'training', 'advocacy', 'assembly']).optional(),
  coverage_area_id: z.string().uuid().optional(),
  staff_id: z.string().uuid().optional(),
  blood_type: z.enum(BLOOD_TYPES).optional(),
  forceRefresh: z.union([z.boolean(), z.enum(['true', 'false'])]).optional(),
  refresh: z.union([z.boolean(), z.enum(['true', 'false'])]).optional(),
});

export type AnalyticsDashboardQuery = z.infer<typeof AnalyticsDashboardQuerySchema>;
