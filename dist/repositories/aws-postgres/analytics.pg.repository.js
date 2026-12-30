"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PostgresAnalyticsRepository = void 0;
const pg_client_1 = require("../../lib/postgres/pg.client");
function toIsoDate(value) {
    if (!value)
        return '';
    if (value instanceof Date)
        return value.toISOString().slice(0, 10);
    const str = String(value);
    return str.length >= 10 ? str.slice(0, 10) : str;
}
class PostgresAnalyticsRepository {
    async fetchDashboardDataset(query) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const eventParams = [query.orgId, query.fromDate, query.toDate];
        const eventFilters = [
            'e.org_id = $1::uuid',
            'e.event_date >= $2::date',
            'e.event_date <= $3::date',
        ];
        if (query.eventType) {
            eventParams.push(query.eventType);
            eventFilters.push(`e.type = $${eventParams.length}`);
        }
        if (query.coverageAreaId) {
            eventParams.push(query.coverageAreaId);
            eventFilters.push(`e.coverage_area_id = $${eventParams.length}::uuid`);
        }
        const staffTableCheck = await pool.query(`SELECT to_regclass('public.event_staff')::text AS exists`);
        const hasEventStaffTable = Boolean(staffTableCheck.rows[0]?.exists);
        if (query.staffId && hasEventStaffTable) {
            eventParams.push(query.staffId);
            eventFilters.push(`EXISTS (SELECT 1 FROM public.event_staff es_filter WHERE es_filter.event_id = e.id AND es_filter.user_id = $${eventParams.length}::uuid)`);
        }
        const eventWhere = eventFilters.join(' AND ');
        const invParams = [query.orgId];
        let invBloodFilter = '';
        if (query.bloodType) {
            invParams.push(query.bloodType);
            invBloodFilter = ` AND bi.blood_type = $${invParams.length}`;
        }
        const txParams = [query.orgId];
        let txBloodFilter = '';
        if (query.bloodType) {
            txParams.push(query.bloodType);
            txBloodFilter = ` AND bit.blood_type = $${txParams.length}`;
        }
        const [eventsRes, monthlyRes, invStockRes, expiringRes, movementRes, coverageRes, coverageOptionsRes, staffOptionsRes, staffRes,] = await Promise.all([
            pool.query(`SELECT
           e.id,
           e.title,
           e.type,
           e.status,
           e.event_date,
           e.actual_collected_bags,
           e.actual_donors,
           e.coverage_area_id,
           COALESCE(
             e.coverage_area_name,
             oca.area_name
           ) AS area_name,
           COALESCE(
             NULLIF(e.extra_data->>'target_donation', '')::integer,
             NULLIF(e.extra_data->>'target_bags', '')::integer,
             0
           ) AS target_units
         FROM public.events e
         LEFT JOIN public.organization_coverage_areas oca
           ON oca.id = e.coverage_area_id
         WHERE ${eventWhere}
         ORDER BY e.event_date DESC
         LIMIT 500`, eventParams),
            pool.query(`SELECT
           to_char(date_trunc('month', e.event_date), 'YYYY-MM') AS month_key,
           to_char(date_trunc('month', e.event_date), 'Mon') AS month_label,
           COALESCE(SUM(CASE WHEN e.status = 'completed' THEN COALESCE(e.actual_collected_bags, 0) ELSE 0 END), 0)::integer AS units,
           COALESCE(SUM(
             COALESCE(
               NULLIF(e.extra_data->>'target_donation', '')::integer,
               NULLIF(e.extra_data->>'target_bags', '')::integer,
               0
             )
           ), 0)::integer AS target,
           COUNT(*) FILTER (WHERE e.status = 'completed')::integer AS completed_events
         FROM public.events e
         WHERE ${eventWhere}
         GROUP BY date_trunc('month', e.event_date)
         ORDER BY date_trunc('month', e.event_date) ASC`, eventParams),
            pool.query(`SELECT
           bi.blood_type,
           COALESCE(SUM(bi.quantity), 0)::integer AS quantity,
           COALESCE(MAX(bit_t.min_threshold), MAX(bi.min_threshold), 50)::integer AS min_threshold
         FROM public.blood_inventory bi
         LEFT JOIN public.blood_inventory_thresholds bit_t
           ON bit_t.org_id = bi.org_id AND bit_t.blood_type = bi.blood_type
         WHERE bi.org_id = $1::uuid ${invBloodFilter}
         GROUP BY bi.blood_type`, invParams),
            pool.query(`SELECT
           bi.blood_type,
           bi.quantity::integer AS quantity,
           bi.expiry_date,
           (bi.expiry_date - CURRENT_DATE)::integer AS days_until_expiry,
           bi.location
         FROM public.blood_inventory bi
         WHERE bi.org_id = $1::uuid
           AND bi.quantity > 0
           AND bi.expiry_date IS NOT NULL
           AND bi.expiry_date >= CURRENT_DATE
           AND bi.expiry_date <= (CURRENT_DATE + INTERVAL '7 days')
           ${invBloodFilter}
         ORDER BY bi.expiry_date ASC
         LIMIT 50`, invParams),
            pool.query(`SELECT
           to_char(date_trunc('month', bit.created_at), 'YYYY-MM') AS month_key,
           to_char(date_trunc('month', bit.created_at), 'Mon') AS month_label,
           COALESCE(SUM(CASE WHEN bit.direction = 'in' THEN bit.quantity ELSE 0 END), 0)::integer AS added,
           COALESCE(SUM(CASE WHEN bit.direction = 'out' THEN bit.quantity ELSE 0 END), 0)::integer AS used
         FROM public.blood_inventory_transactions bit
         WHERE bit.org_id = $1::uuid
           AND bit.created_at >= (CURRENT_DATE - INTERVAL '6 months')
           ${txBloodFilter}
         GROUP BY date_trunc('month', bit.created_at)
         ORDER BY date_trunc('month', bit.created_at) ASC`, txParams),
            pool.query(`SELECT
           oca.id AS area_id,
           oca.area_name AS area,
           COALESCE(oca.target_units, 0)::integer AS target,
           COALESCE(SUM(CASE WHEN e.status = 'completed' THEN COALESCE(e.actual_collected_bags, 0) ELSE 0 END), 0)::integer AS collected,
           COUNT(e.id) FILTER (WHERE e.status = 'completed')::integer AS completed_events,
           COUNT(e.id) FILTER (WHERE e.status IN ('scheduled', 'published', 'plotted', 'needs_details'))::integer AS upcoming_events
         FROM public.organization_coverage_areas oca
         LEFT JOIN public.events e
           ON e.org_id = oca.org_id
           AND e.event_date >= $2::date
           AND e.event_date <= $3::date
           AND (
             e.coverage_area_id = oca.id
             OR (oca.psgc_code IS NOT NULL AND e.coverage_area_psgc_code = oca.psgc_code)
           )
         WHERE oca.org_id = $1::uuid
           AND oca.status = 'active'
           ${query.coverageAreaId ? 'AND oca.id = $4::uuid' : ''}
         GROUP BY oca.id, oca.area_name, oca.target_units
         ORDER BY oca.area_name ASC`, query.coverageAreaId
                ? [query.orgId, query.fromDate, query.toDate, query.coverageAreaId]
                : [query.orgId, query.fromDate, query.toDate]),
            pool.query(`SELECT id, area_name
         FROM public.organization_coverage_areas
         WHERE org_id = $1::uuid AND status = 'active'
         ORDER BY area_name ASC`, [query.orgId]),
            pool.query(`SELECT
           id,
           COALESCE(NULLIF(TRIM(CONCAT(first_name, ' ', last_name)), ''), email) AS full_name
         FROM public.users
         WHERE org_id = $1::uuid AND is_active = TRUE
         ORDER BY full_name ASC
         LIMIT 200`, [query.orgId]),
            hasEventStaffTable
                ? pool.query(`SELECT
               u.id AS staff_id,
               COALESCE(NULLIF(TRIM(CONCAT(u.first_name, ' ', u.last_name)), ''), u.email) AS name,
               COALESCE(u.role->>'type', 'staff') AS role,
               COUNT(es.event_id)::integer AS assigned,
               COUNT(es.event_id) FILTER (WHERE e.status = 'completed')::integer AS completed,
               COALESCE(SUM(CASE WHEN e.status = 'completed' THEN COALESCE(e.actual_collected_bags, 0) ELSE 0 END), 0)::integer AS units
             FROM public.event_staff es
             JOIN public.users u ON u.id = es.user_id
             JOIN public.events e ON e.id = es.event_id
             WHERE es.org_id = $1::uuid
               AND e.event_date >= $2::date
               AND e.event_date <= $3::date
               ${query.staffId ? 'AND u.id = $4::uuid' : ''}
             GROUP BY u.id, u.first_name, u.last_name, u.email, u.role
             ORDER BY units DESC, completed DESC
             LIMIT 100`, query.staffId
                    ? [query.orgId, query.fromDate, query.toDate, query.staffId]
                    : [query.orgId, query.fromDate, query.toDate])
                : Promise.resolve({ rows: [] }),
        ]);
        return {
            events: eventsRes.rows.map((r) => ({
                id: String(r.id),
                title: String(r.title),
                type: String(r.type),
                status: String(r.status),
                event_date: toIsoDate(r.event_date),
                actual_collected_bags: r.actual_collected_bags !== null && r.actual_collected_bags !== undefined
                    ? Number(r.actual_collected_bags)
                    : null,
                actual_donors: r.actual_donors !== null && r.actual_donors !== undefined
                    ? Number(r.actual_donors)
                    : null,
                target_units: Number(r.target_units ?? 0),
                coverage_area_id: r.coverage_area_id ? String(r.coverage_area_id) : null,
                area_name: r.area_name ? String(r.area_name) : null,
            })),
            monthlyCollections: monthlyRes.rows.map((r) => ({
                month_key: String(r.month_key),
                month_label: String(r.month_label),
                units: Number(r.units ?? 0),
                target: Number(r.target ?? 0),
                completed_events: Number(r.completed_events ?? 0),
            })),
            inventoryStock: invStockRes.rows.map((r) => ({
                blood_type: String(r.blood_type),
                quantity: Number(r.quantity ?? 0),
                min_threshold: Number(r.min_threshold ?? 50),
            })),
            expiringSoon: expiringRes.rows.map((r) => ({
                blood_type: String(r.blood_type),
                quantity: Number(r.quantity ?? 0),
                expiry_date: toIsoDate(r.expiry_date),
                days_until_expiry: Number(r.days_until_expiry ?? 0),
                location: r.location ? String(r.location) : null,
            })),
            movementTrend: movementRes.rows.map((r) => ({
                month_key: String(r.month_key),
                month_label: String(r.month_label),
                added: Number(r.added ?? 0),
                used: Number(r.used ?? 0),
            })),
            coverageRows: coverageRes.rows.map((r) => ({
                area_id: String(r.area_id),
                area: String(r.area),
                target: Number(r.target ?? 0),
                collected: Number(r.collected ?? 0),
                completed_events: Number(r.completed_events ?? 0),
                upcoming_events: Number(r.upcoming_events ?? 0),
            })),
            staffRows: staffRes.rows.map((r) => ({
                staff_id: String(r.staff_id),
                name: String(r.name),
                role: String(r.role),
                assigned: Number(r.assigned ?? 0),
                completed: Number(r.completed ?? 0),
                units: Number(r.units ?? 0),
            })),
            filterOptions: {
                coverage_areas: coverageOptionsRes.rows.map((r) => ({
                    value: String(r.id),
                    label: String(r.area_name),
                })),
                staff: staffOptionsRes.rows.map((r) => ({
                    value: String(r.id),
                    label: String(r.full_name),
                })),
            },
        };
    }
}
exports.PostgresAnalyticsRepository = PostgresAnalyticsRepository;
