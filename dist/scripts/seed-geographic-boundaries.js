"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const pg_client_1 = require("../lib/postgres/pg.client");
const geo_1 = require("../utils/geo");
const node_vm_1 = __importDefault(require("node:vm"));
const typescript_1 = __importDefault(require("typescript"));
function loadBicolGeographicData() {
    const tsPath = node_path_1.default.resolve(process.cwd(), 'UNITE-Frontend-Test-Enterprise/lib/data/geo/bicol-geographic-data.ts');
    const source = node_fs_1.default.readFileSync(tsPath, 'utf8');
    const transpiled = typescript_1.default.transpileModule(source, {
        compilerOptions: { module: typescript_1.default.ModuleKind.CommonJS, target: typescript_1.default.ScriptTarget.ES2020 },
    });
    const mod = { exports: {} };
    node_vm_1.default.runInNewContext(transpiled.outputText, { module: mod, exports: mod.exports });
    return {
        BICOL_GEOGRAPHIC_DATA: mod.exports.BICOL_GEOGRAPHIC_DATA,
        BICOL_REGION_NAME: mod.exports.BICOL_REGION_NAME,
    };
}
const { BICOL_GEOGRAPHIC_DATA, BICOL_REGION_NAME } = loadBicolGeographicData();
function slugify(value) {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
}
function loadGeoJson(relativePath) {
    const fullPath = node_path_1.default.resolve(process.cwd(), relativePath);
    const raw = node_fs_1.default.readFileSync(fullPath, 'utf8');
    return JSON.parse(raw);
}
async function seedHierarchy() {
    const pool = (0, pg_client_1.getPostgresPool)();
    let provincesSeeded = 0;
    let municipalitiesSeeded = 0;
    for (const province of BICOL_GEOGRAPHIC_DATA) {
        const provCode = (0, geo_1.normalizePsgcCode)(province.psgcCode) ?? slugify(province.name).toUpperCase();
        const existingProv = await pool.query(`SELECT id FROM public.provinces WHERE org_id IS NULL AND lower(code) = lower($1) LIMIT 1`, [provCode]);
        let provinceId;
        if (existingProv.rows.length > 0) {
            provinceId = existingProv.rows[0].id;
            await pool.query(`UPDATE public.provinces SET name = $1, region = $2 WHERE id = $3`, [province.name, BICOL_REGION_NAME, provinceId]);
        }
        else {
            const inserted = await pool.query(`INSERT INTO public.provinces (org_id, name, code, region)
         VALUES (NULL, $1, $2, $3)
         RETURNING id`, [province.name, provCode, BICOL_REGION_NAME]);
            provinceId = inserted.rows[0].id;
        }
        provincesSeeded += 1;
        // Ensure at least one provincial district exists for municipalities FK
        const distCode = `${provCode}-ALL`;
        const existingDist = await pool.query(`SELECT id FROM public.districts WHERE org_id IS NULL AND lower(code) = lower($1) LIMIT 1`, [distCode]);
        let districtId;
        if (existingDist.rows.length > 0) {
            districtId = existingDist.rows[0].id;
        }
        else {
            const insertedDist = await pool.query(`INSERT INTO public.districts (org_id, province_id, name, code)
         VALUES (NULL, $1, $2, $3)
         RETURNING id`, [provinceId, `${province.name} Municipalities`, distCode]);
            districtId = insertedDist.rows[0].id;
        }
        for (const area of province.areas) {
            const muniCode = (0, geo_1.normalizePsgcCode)(area.psgcCode) ??
                `${provCode}-${slugify(area.name).toUpperCase()}`;
            const existingMuni = await pool.query(`SELECT id FROM public.municipalities WHERE org_id IS NULL AND lower(code) = lower($1) LIMIT 1`, [muniCode]);
            if (existingMuni.rows.length > 0) {
                await pool.query(`UPDATE public.municipalities
           SET name = $1, district_id = $2, province_id = $3
           WHERE id = $4`, [area.name, districtId, provinceId, existingMuni.rows[0].id]);
            }
            else {
                await pool.query(`INSERT INTO public.municipalities (org_id, district_id, province_id, name, code)
           VALUES (NULL, $1, $2, $3, $4)`, [districtId, provinceId, area.name, muniCode]);
            }
            municipalitiesSeeded += 1;
        }
    }
    return { provincesSeeded, municipalitiesSeeded };
}
async function seedBoundaries() {
    const pool = (0, pg_client_1.getPostgresPool)();
    const bicol = loadGeoJson('UNITE-Frontend-Test-Enterprise/lib/data/geo/bicol-coverage-areas.json');
    const camsur = loadGeoJson('UNITE-Frontend-Test-Enterprise/lib/data/geo/camarines-sur-coverage.json');
    const orderedFeatures = [
        ...bicol.features.map((feature) => ({ feature, resolution: 'bicol' })),
        ...camsur.features.map((feature) => ({ feature, resolution: 'medres' })),
    ];
    let upserted = 0;
    for (const { feature, resolution } of orderedFeatures) {
        const props = feature.properties;
        const psgc10 = (0, geo_1.normalizePsgcCode)(props.sourcePsgc);
        const psgc9 = (0, geo_1.toNineDigitPsgc)(psgc10);
        const boundaryKey = (props.id || slugify(props.name)).toLowerCase();
        const normalizedName = (0, geo_1.normalizeAreaName)(props.name || props.sourceName);
        const province = props.province || 'Camarines Sur';
        const areaType = props.type || 'municipality';
        const vertexCount = (0, geo_1.countGeometryVertices)(feature.geometry);
        const centroid = (0, geo_1.computeGeometryCentroid)(feature.geometry);
        const metadata = {
            eventType: props.eventType ?? 'community_drive',
            priorityBloodTypes: Array.isArray(props.priorityBloodTypes) ? props.priorityBloodTypes : [],
            sourceGeoLevel: props.sourceGeoLevel ?? null,
        };
        const existing = await pool.query(`SELECT id, resolution
       FROM public.geographic_boundaries
       WHERE ($1::text IS NOT NULL AND psgc_code = $1)
          OR lower(boundary_key) = lower($2)
       LIMIT 1`, [psgc10, boundaryKey]);
        if (existing.rows.length > 0) {
            const row = existing.rows[0];
            // Do not overwrite medres with lowres bicol
            if (row.resolution === 'medres' && resolution === 'bicol') {
                continue;
            }
            await pool.query(`UPDATE public.geographic_boundaries
         SET boundary_key = $1,
             psgc_code = $2,
             psgc_code_9 = $3,
             name = $4,
             source_name = $5,
             normalized_name = $6,
             area_type = $7,
             province = $8,
             region = $9,
             resolution = $10,
             geometry = $11::jsonb,
             centroid_lng = $12,
             centroid_lat = $13,
             vertex_count = $14,
             metadata = $15::jsonb
         WHERE id = $16`, [
                boundaryKey,
                psgc10,
                psgc9,
                props.name,
                props.sourceName ?? props.name,
                normalizedName,
                areaType,
                province,
                BICOL_REGION_NAME,
                resolution,
                JSON.stringify(feature.geometry),
                centroid ? centroid[0] : null,
                centroid ? centroid[1] : null,
                vertexCount,
                JSON.stringify(metadata),
                row.id,
            ]);
        }
        else {
            await pool.query(`INSERT INTO public.geographic_boundaries (
           boundary_key, psgc_code, psgc_code_9, name, source_name, normalized_name,
           area_type, province, region, resolution, geometry,
           centroid_lng, centroid_lat, vertex_count, metadata
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, $14, $15::jsonb)`, [
                boundaryKey,
                psgc10,
                psgc9,
                props.name,
                props.sourceName ?? props.name,
                normalizedName,
                areaType,
                province,
                BICOL_REGION_NAME,
                resolution,
                JSON.stringify(feature.geometry),
                centroid ? centroid[0] : null,
                centroid ? centroid[1] : null,
                vertexCount,
                JSON.stringify(metadata),
            ]);
        }
        upserted += 1;
    }
    return { totalProcessed: orderedFeatures.length, upserted };
}
async function backfillCoverageAreas() {
    const pool = (0, pg_client_1.getPostgresPool)();
    const { rows } = await pool.query(`SELECT id, area_name, psgc_code, province, geometry
     FROM public.organization_coverage_areas`);
    let updatedCount = 0;
    for (const area of rows) {
        const existingVerts = (0, geo_1.countGeometryVertices)(area.geometry);
        if (area.geometry && existingVerts >= 12 && area.psgc_code && area.province) {
            continue;
        }
        const psgc10 = (0, geo_1.normalizePsgcCode)(area.psgc_code);
        const normName = (0, geo_1.normalizeAreaName)(area.area_name);
        const match = await pool.query(`SELECT psgc_code, psgc_code_9, name, province, geometry
       FROM public.geographic_boundaries
       WHERE ($1::text IS NOT NULL AND (psgc_code = $1 OR psgc_code_9 = $2))
          OR normalized_name = $3
       ORDER BY CASE WHEN resolution = 'medres' THEN 0 ELSE 1 END
       LIMIT 1`, [psgc10, (0, geo_1.toNineDigitPsgc)(area.psgc_code), normName]);
        if (match.rows.length === 0)
            continue;
        const boundary = match.rows[0];
        const resolvedPsgc = area.psgc_code || boundary.psgc_code_9 || boundary.psgc_code;
        const resolvedProvince = area.province || boundary.province;
        const normalizedKey = (0, geo_1.normalizeGeoAreaKey)({
            region: null,
            province: resolvedProvince,
            municipality_or_city: area.area_name,
            barangay: null,
        });
        await pool.query(`UPDATE public.organization_coverage_areas
       SET geometry = CASE WHEN $1::jsonb IS NOT NULL THEN $1::jsonb ELSE geometry END,
           psgc_code = COALESCE(psgc_code, $2),
           province = COALESCE(province, $3),
           municipality = COALESCE(municipality, $4),
           normalized_area_key = COALESCE(normalized_area_key, $5)
       WHERE id = $6`, [
            existingVerts < 12 ? JSON.stringify(boundary.geometry) : null,
            resolvedPsgc,
            resolvedProvince,
            area.area_name,
            normalizedKey,
            area.id,
        ]);
        updatedCount += 1;
    }
    return { checked: rows.length, updatedCount };
}
async function main() {
    const hierarchy = await seedHierarchy();
    const boundaries = await seedBoundaries();
    const backfill = await backfillCoverageAreas();
    console.log('[seed-geographic-boundaries] Complete:', {
        hierarchy,
        boundaries,
        backfill,
    });
}
main()
    .catch((error) => {
    console.error('[seed-geographic-boundaries] Failed:', error);
    process.exitCode = 1;
})
    .finally(async () => {
    await (0, pg_client_1.closePostgresPool)();
});
