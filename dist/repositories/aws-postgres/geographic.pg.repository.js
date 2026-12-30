"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PostgresGeographicRepository = void 0;
const pg_client_1 = require("../../lib/postgres/pg.client");
class PostgresGeographicRepository {
    async listProvinces(params) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const values = [];
        const conditions = [];
        if (params.org_id?.trim()) {
            values.push(params.org_id.trim());
            conditions.push(`(org_id IS NULL OR org_id = $${values.length}::uuid)`);
        }
        else {
            conditions.push(`org_id IS NULL`);
        }
        if (params.region?.trim()) {
            values.push(params.region.trim());
            conditions.push(`region ILIKE $${values.length}`);
        }
        if (params.search?.trim()) {
            values.push(`%${params.search.trim()}%`);
            conditions.push(`(name ILIKE $${values.length} OR code ILIKE $${values.length} OR region ILIKE $${values.length})`);
        }
        let limitOffset = '';
        if (typeof params.limit === 'number') {
            values.push(params.limit);
            limitOffset += ` LIMIT $${values.length}`;
        }
        if (typeof params.offset === 'number') {
            values.push(params.offset);
            limitOffset += ` OFFSET $${values.length}`;
        }
        const res = await pool.query(`SELECT * FROM public.provinces
       WHERE ${conditions.join(' AND ')}
       ORDER BY region ASC, name ASC${limitOffset}`, values);
        return res.rows;
    }
    async getProvinceById(orgId, id) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const values = [id];
        const orgClause = orgId?.trim()
            ? `(org_id IS NULL OR org_id = $2::uuid)`
            : `org_id IS NULL`;
        if (orgId?.trim())
            values.push(orgId.trim());
        const res = await pool.query(`SELECT * FROM public.provinces WHERE id = $1::uuid AND ${orgClause} LIMIT 1`, values);
        return res.rows[0] ?? null;
    }
    async createProvince(input) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const res = await pool.query(`INSERT INTO public.provinces (org_id, name, code, region)
       VALUES ($1, $2, $3, $4)
       RETURNING *`, [input.org_id ?? null, input.name.trim(), input.code.trim().toUpperCase(), input.region.trim()]);
        return res.rows[0];
    }
    async updateProvince(id, input) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const updates = [];
        const values = [id];
        if (input.name !== undefined) {
            values.push(input.name.trim());
            updates.push(`name = $${values.length}`);
        }
        if (input.code !== undefined) {
            values.push(input.code.trim().toUpperCase());
            updates.push(`code = $${values.length}`);
        }
        if (input.region !== undefined) {
            values.push(input.region.trim());
            updates.push(`region = $${values.length}`);
        }
        if (updates.length === 0)
            return this.getProvinceById(undefined, id);
        const res = await pool.query(`UPDATE public.provinces SET ${updates.join(', ')} WHERE id = $1::uuid RETURNING *`, values);
        return res.rows[0] ?? null;
    }
    async deleteProvince(id) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const res = await pool.query(`DELETE FROM public.provinces WHERE id = $1::uuid RETURNING id`, [id]);
        return res.rows.length > 0;
    }
    async listDistricts(params) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const values = [];
        const conditions = [];
        if (params.org_id?.trim()) {
            values.push(params.org_id.trim());
            conditions.push(`(org_id IS NULL OR org_id = $${values.length}::uuid)`);
        }
        else {
            conditions.push(`org_id IS NULL`);
        }
        if (params.province_id?.trim()) {
            values.push(params.province_id.trim());
            conditions.push(`province_id = $${values.length}::uuid`);
        }
        if (params.search?.trim()) {
            values.push(`%${params.search.trim()}%`);
            conditions.push(`(name ILIKE $${values.length} OR code ILIKE $${values.length})`);
        }
        let limitOffset = '';
        if (typeof params.limit === 'number') {
            values.push(params.limit);
            limitOffset += ` LIMIT $${values.length}`;
        }
        if (typeof params.offset === 'number') {
            values.push(params.offset);
            limitOffset += ` OFFSET $${values.length}`;
        }
        const res = await pool.query(`SELECT * FROM public.districts
       WHERE ${conditions.join(' AND ')}
       ORDER BY name ASC${limitOffset}`, values);
        return res.rows;
    }
    async getDistrictById(orgId, id) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const values = [id];
        const orgClause = orgId?.trim()
            ? `(org_id IS NULL OR org_id = $2::uuid)`
            : `org_id IS NULL`;
        if (orgId?.trim())
            values.push(orgId.trim());
        const res = await pool.query(`SELECT * FROM public.districts WHERE id = $1::uuid AND ${orgClause} LIMIT 1`, values);
        return res.rows[0] ?? null;
    }
    async createDistrict(input) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const res = await pool.query(`INSERT INTO public.districts (org_id, province_id, name, code)
       VALUES ($1, $2::uuid, $3, $4)
       RETURNING *`, [input.org_id ?? null, input.province_id, input.name.trim(), input.code.trim().toUpperCase()]);
        return res.rows[0];
    }
    async updateDistrict(id, input) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const updates = [];
        const values = [id];
        if (input.province_id !== undefined) {
            values.push(input.province_id);
            updates.push(`province_id = $${values.length}::uuid`);
        }
        if (input.name !== undefined) {
            values.push(input.name.trim());
            updates.push(`name = $${values.length}`);
        }
        if (input.code !== undefined) {
            values.push(input.code.trim().toUpperCase());
            updates.push(`code = $${values.length}`);
        }
        if (updates.length === 0)
            return this.getDistrictById(undefined, id);
        const res = await pool.query(`UPDATE public.districts SET ${updates.join(', ')} WHERE id = $1::uuid RETURNING *`, values);
        return res.rows[0] ?? null;
    }
    async deleteDistrict(id) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const res = await pool.query(`DELETE FROM public.districts WHERE id = $1::uuid RETURNING id`, [id]);
        return res.rows.length > 0;
    }
    async listMunicipalities(params) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const values = [];
        const conditions = [];
        if (params.org_id?.trim()) {
            values.push(params.org_id.trim());
            conditions.push(`(org_id IS NULL OR org_id = $${values.length}::uuid)`);
        }
        else {
            conditions.push(`org_id IS NULL`);
        }
        if (params.district_id?.trim()) {
            values.push(params.district_id.trim());
            conditions.push(`district_id = $${values.length}::uuid`);
        }
        if (params.province_id?.trim()) {
            values.push(params.province_id.trim());
            conditions.push(`province_id = $${values.length}::uuid`);
        }
        if (params.search?.trim()) {
            values.push(`%${params.search.trim()}%`);
            conditions.push(`(name ILIKE $${values.length} OR code ILIKE $${values.length})`);
        }
        let limitOffset = '';
        if (typeof params.limit === 'number') {
            values.push(params.limit);
            limitOffset += ` LIMIT $${values.length}`;
        }
        if (typeof params.offset === 'number') {
            values.push(params.offset);
            limitOffset += ` OFFSET $${values.length}`;
        }
        const res = await pool.query(`SELECT * FROM public.municipalities
       WHERE ${conditions.join(' AND ')}
       ORDER BY name ASC${limitOffset}`, values);
        return res.rows;
    }
    async getMunicipalityById(orgId, id) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const values = [id];
        const orgClause = orgId?.trim()
            ? `(org_id IS NULL OR org_id = $2::uuid)`
            : `org_id IS NULL`;
        if (orgId?.trim())
            values.push(orgId.trim());
        const res = await pool.query(`SELECT * FROM public.municipalities WHERE id = $1::uuid AND ${orgClause} LIMIT 1`, values);
        return res.rows[0] ?? null;
    }
    async createMunicipality(input) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const res = await pool.query(`INSERT INTO public.municipalities (org_id, district_id, province_id, name, code)
       VALUES ($1, $2::uuid, $3::uuid, $4, $5)
       RETURNING *`, [
            input.org_id ?? null,
            input.district_id,
            input.province_id,
            input.name.trim(),
            input.code.trim().toUpperCase(),
        ]);
        return res.rows[0];
    }
    async updateMunicipality(id, input) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const updates = [];
        const values = [id];
        if (input.district_id !== undefined) {
            values.push(input.district_id);
            updates.push(`district_id = $${values.length}::uuid`);
        }
        if (input.province_id !== undefined) {
            values.push(input.province_id);
            updates.push(`province_id = $${values.length}::uuid`);
        }
        if (input.name !== undefined) {
            values.push(input.name.trim());
            updates.push(`name = $${values.length}`);
        }
        if (input.code !== undefined) {
            values.push(input.code.trim().toUpperCase());
            updates.push(`code = $${values.length}`);
        }
        if (updates.length === 0)
            return this.getMunicipalityById(undefined, id);
        const res = await pool.query(`UPDATE public.municipalities SET ${updates.join(', ')} WHERE id = $1::uuid RETURNING *`, values);
        return res.rows[0] ?? null;
    }
    async deleteMunicipality(id) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const res = await pool.query(`DELETE FROM public.municipalities WHERE id = $1::uuid RETURNING id`, [id]);
        return res.rows.length > 0;
    }
    async searchLocation(params) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const limit = Math.min(Math.max(params.limit ?? 20, 1), 100);
        const term = `%${params.query.trim()}%`;
        const orgId = params.org_id?.trim() || null;
        const res = await pool.query(`SELECT type, id, code, name, province_id, district_id, region
       FROM (
         SELECT 'province'::text AS type, id::text, code, name, NULL::text AS province_id, NULL::text AS district_id, region
         FROM public.provinces
         WHERE ($1::uuid IS NULL AND org_id IS NULL OR org_id IS NULL OR org_id = $1::uuid)
           AND (name ILIKE $2 OR code ILIKE $2 OR region ILIKE $2)
         UNION ALL
         SELECT 'district'::text AS type, id::text, code, name, province_id::text, NULL::text AS district_id, NULL::text AS region
         FROM public.districts
         WHERE ($1::uuid IS NULL AND org_id IS NULL OR org_id IS NULL OR org_id = $1::uuid)
           AND (name ILIKE $2 OR code ILIKE $2)
         UNION ALL
         SELECT 'municipality'::text AS type, id::text, code, name, province_id::text, district_id::text, NULL::text AS region
         FROM public.municipalities
         WHERE ($1::uuid IS NULL AND org_id IS NULL OR org_id IS NULL OR org_id = $1::uuid)
           AND (name ILIKE $2 OR code ILIKE $2)
       ) combined
       ORDER BY name ASC
       LIMIT $3`, [orgId, term, limit]);
        return res.rows;
    }
    async getLocationHierarchy(params) {
        const provinces = await this.listProvinces({
            org_id: params.org_id,
            region: params.region,
        });
        const filteredProvinces = params.province_id
            ? provinces.filter((p) => p.id === params.province_id)
            : provinces;
        if (filteredProvinces.length === 0)
            return [];
        const [districts, municipalities] = await Promise.all([
            this.listDistricts({ org_id: params.org_id }),
            this.listMunicipalities({ org_id: params.org_id }),
        ]);
        const muniByDistrict = new Map();
        for (const m of municipalities) {
            const arr = muniByDistrict.get(m.district_id) ?? [];
            arr.push({ id: m.id, code: m.code, name: m.name });
            muniByDistrict.set(m.district_id, arr);
        }
        const distByProvince = new Map();
        for (const d of districts) {
            const arr = distByProvince.get(d.province_id) ?? [];
            arr.push({
                id: d.id,
                code: d.code,
                name: d.name,
                municipalities: muniByDistrict.get(d.id) ?? [],
            });
            distByProvince.set(d.province_id, arr);
        }
        return filteredProvinces.map((p) => ({
            id: p.id,
            code: p.code,
            name: p.name,
            region: p.region,
            districts: distByProvince.get(p.id) ?? [],
        }));
    }
    async listCoverageOptions(params = {}) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const values = [];
        const conditions = ['1 = 1'];
        if (params.region?.trim()) {
            values.push(params.region.trim());
            conditions.push(`region ILIKE $${values.length}`);
        }
        if (params.province?.trim()) {
            values.push(params.province.trim());
            conditions.push(`province ILIKE $${values.length}`);
        }
        if (params.search?.trim()) {
            values.push(`%${params.search.trim()}%`);
            conditions.push(`(name ILIKE $${values.length} OR province ILIKE $${values.length} OR COALESCE(psgc_code_9, psgc_code, '') ILIKE $${values.length})`);
        }
        const res = await pool.query(`SELECT boundary_key, name, area_type, province, region, psgc_code_9, psgc_code
       FROM public.geographic_boundaries
       WHERE ${conditions.join(' AND ')}
       ORDER BY name ASC`, values);
        return res.rows.map((row) => ({
            id: row.boundary_key,
            name: row.name,
            type: row.area_type,
            provinceName: row.province,
            regionName: row.region,
            psgcCode: row.psgc_code_9 ?? row.psgc_code,
            displayName: `${row.name} — ${row.province} • ${row.region}`,
        }));
    }
    async getBoundariesFeatureCollection(params = {}) {
        const pool = (0, pg_client_1.getPostgresPool)();
        const values = [];
        const conditions = ['1 = 1'];
        if (params.province?.trim()) {
            values.push(params.province.trim());
            conditions.push(`province ILIKE $${values.length}`);
        }
        if (params.search?.trim()) {
            values.push(`%${params.search.trim()}%`);
            conditions.push(`(name ILIKE $${values.length} OR province ILIKE $${values.length} OR COALESCE(psgc_code_9, psgc_code, '') ILIKE $${values.length})`);
        }
        const includeGeometry = params.includeGeometry !== false;
        const res = await pool.query(`SELECT boundary_key, psgc_code, psgc_code_9, name, source_name, area_type,
              province, region, resolution,
              ${includeGeometry ? 'geometry' : 'NULL::jsonb AS geometry'},
              centroid_lng, centroid_lat, metadata
       FROM public.geographic_boundaries
       WHERE ${conditions.join(' AND ')}
       ORDER BY province ASC, name ASC`, values);
        return {
            type: 'FeatureCollection',
            features: res.rows.map((row) => ({
                type: 'Feature',
                properties: {
                    id: row.boundary_key,
                    sourcePsgc: row.psgc_code ? Number(row.psgc_code) : 0,
                    psgcCode: row.psgc_code_9 ?? row.psgc_code,
                    name: row.name,
                    sourceName: row.source_name,
                    type: row.area_type,
                    province: row.province,
                    region: row.region,
                    resolution: row.resolution,
                    centroidLng: row.centroid_lng,
                    centroidLat: row.centroid_lat,
                    eventType: typeof row.metadata?.eventType === 'string'
                        ? row.metadata.eventType
                        : 'community_drive',
                    priorityBloodTypes: Array.isArray(row.metadata?.priorityBloodTypes)
                        ? row.metadata.priorityBloodTypes
                        : [],
                },
                geometry: row.geometry,
            })),
        };
    }
}
exports.PostgresGeographicRepository = PostgresGeographicRepository;
