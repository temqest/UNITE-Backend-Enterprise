import { z } from 'zod';

export const coverageAreaTypeSchema = z.enum(['city', 'municipality', 'barangay', 'district', 'province']);
export const coverageStatusSchema = z.enum(['active', 'inactive', 'archived']);

const geoPositionSchema = z.tuple([
  z.number().finite().min(-180).max(180),
  z.number().finite().min(-90).max(90),
]);

const geoRingSchema = z.array(geoPositionSchema).min(4).max(25000);

export const coverageGeometrySchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('Polygon'),
    coordinates: z.array(geoRingSchema).min(1).max(500),
  }),
  z.object({
    type: z.literal('MultiPolygon'),
    coordinates: z.array(z.array(geoRingSchema).min(1).max(500)).min(1).max(500),
  }),
]);

const psgcCodeSchema = z
  .string()
  .trim()
  .max(16)
  .regex(/^[0-9-]*$/, 'Invalid PSGC code format')
  .nullable()
  .optional();

export const coverageAreaIdParamSchema = z.object({
  id: z.string().uuid('Invalid coverage area ID'),
});

export const createCoverageAreaSchema = z.object({
  area_name: z.string().trim().min(1, 'Area name is required').max(160),
  area_type: coverageAreaTypeSchema,
  status: coverageStatusSchema.optional().default('active'),
  boundary_key: z.string().trim().max(120).nullable().optional(),
  psgc_code: psgcCodeSchema,
  geometry: coverageGeometrySchema.nullable().optional(),
  province: z.string().trim().max(120).nullable().optional(),
  municipality: z.string().trim().max(120).nullable().optional(),
  barangay: z.string().trim().max(120).nullable().optional(),
  normalized_area_key: z.string().trim().max(255).nullable().optional(),
  target_units: z.number().int().min(0).max(1000000).optional().default(0),
  target_donors: z.number().int().min(0).max(1000000).optional().default(0),
  collected_units: z.number().int().min(0).max(1000000).optional().default(0),
  donor_count: z.number().int().min(0).max(1000000).optional().default(0),
  successful_donations: z.number().int().min(0).max(1000000).optional().default(0),
  deferred_donors: z.number().int().min(0).max(1000000).optional().default(0),
  upcoming_events_count: z.number().int().min(0).max(100000).optional().default(0),
  last_campaign_date: z.string().trim().max(40).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const updateCoverageAreaSchema = z.object({
  area_name: z.string().trim().min(1).max(160).optional(),
  area_type: coverageAreaTypeSchema.optional(),
  status: coverageStatusSchema.optional(),
  boundary_key: z.string().trim().max(120).nullable().optional(),
  psgc_code: psgcCodeSchema,
  geometry: coverageGeometrySchema.nullable().optional(),
  province: z.string().trim().max(120).nullable().optional(),
  municipality: z.string().trim().max(120).nullable().optional(),
  barangay: z.string().trim().max(120).nullable().optional(),
  normalized_area_key: z.string().trim().max(255).nullable().optional(),
  target_units: z.number().int().min(0).max(1000000).optional(),
  target_donors: z.number().int().min(0).max(1000000).optional(),
  collected_units: z.number().int().min(0).max(1000000).optional(),
  donor_count: z.number().int().min(0).max(1000000).optional(),
  successful_donations: z.number().int().min(0).max(1000000).optional(),
  deferred_donors: z.number().int().min(0).max(1000000).optional(),
  upcoming_events_count: z.number().int().min(0).max(100000).optional(),
  last_campaign_date: z.string().trim().max(40).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const listCoverageAreasQuerySchema = z.object({
  status: coverageStatusSchema.optional(),
  area_type: coverageAreaTypeSchema.optional(),
  search: z.string().trim().max(120).optional(),
});
