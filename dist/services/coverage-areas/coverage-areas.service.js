"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.coverageAreasService = exports.CoverageAreasService = void 0;
const database_config_1 = require("../../config/database.config");
const supabase_client_1 = require("../../lib/supabase/supabase.client");
const async_handler_1 = require("../../lib/async-handler");
const coverage_areas_pg_repository_1 = require("../../repositories/aws-postgres/coverage-areas.pg.repository");
const geo_1 = require("../../utils/geo");
const activity_log_service_1 = require("../activity-logs/activity-log.service");
class CoverageAreasService {
    pgRepo = new coverage_areas_pg_repository_1.PostgresCoverageAreasRepository();
    isPostgres() {
        return (0, database_config_1.getDatabaseConfig)().provider === 'aws_postgres';
    }
    async listCoverageAreas(orgId, filters) {
        if (this.isPostgres()) {
            return this.pgRepo.listCoverageAreas(orgId, filters);
        }
        let query = supabase_client_1.supabaseServer.from('organization_coverage_areas').select('*').eq('org_id', orgId);
        if (filters.status) {
            query = query.eq('status', filters.status);
        }
        if (filters.area_type) {
            query = query.eq('area_type', filters.area_type);
        }
        if (filters.search) {
            query = query.ilike('area_name', `%${filters.search}%`);
        }
        const { data, error } = await query.order('area_name', { ascending: true });
        if (error) {
            throw new async_handler_1.ApiError(500, 'COVERAGE_AREA_FETCH_FAILED', error.message);
        }
        return await this.aggregateCoverageData(orgId, data);
    }
    async getCoverageArea(id, orgId) {
        if (this.isPostgres()) {
            const area = await this.pgRepo.getCoverageAreaById(id, orgId);
            if (!area) {
                throw new async_handler_1.ApiError(404, 'COVERAGE_AREA_NOT_FOUND', 'Coverage area not found or you do not have permission.');
            }
            return area;
        }
        const { data, error } = await supabase_client_1.supabaseServer
            .from('organization_coverage_areas')
            .select('*')
            .eq('id', id)
            .eq('org_id', orgId)
            .single();
        if (error || !data) {
            throw new async_handler_1.ApiError(404, 'COVERAGE_AREA_NOT_FOUND', 'Coverage area not found or you do not have permission.');
        }
        const aggregated = await this.aggregateCoverageData(orgId, [data]);
        return aggregated[0];
    }
    async createCoverageArea(orgId, userId, payload) {
        if (this.isPostgres()) {
            const incomingVerts = (0, geo_1.countGeometryVertices)(payload.geometry);
            const shouldResolveBoundary = !payload.geometry || incomingVerts < 12 || !payload.psgc_code || !payload.province;
            const resolved = shouldResolveBoundary
                ? await this.pgRepo.resolveBoundary({
                    boundaryKey: payload.boundary_key,
                    psgcCode: payload.psgc_code,
                    name: payload.municipality || payload.area_name,
                    province: payload.province,
                })
                : null;
            const resolvedGeometry = resolved && (!payload.geometry || incomingVerts < 12)
                ? resolved.geometry
                : (payload.geometry ?? null);
            const resolvedPsgc = payload.psgc_code || resolved?.psgc_code_9 || resolved?.psgc_code || null;
            const resolvedProvince = payload.province || resolved?.province || null;
            const resolvedMunicipality = payload.municipality || resolved?.name || payload.area_name;
            const normalized_area_key = (payload.normalized_area_key ??
                (0, geo_1.normalizeGeoAreaKey)({
                    region: null,
                    province: resolvedProvince,
                    municipality_or_city: resolvedMunicipality,
                    barangay: payload.barangay,
                })) ||
                null;
            const created = await this.pgRepo.createCoverageArea(orgId, userId, {
                area_name: payload.area_name,
                area_type: payload.area_type,
                status: payload.status ?? 'active',
                psgc_code: resolvedPsgc,
                geometry: resolvedGeometry,
                province: resolvedProvince,
                municipality: resolvedMunicipality,
                barangay: payload.barangay ?? null,
                normalized_area_key,
                target_units: payload.target_units ?? 0,
                target_donors: payload.target_donors ?? 0,
                collected_units: payload.collected_units ?? 0,
                donor_count: payload.donor_count ?? 0,
                successful_donations: payload.successful_donations ?? 0,
                deferred_donors: payload.deferred_donors ?? 0,
                upcoming_events_count: payload.upcoming_events_count ?? 0,
                last_campaign_date: payload.last_campaign_date ?? null,
                notes: payload.notes ?? null,
            });
            await this.pgRepo.reconcileEventsForCoverageArea(orgId, created);
            const aggregated = await this.pgRepo.getCoverageAreaById(created.id, orgId);
            activity_log_service_1.ActivityLogService.recordActivityLog({
                orgId,
                actorUserId: userId,
                action: 'coverage_area.created',
                entityType: 'coverage_area',
                entityId: created.id,
                entityLabel: created.area_name,
                description: `Created coverage area "${created.area_name}".`,
                metadata: {
                    area_name: created.area_name,
                    province: resolvedProvince,
                },
            });
            return aggregated ?? created;
        }
        const normalized_area_key = (payload.normalized_area_key ??
            (0, geo_1.normalizeGeoAreaKey)({
                region: null,
                province: payload.province,
                municipality_or_city: payload.municipality || payload.area_name,
                barangay: payload.barangay,
            })) ||
            null;
        const { data, error } = await supabase_client_1.supabaseServer
            .from('organization_coverage_areas')
            .insert({
            ...payload,
            normalized_area_key,
            org_id: orgId,
            created_by: userId,
            updated_by: userId,
        })
            .select()
            .single();
        if (error) {
            throw new async_handler_1.ApiError(500, 'COVERAGE_AREA_CREATE_FAILED', error.message);
        }
        await this.reconcileEventsForCoverageArea(orgId, data);
        const aggregated = await this.aggregateCoverageData(orgId, [data]);
        activity_log_service_1.ActivityLogService.recordActivityLog({
            orgId,
            actorUserId: userId,
            action: 'coverage_area.created',
            entityType: 'coverage_area',
            entityId: data.id,
            entityLabel: data.area_name,
            description: `Created coverage area "${data.area_name}".`,
            metadata: {
                area_name: data.area_name,
                province: data.province,
            },
        });
        return aggregated[0];
    }
    async updateCoverageArea(id, orgId, userId, payload) {
        const existing = await this.getCoverageArea(id, orgId);
        if (this.isPostgres()) {
            const updatePatch = { ...payload };
            delete updatePatch.boundary_key;
            const incomingVerts = (0, geo_1.countGeometryVertices)(payload.geometry);
            const existingVerts = (0, geo_1.countGeometryVertices)(existing.geometry);
            if ((payload.geometry && incomingVerts < 12) || (!payload.geometry && existingVerts < 12)) {
                const resolved = await this.pgRepo.resolveBoundary({
                    boundaryKey: payload.boundary_key,
                    psgcCode: payload.psgc_code ?? existing.psgc_code,
                    name: payload.municipality || payload.area_name || existing.area_name,
                    province: payload.province ?? existing.province,
                });
                if (resolved) {
                    updatePatch.geometry = resolved.geometry;
                    if (!updatePatch.psgc_code && !existing.psgc_code) {
                        updatePatch.psgc_code = resolved.psgc_code_9 ?? resolved.psgc_code;
                    }
                    if (!updatePatch.province && !existing.province) {
                        updatePatch.province = resolved.province;
                    }
                }
            }
            if (payload.province || payload.municipality || payload.area_name) {
                updatePatch.normalized_area_key =
                    (payload.normalized_area_key ??
                        (0, geo_1.normalizeGeoAreaKey)({
                            region: null,
                            province: updatePatch.province ?? existing.province,
                            municipality_or_city: updatePatch.municipality ||
                                updatePatch.area_name ||
                                existing.area_name,
                            barangay: updatePatch.barangay ?? existing.barangay,
                        })) ||
                        null;
            }
            const updated = await this.pgRepo.updateCoverageArea(id, orgId, userId, updatePatch);
            if (!updated) {
                throw new async_handler_1.ApiError(404, 'COVERAGE_AREA_NOT_FOUND', 'Coverage area not found or you do not have permission.');
            }
            await this.pgRepo.reconcileEventsForCoverageArea(orgId, updated);
            const aggregated = await this.pgRepo.getCoverageAreaById(id, orgId);
            activity_log_service_1.ActivityLogService.recordActivityLog({
                orgId,
                actorUserId: userId,
                action: 'coverage_area.updated',
                entityType: 'coverage_area',
                entityId: updated.id,
                entityLabel: updated.area_name,
                description: `Updated coverage area "${updated.area_name}".`,
                metadata: {
                    area_name: updated.area_name,
                    status: payload.status,
                },
            });
            return aggregated ?? updated;
        }
        const normalized_area_key = (payload.normalized_area_key ??
            (0, geo_1.normalizeGeoAreaKey)({
                region: null,
                province: payload.province,
                municipality_or_city: payload.municipality || payload.area_name,
                barangay: payload.barangay,
            })) ||
            null;
        const { data, error } = await supabase_client_1.supabaseServer.from('organization_coverage_areas')
            .update({
            ...payload,
            ...(payload.province || payload.municipality || payload.area_name ? { normalized_area_key } : {}),
            updated_by: userId,
        })
            .eq('id', id)
            .eq('org_id', orgId)
            .select()
            .single();
        if (error) {
            throw new async_handler_1.ApiError(500, 'COVERAGE_AREA_UPDATE_FAILED', error.message);
        }
        await this.reconcileEventsForCoverageArea(orgId, data);
        const aggregated = await this.aggregateCoverageData(orgId, [data]);
        activity_log_service_1.ActivityLogService.recordActivityLog({
            orgId,
            actorUserId: userId,
            action: 'coverage_area.updated',
            entityType: 'coverage_area',
            entityId: data.id,
            entityLabel: data.area_name,
            description: `Updated coverage area "${data.area_name}".`,
            metadata: {
                area_name: data.area_name,
                status: payload.status,
            },
        });
        return aggregated[0];
    }
    async deleteCoverageArea(id, orgId) {
        await this.getCoverageArea(id, orgId);
        if (this.isPostgres()) {
            const deleted = await this.pgRepo.deleteCoverageArea(id, orgId);
            if (!deleted) {
                throw new async_handler_1.ApiError(404, 'COVERAGE_AREA_NOT_FOUND', 'Coverage area not found or you do not have permission.');
            }
            activity_log_service_1.ActivityLogService.recordActivityLog({
                orgId,
                action: 'coverage_area.deleted',
                entityType: 'coverage_area',
                entityId: id,
                description: `Deleted coverage area ID: ${id}.`,
            });
            return { success: true };
        }
        const { error } = await supabase_client_1.supabaseServer
            .from('organization_coverage_areas')
            .delete()
            .eq('id', id)
            .eq('org_id', orgId);
        if (error) {
            throw new async_handler_1.ApiError(500, 'COVERAGE_AREA_DELETE_FAILED', error.message);
        }
        activity_log_service_1.ActivityLogService.recordActivityLog({
            orgId,
            action: 'coverage_area.deleted',
            entityType: 'coverage_area',
            entityId: id,
            description: `Deleted coverage area ID: ${id}.`,
        });
        return { success: true };
    }
    async reconcileEventsForCoverageArea(orgId, coverageArea) {
        if (this.isPostgres()) {
            return this.pgRepo.reconcileEventsForCoverageArea(orgId, coverageArea);
        }
        const { data: unlinkedEvents, error: fetchError } = await supabase_client_1.supabaseServer
            .from('events')
            .select('id, title, address, coverage_area_psgc_code, coverage_area_normalized_key, extra_data')
            .eq('org_id', orgId)
            .is('coverage_area_id', null);
        if (fetchError || !unlinkedEvents || unlinkedEvents.length === 0) {
            return 0;
        }
        const baseAreaName = (coverageArea.area_name || '')
            .toLowerCase()
            .replace(/city of|municipality of|province of/g, '')
            .trim();
        const eventsToUpdate = [];
        for (const e of unlinkedEvents) {
            let isMatch = false;
            if (coverageArea.psgc_code && e.coverage_area_psgc_code === coverageArea.psgc_code) {
                isMatch = true;
            }
            else if (coverageArea.normalized_area_key &&
                e.coverage_area_normalized_key === coverageArea.normalized_area_key &&
                e.coverage_area_normalized_key !== '|||') {
                isMatch = true;
            }
            else if (baseAreaName.length > 2) {
                const eTitle = (e.title || '').toLowerCase();
                const eAddress = (e.address || '').toLowerCase();
                const eLoc = (e.extra_data?.location || '').toLowerCase();
                const eMuni = (e.extra_data?.municipality || '').toLowerCase();
                if (eTitle.includes(baseAreaName) ||
                    eAddress.includes(baseAreaName) ||
                    eLoc.includes(baseAreaName) ||
                    eMuni.includes(baseAreaName)) {
                    isMatch = true;
                }
            }
            if (isMatch) {
                eventsToUpdate.push(e.id);
            }
        }
        if (eventsToUpdate.length === 0) {
            return 0;
        }
        const { error: updateError } = await supabase_client_1.supabaseServer.from('events')
            .update({ coverage_area_id: coverageArea.id })
            .in('id', eventsToUpdate);
        if (updateError) {
            console.error('Failed to reconcile events for coverage area:', updateError);
            return 0;
        }
        return eventsToUpdate.length;
    }
    async aggregateCoverageData(orgId, coverageAreas) {
        if (coverageAreas.length === 0)
            return [];
        const { data: events, error } = await supabase_client_1.supabaseServer
            .from('events')
            .select('id, title, address, coverage_area_id, coverage_area_psgc_code, coverage_area_normalized_key, status, actual_collected_bags, actual_donors, wastage_units, type, extra_data')
            .eq('org_id', orgId)
            .in('status', ['completed', 'published', 'scheduled', 'ongoing', 'plotted']);
        if (error || !events) {
            console.error('Failed to fetch events for aggregation:', error);
            return coverageAreas;
        }
        const rawEvents = events;
        const completedEvents = rawEvents.filter((e) => e.status === 'completed');
        const upcomingEvents = rawEvents.filter((e) => ['published', 'scheduled', 'ongoing', 'plotted'].includes(e.status));
        return coverageAreas.map((area) => {
            const baseAreaName = (area.area_name || '')
                .toLowerCase()
                .replace(/city of|municipality of|province of/g, '')
                .trim();
            const isMatch = (e) => {
                if (e.coverage_area_id === area.id)
                    return true;
                if (area.psgc_code && e.coverage_area_psgc_code === area.psgc_code)
                    return true;
                if (area.normalized_area_key &&
                    e.coverage_area_normalized_key === area.normalized_area_key &&
                    e.coverage_area_normalized_key !== '|||') {
                    return true;
                }
                if (!e.coverage_area_id) {
                    const eTitle = (e.title || '').toLowerCase();
                    const eAddress = (e.address || '').toLowerCase();
                    const eLoc = (e.extra_data?.location || '').toLowerCase();
                    const eMuni = (e.extra_data?.municipality || '').toLowerCase();
                    if (baseAreaName.length > 2 &&
                        (eTitle.includes(baseAreaName) ||
                            eAddress.includes(baseAreaName) ||
                            eLoc.includes(baseAreaName) ||
                            eMuni.includes(baseAreaName))) {
                        return true;
                    }
                }
                return false;
            };
            const areaCompletedEvents = completedEvents.filter(isMatch);
            const areaUpcomingEvents = upcomingEvents.filter(isMatch);
            const collected_units = areaCompletedEvents.reduce((sum, e) => sum + (e.actual_collected_bags || 0), 0);
            const donor_count = areaCompletedEvents.reduce((sum, e) => sum + (e.actual_donors || 0), 0);
            const successful_donations = areaCompletedEvents.reduce((sum, e) => {
                const extra = e.extra_data;
                return sum + (extra?.successful_donations || e.actual_collected_bags || 0);
            }, 0);
            const deferred_donors = areaCompletedEvents.reduce((sum, e) => {
                const extra = e.extra_data;
                return sum + (extra?.deferred_donors || 0);
            }, 0);
            return {
                ...area,
                collected_units,
                donor_count,
                successful_donations,
                deferred_donors,
                upcoming_events_count: areaUpcomingEvents.length,
            };
        });
    }
}
exports.CoverageAreasService = CoverageAreasService;
exports.coverageAreasService = new CoverageAreasService();
