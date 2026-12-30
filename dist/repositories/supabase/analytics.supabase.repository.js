"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SupabaseAnalyticsRepository = void 0;
class SupabaseAnalyticsRepository {
    supabase;
    constructor(supabase) {
        this.supabase = supabase;
    }
    async fetchDashboardDataset(query) {
        let eventsReq = this.supabase
            .from('events')
            .select('id, title, type, status, event_date, actual_collected_bags, actual_donors, extra_data, coverage_area_id, coverage_area_name')
            .eq('org_id', query.orgId)
            .gte('event_date', query.fromDate)
            .lte('event_date', query.toDate)
            .order('event_date', { ascending: false })
            .limit(500);
        if (query.eventType)
            eventsReq = eventsReq.eq('type', query.eventType);
        if (query.coverageAreaId)
            eventsReq = eventsReq.eq('coverage_area_id', query.coverageAreaId);
        let invReq = this.supabase
            .from('blood_inventory')
            .select('blood_type, quantity, min_threshold, expiry_date, location')
            .eq('org_id', query.orgId);
        if (query.bloodType)
            invReq = invReq.eq('blood_type', query.bloodType);
        const sixMonthsAgo = new Date();
        sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
        let txReq = this.supabase
            .from('blood_inventory_transactions')
            .select('blood_type, direction, quantity, created_at')
            .eq('org_id', query.orgId)
            .gte('created_at', sixMonthsAgo.toISOString());
        if (query.bloodType)
            txReq = txReq.eq('blood_type', query.bloodType);
        const [eventsRes, invRes, threshRes, txRes, areasRes, usersRes, staffRes] = await Promise.all([
            eventsReq,
            invReq,
            this.supabase
                .from('blood_inventory_thresholds')
                .select('blood_type, min_threshold')
                .eq('org_id', query.orgId),
            txReq,
            this.supabase
                .from('organization_coverage_areas')
                .select('id, area_name, target_units, psgc_code')
                .eq('org_id', query.orgId)
                .eq('status', 'active'),
            this.supabase
                .from('users')
                .select('id, first_name, last_name, email, role')
                .eq('org_id', query.orgId)
                .eq('is_active', true)
                .limit(200),
            this.supabase
                .from('event_staff')
                .select('user_id, event_id, events!inner(status, actual_collected_bags, event_date)')
                .eq('org_id', query.orgId),
        ]);
        const events = (eventsRes.data ?? []).map((e) => {
            const extra = e.extra_data ?? {};
            const target = Number(extra.target_donation ?? extra.target_bags ?? 0) || 0;
            return {
                id: String(e.id),
                title: String(e.title ?? ''),
                type: String(e.type ?? 'blood_drive'),
                status: String(e.status ?? 'draft'),
                event_date: String(e.event_date ?? '').slice(0, 10),
                actual_collected_bags: e.actual_collected_bags !== null && e.actual_collected_bags !== undefined
                    ? Number(e.actual_collected_bags)
                    : null,
                actual_donors: e.actual_donors !== null && e.actual_donors !== undefined
                    ? Number(e.actual_donors)
                    : null,
                target_units: target,
                coverage_area_id: e.coverage_area_id ? String(e.coverage_area_id) : null,
                area_name: e.coverage_area_name ? String(e.coverage_area_name) : null,
            };
        });
        const monthlyMap = new Map();
        for (const e of events) {
            if (!e.event_date)
                continue;
            const d = new Date(`${e.event_date}T00:00:00Z`);
            const key = e.event_date.slice(0, 7);
            const label = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
            const cur = monthlyMap.get(key) ?? {
                month_key: key,
                month_label: label,
                units: 0,
                target: 0,
                completed_events: 0,
            };
            cur.target += e.target_units;
            if (e.status === 'completed') {
                cur.units += e.actual_collected_bags ?? 0;
                cur.completed_events += 1;
            }
            monthlyMap.set(key, cur);
        }
        const customThresholds = new Map();
        for (const row of (threshRes.data ?? [])) {
            customThresholds.set(String(row.blood_type), Number(row.min_threshold ?? 50));
        }
        const stockMap = new Map();
        const today = new Date();
        const todayIso = today.toISOString().slice(0, 10);
        const soon7 = new Date(today);
        soon7.setDate(soon7.getDate() + 7);
        const soon7Iso = soon7.toISOString().slice(0, 10);
        const expiringSoon = [];
        for (const row of (invRes.data ?? [])) {
            const bt = String(row.blood_type);
            const qty = Number(row.quantity ?? 0);
            const thresh = customThresholds.get(bt) ?? Number(row.min_threshold ?? 50);
            const cur = stockMap.get(bt) ?? { blood_type: bt, quantity: 0, min_threshold: thresh };
            cur.quantity += qty;
            cur.min_threshold = Math.max(cur.min_threshold, thresh);
            stockMap.set(bt, cur);
            const exp = row.expiry_date ? String(row.expiry_date).slice(0, 10) : '';
            if (qty > 0 && exp && exp >= todayIso && exp <= soon7Iso) {
                const diffDays = Math.max(0, Math.ceil((new Date(`${exp}T00:00:00Z`).getTime() - today.getTime()) / 86_400_000));
                expiringSoon.push({
                    blood_type: bt,
                    quantity: qty,
                    expiry_date: exp,
                    days_until_expiry: diffDays,
                    location: row.location ? String(row.location) : null,
                });
            }
        }
        const moveMap = new Map();
        for (const tx of (txRes.data ?? [])) {
            const d = new Date(String(tx.created_at));
            const key = d.toISOString().slice(0, 7);
            const label = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
            const cur = moveMap.get(key) ?? { month_key: key, month_label: label, added: 0, used: 0 };
            if (tx.direction === 'in')
                cur.added += Number(tx.quantity ?? 0);
            else
                cur.used += Number(tx.quantity ?? 0);
            moveMap.set(key, cur);
        }
        const areas = (areasRes.data ?? []);
        const coverageRows = areas
            .filter((a) => !query.coverageAreaId || String(a.id) === query.coverageAreaId)
            .map((a) => {
            const areaId = String(a.id);
            let collected = 0;
            let completed_events = 0;
            let upcoming_events = 0;
            for (const e of events) {
                if (e.coverage_area_id === areaId) {
                    if (e.status === 'completed') {
                        collected += e.actual_collected_bags ?? 0;
                        completed_events += 1;
                    }
                    else if (['scheduled', 'published', 'plotted', 'needs_details'].includes(e.status)) {
                        upcoming_events += 1;
                    }
                }
            }
            return {
                area_id: areaId,
                area: String(a.area_name),
                target: Number(a.target_units ?? 0),
                collected,
                completed_events,
                upcoming_events,
            };
        });
        const userMap = new Map();
        for (const u of (usersRes.data ?? [])) {
            const fullName = `${String(u.first_name ?? '')} ${String(u.last_name ?? '')}`.trim() || String(u.email ?? 'Staff');
            const roleObj = u.role;
            userMap.set(String(u.id), { name: fullName, role: roleObj?.type ?? 'staff' });
        }
        const staffMap = new Map();
        for (const s of (staffRes.data ?? [])) {
            const uid = String(s.user_id);
            if (query.staffId && uid !== query.staffId)
                continue;
            const ev = s.events;
            if (!ev || (ev.event_date && (ev.event_date < query.fromDate || ev.event_date > query.toDate))) {
                continue;
            }
            const userInfo = userMap.get(uid) ?? { name: 'Staff Member', role: 'staff' };
            const cur = staffMap.get(uid) ?? {
                staff_id: uid,
                name: userInfo.name,
                role: userInfo.role,
                assigned: 0,
                completed: 0,
                units: 0,
            };
            cur.assigned += 1;
            if (ev.status === 'completed') {
                cur.completed += 1;
                cur.units += Number(ev.actual_collected_bags ?? 0);
            }
            staffMap.set(uid, cur);
        }
        return {
            events,
            monthlyCollections: Array.from(monthlyMap.values()).sort((a, b) => a.month_key.localeCompare(b.month_key)),
            inventoryStock: Array.from(stockMap.values()),
            expiringSoon: expiringSoon.sort((a, b) => a.expiry_date.localeCompare(b.expiry_date)),
            movementTrend: Array.from(moveMap.values()).sort((a, b) => a.month_key.localeCompare(b.month_key)),
            coverageRows,
            staffRows: Array.from(staffMap.values()),
            filterOptions: {
                coverage_areas: areas.map((a) => ({ value: String(a.id), label: String(a.area_name) })),
                staff: Array.from(userMap.entries()).map(([id, info]) => ({ value: id, label: info.name })),
            },
        };
    }
}
exports.SupabaseAnalyticsRepository = SupabaseAnalyticsRepository;
