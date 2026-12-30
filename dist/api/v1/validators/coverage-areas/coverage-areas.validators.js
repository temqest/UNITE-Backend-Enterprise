"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listCoverageAreasQuerySchema = exports.updateCoverageAreaSchema = exports.createCoverageAreaSchema = exports.coverageAreaIdParamSchema = exports.coverageGeometrySchema = exports.coverageStatusSchema = exports.coverageAreaTypeSchema = void 0;
const zod_1 = require("zod");
exports.coverageAreaTypeSchema = zod_1.z.enum(['city', 'municipality', 'barangay', 'district', 'province']);
exports.coverageStatusSchema = zod_1.z.enum(['active', 'inactive', 'archived']);
const geoPositionSchema = zod_1.z.tuple([
    zod_1.z.number().finite().min(-180).max(180),
    zod_1.z.number().finite().min(-90).max(90),
]);
const geoRingSchema = zod_1.z.array(geoPositionSchema).min(4).max(25000);
exports.coverageGeometrySchema = zod_1.z.discriminatedUnion('type', [
    zod_1.z.object({
        type: zod_1.z.literal('Polygon'),
        coordinates: zod_1.z.array(geoRingSchema).min(1).max(500),
    }),
    zod_1.z.object({
        type: zod_1.z.literal('MultiPolygon'),
        coordinates: zod_1.z.array(zod_1.z.array(geoRingSchema).min(1).max(500)).min(1).max(500),
    }),
]);
const psgcCodeSchema = zod_1.z
    .string()
    .trim()
    .max(16)
    .regex(/^[0-9-]*$/, 'Invalid PSGC code format')
    .nullable()
    .optional();
exports.coverageAreaIdParamSchema = zod_1.z.object({
    id: zod_1.z.string().uuid('Invalid coverage area ID'),
});
exports.createCoverageAreaSchema = zod_1.z.object({
    area_name: zod_1.z.string().trim().min(1, 'Area name is required').max(160),
    area_type: exports.coverageAreaTypeSchema,
    status: exports.coverageStatusSchema.optional().default('active'),
    boundary_key: zod_1.z.string().trim().max(120).nullable().optional(),
    psgc_code: psgcCodeSchema,
    geometry: exports.coverageGeometrySchema.nullable().optional(),
    province: zod_1.z.string().trim().max(120).nullable().optional(),
    municipality: zod_1.z.string().trim().max(120).nullable().optional(),
    barangay: zod_1.z.string().trim().max(120).nullable().optional(),
    normalized_area_key: zod_1.z.string().trim().max(255).nullable().optional(),
    target_units: zod_1.z.number().int().min(0).max(1000000).optional().default(0),
    target_donors: zod_1.z.number().int().min(0).max(1000000).optional().default(0),
    collected_units: zod_1.z.number().int().min(0).max(1000000).optional().default(0),
    donor_count: zod_1.z.number().int().min(0).max(1000000).optional().default(0),
    successful_donations: zod_1.z.number().int().min(0).max(1000000).optional().default(0),
    deferred_donors: zod_1.z.number().int().min(0).max(1000000).optional().default(0),
    upcoming_events_count: zod_1.z.number().int().min(0).max(100000).optional().default(0),
    last_campaign_date: zod_1.z.string().trim().max(40).nullable().optional(),
    notes: zod_1.z.string().trim().max(2000).nullable().optional(),
});
exports.updateCoverageAreaSchema = zod_1.z.object({
    area_name: zod_1.z.string().trim().min(1).max(160).optional(),
    area_type: exports.coverageAreaTypeSchema.optional(),
    status: exports.coverageStatusSchema.optional(),
    boundary_key: zod_1.z.string().trim().max(120).nullable().optional(),
    psgc_code: psgcCodeSchema,
    geometry: exports.coverageGeometrySchema.nullable().optional(),
    province: zod_1.z.string().trim().max(120).nullable().optional(),
    municipality: zod_1.z.string().trim().max(120).nullable().optional(),
    barangay: zod_1.z.string().trim().max(120).nullable().optional(),
    normalized_area_key: zod_1.z.string().trim().max(255).nullable().optional(),
    target_units: zod_1.z.number().int().min(0).max(1000000).optional(),
    target_donors: zod_1.z.number().int().min(0).max(1000000).optional(),
    collected_units: zod_1.z.number().int().min(0).max(1000000).optional(),
    donor_count: zod_1.z.number().int().min(0).max(1000000).optional(),
    successful_donations: zod_1.z.number().int().min(0).max(1000000).optional(),
    deferred_donors: zod_1.z.number().int().min(0).max(1000000).optional(),
    upcoming_events_count: zod_1.z.number().int().min(0).max(100000).optional(),
    last_campaign_date: zod_1.z.string().trim().max(40).nullable().optional(),
    notes: zod_1.z.string().trim().max(2000).nullable().optional(),
});
exports.listCoverageAreasQuerySchema = zod_1.z.object({
    status: exports.coverageStatusSchema.optional(),
    area_type: exports.coverageAreaTypeSchema.optional(),
    search: zod_1.z.string().trim().max(120).optional(),
});
