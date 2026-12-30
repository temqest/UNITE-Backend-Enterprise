"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeGeoAreaKey = normalizeGeoAreaKey;
exports.normalizePsgcCode = normalizePsgcCode;
exports.toNineDigitPsgc = toNineDigitPsgc;
exports.normalizeAreaName = normalizeAreaName;
exports.countGeometryVertices = countGeometryVertices;
exports.computeGeometryCentroid = computeGeometryCentroid;
/**
 * Normalizes geographic area names into a consistent key for matching.
 * Format: region|province|municipality|barangay
 * Example output: "bicol-region|camarines-sur|city-of-iriga|"
 */
function normalizeGeoAreaKey(params) {
    const normalize = (str) => {
        if (!str)
            return '';
        return str
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9]/g, '-')
            .replace(/-+/g, '-')
            .replace(/^-|-$/g, '');
    };
    const region = normalize(params.region);
    const province = normalize(params.province);
    const muni = normalize(params.municipality_or_city);
    const barangay = normalize(params.barangay);
    return `${region}|${province}|${muni}|${barangay}`;
}
/**
 * Normalizes both 9-digit (e.g. "051724000") and 10-digit (e.g. 501724000 / "0501724000")
 * Philippine Standard Geographic Codes into a canonical 10-digit string key.
 */
function normalizePsgcCode(psgc) {
    if (psgc === null || psgc === undefined)
        return null;
    const digits = String(psgc).replace(/\D/g, '');
    if (!digits)
        return null;
    if (digits.length === 10) {
        return digits;
    }
    if (digits.length === 9 && digits.startsWith('50')) {
        return `0${digits}`;
    }
    if (digits.length === 9 && digits.startsWith('05')) {
        return `050${digits.slice(2)}`;
    }
    if (digits.length === 8 && digits.startsWith('5')) {
        return `050${digits.slice(1)}`;
    }
    return digits.padStart(10, '0');
}
/**
 * Converts a canonical 10-digit PSGC (e.g. "0501724000") into the 9-digit format
 * used in bicol-geographic-data.ts (e.g. "051724000").
 */
function toNineDigitPsgc(psgc) {
    const normalized = normalizePsgcCode(psgc);
    if (!normalized)
        return null;
    if (normalized.length === 10 && normalized.startsWith('050')) {
        return `05${normalized.slice(3)}`;
    }
    return normalized;
}
/**
 * Canonicalizes municipality/city names so "City of Naga" === "Naga City",
 * "City of Iriga" === "Iriga City", "Sagñay" === "Sagnay", etc.
 */
function normalizeAreaName(name) {
    if (!name)
        return '';
    let cleaned = name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
    cleaned = cleaned
        .replace(/^city of\s+/i, '')
        .replace(/^municipality of\s+/i, '')
        .replace(/\s+city$/i, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
    return cleaned;
}
function countGeometryVertices(geometry) {
    if (!geometry || !geometry.coordinates)
        return 0;
    let total = 0;
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    for (const polygon of polygons) {
        if (!Array.isArray(polygon))
            continue;
        for (const ring of polygon) {
            if (Array.isArray(ring)) {
                total += ring.length;
            }
        }
    }
    return total;
}
function computeGeometryCentroid(geometry) {
    if (!geometry || !geometry.coordinates)
        return null;
    let west = Number.POSITIVE_INFINITY;
    let south = Number.POSITIVE_INFINITY;
    let east = Number.NEGATIVE_INFINITY;
    let north = Number.NEGATIVE_INFINITY;
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    for (const polygon of polygons) {
        if (!Array.isArray(polygon))
            continue;
        for (const ring of polygon) {
            if (!Array.isArray(ring))
                continue;
            for (const coord of ring) {
                if (!Array.isArray(coord) || coord.length < 2)
                    continue;
                const [lng, lat] = coord;
                if (typeof lng === 'number' && typeof lat === 'number' && Number.isFinite(lng) && Number.isFinite(lat)) {
                    if (lng < west)
                        west = lng;
                    if (lng > east)
                        east = lng;
                    if (lat < south)
                        south = lat;
                    if (lat > north)
                        north = lat;
                }
            }
        }
    }
    if (!Number.isFinite(west) || !Number.isFinite(south) || !Number.isFinite(east) || !Number.isFinite(north)) {
        return null;
    }
    return [(west + east) / 2, (south + north) / 2];
}
