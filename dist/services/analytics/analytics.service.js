"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AnalyticsService = void 0;
exports.resolveDateWindow = resolveDateWindow;
const types_1 = require("../../models/inventory/types");
const factory_1 = require("../../repositories/factory");
const inventory_service_1 = require("../inventory/inventory.service");
const EVENT_STATUS_COLORS = {
    completed: '#10b981',
    scheduled: '#2563eb',
    published: '#0ea5e9',
    ongoing: '#8b5cf6',
    plotted: '#6366f1',
    needs_details: '#f59e0b',
    draft: '#94a3b8',
    cancelled: '#ef4444',
};
const EVENT_TYPE_OPTIONS = [
    { value: 'blood_drive', label: 'Blood Drive' },
    { value: 'training', label: 'Training' },
    { value: 'advocacy', label: 'Advocacy' },
    { value: 'assembly', label: 'Assembly' },
];
function resolveDateWindow(dateRange, from, to) {
    const now = new Date();
    const toIso = to ? to.slice(0, 10) : now.toISOString().slice(0, 10);
    if (from) {
        return { fromDate: from.slice(0, 10), toDate: toIso };
    }
    const start = new Date(now);
    switch (dateRange) {
        case 'this_month':
            start.setUTCDate(1);
            break;
        case 'last_3_months':
            start.setUTCMonth(start.getUTCMonth() - 3);
            break;
        case 'this_year':
            start.setUTCMonth(0, 1);
            break;
        case 'last_30_days':
        default:
            start.setUTCDate(start.getUTCDate() - 30);
            break;
    }
    return {
        fromDate: start.toISOString().slice(0, 10),
        toDate: toIso,
    };
}
class AnalyticsService {
    repository;
    constructor(repository = (0, factory_1.createAnalyticsRepository)()) {
        this.repository = repository;
    }
    async getDashboard(orgId, query) {
        const dateRange = query.date_range ?? 'last_30_days';
        const { fromDate, toDate } = resolveDateWindow(dateRange, query.from, query.to);
        const windowQuery = {
            orgId,
            dateRange,
            fromDate,
            toDate,
            eventType: query.event_type,
            coverageAreaId: query.coverage_area_id,
            staffId: query.staff_id,
            bloodType: query.blood_type,
        };
        const raw = await this.repository.fetchDashboardDataset(windowQuery);
        // 1. Events & Performance
        const statusMap = new Map();
        let totalCompleted = 0;
        let withPostEventUpdate = 0;
        let cancelledEvents = 0;
        let totalCollectedUnits = 0;
        let totalTargetUnits = 0;
        const targetVsActual = [];
        const eventsNeedingAction = [];
        for (const e of raw.events) {
            statusMap.set(e.status, (statusMap.get(e.status) ?? 0) + 1);
            if (e.status === 'cancelled') {
                cancelledEvents += 1;
            }
            if (e.status === 'completed') {
                totalCompleted += 1;
                const collected = e.actual_collected_bags ?? 0;
                const target = e.target_units ?? 0;
                totalCollectedUnits += collected;
                totalTargetUnits += target;
                if (e.actual_collected_bags !== null && e.actual_collected_bags !== undefined) {
                    withPostEventUpdate += 1;
                }
                else {
                    eventsNeedingAction.push({
                        id: e.id,
                        name: e.title,
                        date: e.event_date,
                        status: e.status,
                        reason: 'Missing post-event collection report',
                    });
                }
                targetVsActual.push({
                    event_id: e.id,
                    name: e.title,
                    event_type: e.type,
                    area_name: e.area_name ?? undefined,
                    target_units: target,
                    collected_units: collected,
                    achievement_percentage: target > 0 ? Math.round((collected / target) * 100) : 0,
                    donors: e.actual_donors ?? 0,
                    date: e.event_date,
                });
            }
            else if (e.status === 'needs_details') {
                eventsNeedingAction.push({
                    id: e.id,
                    name: e.title,
                    date: e.event_date,
                    status: e.status,
                    reason: 'Missing required event details',
                });
            }
            else if (e.status === 'scheduled' && e.target_units <= 0) {
                eventsNeedingAction.push({
                    id: e.id,
                    name: e.title,
                    date: e.event_date,
                    status: e.status,
                    reason: 'Missing target blood unit goal',
                });
            }
        }
        const sortedPerformance = [...targetVsActual].sort((a, b) => b.collected_units - a.collected_units);
        const topPerformingEvents = sortedPerformance.slice(0, 5);
        const lowestPerformingEvent = sortedPerformance.length > 0 ? sortedPerformance[sortedPerformance.length - 1] : null;
        const missingPostEventUpdate = Math.max(0, totalCompleted - withPostEventUpdate);
        const completionUpdateRate = totalCompleted > 0 ? Math.round((withPostEventUpdate / totalCompleted) * 100) : 0;
        // 2. Collection Performance
        const monthlyCollections = raw.monthlyCollections.map((m) => ({
            month: m.month_label,
            units: m.units,
            target: m.target,
            completed_events: m.completed_events,
        }));
        const highestMonth = monthlyCollections.reduce((best, cur) => (cur.units > best.units ? { month: cur.month, units: cur.units } : best), { month: 'N/A', units: 0 });
        const avgMonthlyUnits = monthlyCollections.length > 0
            ? Math.round(monthlyCollections.reduce((sum, m) => sum + m.units, 0) / monthlyCollections.length)
            : 0;
        let growthPercentage = 0;
        if (monthlyCollections.length >= 2) {
            const prev = monthlyCollections[monthlyCollections.length - 2].units;
            const curr = monthlyCollections[monthlyCollections.length - 1].units;
            if (prev > 0) {
                growthPercentage = Math.round(((curr - prev) / prev) * 100);
            }
            else if (curr > 0) {
                growthPercentage = 100;
            }
        }
        // 3. Inventory Analytics
        const stockByType = new Map(raw.inventoryStock.map((s) => [s.blood_type, s]));
        const bloodTypesToShow = query.blood_type ? [query.blood_type] : [...types_1.BLOOD_TYPES];
        const currentStock = bloodTypesToShow.map((bt) => {
            const row = stockByType.get(bt);
            const quantity = row?.quantity ?? 0;
            const minThreshold = row?.min_threshold ?? 50;
            return {
                blood_type: bt,
                quantity,
                min_threshold: minThreshold,
                status: (0, inventory_service_1.deriveStatus)(quantity, minThreshold),
            };
        });
        const lowStock = currentStock.filter((s) => s.status === 'low');
        const codeRed = currentStock.filter((s) => s.status === 'critical');
        const totalBags = currentStock.reduce((sum, s) => sum + s.quantity, 0);
        const todayIso = new Date().toISOString().slice(0, 10);
        const codeRedEvents = codeRed.map((cr) => ({
            id: `cr-evt-${cr.blood_type}`,
            date: todayIso,
            blood_type: cr.blood_type,
            lowest_units: cr.quantity,
            min_threshold: cr.min_threshold,
            resolved: false,
        }));
        // 4. Coverage Analytics
        const progressByArea = raw.coverageRows
            .map((c) => ({
            area_id: c.area_id,
            area: c.area,
            target: c.target,
            collected: c.collected,
            progress: c.target > 0 ? Math.min(100, Math.round((c.collected / c.target) * 100)) : 0,
            completed_events: c.completed_events,
            upcoming_events: c.upcoming_events,
        }))
            .sort((a, b) => b.progress - a.progress);
        const topPerformingAreas = progressByArea
            .filter((a) => a.progress >= 75 && a.collected > 0)
            .slice(0, 4);
        const areasNeedingAttention = progressByArea.filter((a) => a.target > 0 && (a.progress < 50 || a.collected === 0));
        const avgCoverageProgress = progressByArea.length > 0
            ? Math.round(progressByArea.reduce((sum, a) => sum + a.progress, 0) / progressByArea.length)
            : 0;
        // 5. Staff Analytics
        const staffActivity = raw.staffRows.map((s) => ({
            staff_id: s.staff_id,
            name: s.name,
            role: s.role,
            assigned: s.assigned,
            completed: s.completed,
            pending: Math.max(0, s.assigned - s.completed),
            units: s.units,
            completion_rate: s.assigned > 0 ? Math.round((s.completed / s.assigned) * 100) : 0,
        }));
        const topPerformingStaff = [...staffActivity]
            .filter((s) => s.completed > 0)
            .sort((a, b) => b.units - a.units || b.completion_rate - a.completion_rate)
            .slice(0, 5);
        const staffNeedingFollowUp = [...staffActivity]
            .filter((s) => s.pending > 0)
            .sort((a, b) => b.pending - a.pending)
            .slice(0, 5);
        // 6. Operational Insights & Key Findings
        const insights = [];
        for (const cr of codeRed) {
            insights.push({
                id: `insight-cr-${cr.blood_type}`,
                severity: 'critical',
                category: 'inventory',
                title: `Critical ${cr.blood_type} Stock`,
                description: `${cr.blood_type} has ${cr.quantity} unit(s) remaining (minimum threshold: ${cr.min_threshold}).`,
                action_label: 'Open Inventory',
                action_href: '/dashboard/inventory',
            });
        }
        if (raw.expiringSoon.length > 0) {
            const expiringTotal = raw.expiringSoon.reduce((sum, item) => sum + item.quantity, 0);
            insights.push({
                id: 'insight-expiring-soon',
                severity: 'warning',
                category: 'inventory',
                title: 'Units Expiring Within 7 Days',
                description: `${expiringTotal} blood bag(s) across ${raw.expiringSoon.length} batch(es) are approaching expiry.`,
                action_label: 'Review Batches',
                action_href: '/dashboard/inventory',
            });
        }
        if (missingPostEventUpdate > 0) {
            insights.push({
                id: 'insight-missing-post-event',
                severity: 'warning',
                category: 'events',
                title: 'Completed Drives Missing Collection Data',
                description: `${missingPostEventUpdate} completed event(s) do not have recorded post-event bag counts.`,
                action_label: 'Update Drives',
                action_href: '/dashboard/events',
            });
        }
        for (const area of areasNeedingAttention.slice(0, 3)) {
            insights.push({
                id: `insight-cov-${area.area_id}`,
                severity: 'warning',
                category: 'coverage',
                title: `${area.area} Behind Target`,
                description: `Only ${area.progress}% of target (${area.collected}/${area.target} units) collected in this window.`,
                action_label: 'View Coverage',
                action_href: '/dashboard/coverage-map',
            });
        }
        if (topPerformingEvents.length > 0 && topPerformingEvents[0].achievement_percentage >= 100) {
            const best = topPerformingEvents[0];
            insights.push({
                id: `insight-top-event-${best.event_id}`,
                severity: 'positive',
                category: 'events',
                title: 'Top Performing Blood Drive',
                description: `${best.name} achieved ${best.achievement_percentage}% of its goal (${best.collected_units} units).`,
                action_label: 'View Events',
                action_href: '/dashboard/events',
            });
        }
        const keyFindings = insights.slice(0, 4).map((i) => ({
            type: i.severity,
            title: i.title,
            description: i.description,
        }));
        const filters = {
            date_range: dateRange,
            ...(query.event_type ? { event_type: query.event_type } : {}),
            ...(query.coverage_area_id ? { coverage_area_id: query.coverage_area_id } : {}),
            ...(query.staff_id ? { staff_id: query.staff_id } : {}),
            ...(query.blood_type ? { blood_type: query.blood_type } : {}),
        };
        const totalEvents = raw.events.length;
        const goalAchievementPercentage = totalTargetUnits > 0 ? Math.round((totalCollectedUnits / totalTargetUnits) * 100) : 0;
        const averageUnitsPerEvent = totalCompleted > 0 ? Math.round(totalCollectedUnits / totalCompleted) : 0;
        return {
            filters,
            filter_options: {
                coverage_areas: raw.filterOptions.coverage_areas,
                event_types: EVENT_TYPE_OPTIONS,
                blood_types: types_1.BLOOD_TYPES.map((bt) => ({ value: bt, label: bt })),
                staff: raw.filterOptions.staff,
            },
            summary: {
                total_events: totalEvents,
                completed_events: totalCompleted,
                collected_units: totalCollectedUnits,
                target_units: totalTargetUnits,
                goal_achievement_percentage: goalAchievementPercentage,
                low_stock_alerts: lowStock.length,
                critical_stock_alerts: codeRed.length,
                active_coverage_areas: progressByArea.length,
                average_coverage_progress: avgCoverageProgress,
                average_units_per_event: averageUnitsPerEvent,
                key_findings: keyFindings,
            },
            events: {
                total_events: totalEvents,
                events_by_status: Array.from(statusMap.entries()).map(([status, count]) => ({
                    status,
                    count,
                    color: EVENT_STATUS_COLORS[status] ?? '#64748b',
                })),
                target_vs_actual_by_event: targetVsActual,
                top_performing_events: topPerformingEvents,
                lowest_performing_event: lowestPerformingEvent,
                events_needing_action: eventsNeedingAction,
                event_completion_quality: {
                    total_completed: totalCompleted,
                    with_post_event_update: withPostEventUpdate,
                    missing_post_event_update: missingPostEventUpdate,
                    completion_update_rate: completionUpdateRate,
                    cancelled_events: cancelledEvents,
                },
            },
            collection: {
                total_collected: totalCollectedUnits,
                monthly_collections: monthlyCollections,
                growth_percentage: growthPercentage,
                highest_collection_month: highestMonth,
                average_monthly_units: avgMonthlyUnits,
            },
            inventory: {
                current_stock: currentStock,
                low_stock_blood_types: lowStock,
                code_red_blood_types: codeRed,
                code_red_events: codeRedEvents,
                expiring_soon_units: raw.expiringSoon,
                movement_trend: raw.movementTrend.map((m) => ({
                    month: m.month_label,
                    added: m.added,
                    used: m.used,
                })),
                total_bags: totalBags,
            },
            coverage: {
                progress_by_area: progressByArea,
                top_performing_areas: topPerformingAreas,
                areas_needing_attention: areasNeedingAttention,
            },
            staff: {
                staff_activity: staffActivity,
                top_performing_staff: topPerformingStaff,
                staff_needing_follow_up: staffNeedingFollowUp,
            },
            insights,
            generated_at: new Date().toISOString(),
        };
    }
}
exports.AnalyticsService = AnalyticsService;
