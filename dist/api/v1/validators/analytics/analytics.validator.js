"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AnalyticsDashboardQuerySchema = void 0;
const zod_1 = require("zod");
const types_1 = require("../../../../models/inventory/types");
exports.AnalyticsDashboardQuerySchema = zod_1.z.object({
    from: zod_1.z.string().datetime({ offset: true }).or(zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
    to: zod_1.z.string().datetime({ offset: true }).or(zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
    date_range: zod_1.z
        .enum(['last_30_days', 'this_month', 'last_3_months', 'this_year'])
        .default('last_30_days')
        .optional(),
    event_type: zod_1.z.enum(['blood_drive', 'training', 'advocacy', 'assembly']).optional(),
    coverage_area_id: zod_1.z.string().uuid().optional(),
    staff_id: zod_1.z.string().uuid().optional(),
    blood_type: zod_1.z.enum(types_1.BLOOD_TYPES).optional(),
    forceRefresh: zod_1.z.union([zod_1.z.boolean(), zod_1.z.enum(['true', 'false'])]).optional(),
    refresh: zod_1.z.union([zod_1.z.boolean(), zod_1.z.enum(['true', 'false'])]).optional(),
});
