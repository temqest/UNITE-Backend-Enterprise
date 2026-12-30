process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'dummy-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'dummy-service-role-key';

require('ts-node/register/transpile-only');

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createCoverageAreaSchema,
  updateCoverageAreaSchema,
  coverageAreaIdParamSchema,
} = require('../src/api/v1/validators/coverage-areas/coverage-areas.validators.ts');
const {
  boundariesQuerySchema,
  coverageOptionsQuerySchema,
} = require('../src/api/v1/validators/geographic/province.validator.ts');
const {
  normalizePsgcCode,
  toNineDigitPsgc,
  normalizeAreaName,
  countGeometryVertices,
  computeGeometryCentroid,
} = require('../src/utils/geo.ts');

test('Geo PSGC and name normalization handles 9-digit and 10-digit Bicol codes', () => {
  assert.equal(normalizePsgcCode('051724000'), '0501724000');
  assert.equal(normalizePsgcCode(501724000), '0501724000');
  assert.equal(normalizePsgcCode('0501724000'), '0501724000');
  assert.equal(toNineDigitPsgc('0501724000'), '051724000');
  assert.equal(normalizeAreaName('City of Naga'), 'naga');
  assert.equal(normalizeAreaName('Naga City'), 'naga');
  assert.equal(normalizeAreaName('Sagñay'), 'sagnay');
});

test('Geometry vertex count and centroid calculation work for Polygons', () => {
  const poly = {
    type: 'Polygon',
    coordinates: [
      [
        [123.1, 13.6],
        [123.2, 13.6],
        [123.2, 13.7],
        [123.1, 13.7],
        [123.1, 13.6],
      ],
    ],
  };
  assert.equal(countGeometryVertices(poly), 5);
  const centroid = computeGeometryCentroid(poly);
  assert.ok(centroid);
  assert.ok(Math.abs(centroid[0] - 123.15) < 1e-6);
  assert.ok(Math.abs(centroid[1] - 13.65) < 1e-6);
});

test('Coverage area validators enforce strict GeoJSON bounds, PSGC format, and non-negative targets', () => {
  const valid = createCoverageAreaSchema.safeParse({
    area_name: 'City of Naga',
    area_type: 'city',
    status: 'active',
    psgc_code: '051724000',
    boundary_key: 'naga-city',
    target_units: 120,
    target_donors: 150,
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [123.15, 13.60],
          [123.22, 13.60],
          [123.22, 13.66],
          [123.15, 13.60],
        ],
      ],
    },
  });
  assert.equal(valid.success, true);

  const invalidCoords = createCoverageAreaSchema.safeParse({
    area_name: 'City of Naga',
    area_type: 'city',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [200, 13.6],
          [123.22, 13.6],
          [123.22, 13.66],
          [200, 13.6],
        ],
      ],
    },
  });
  assert.equal(invalidCoords.success, false);

  const invalidTarget = updateCoverageAreaSchema.safeParse({
    target_units: -5,
  });
  assert.equal(invalidTarget.success, false);

  const invalidPsgc = createCoverageAreaSchema.safeParse({
    area_name: 'Test',
    area_type: 'municipality',
    psgc_code: 'ABC123!',
  });
  assert.equal(invalidPsgc.success, false);

  assert.equal(coverageAreaIdParamSchema.safeParse({ id: 'not-a-uuid' }).success, false);
  assert.equal(
    coverageAreaIdParamSchema.safeParse({ id: '550e8400-e29b-41d4-a716-446655440000' }).success,
    true
  );
});

test('Geographic options and boundaries query schemas parse filters safely', () => {
  const opts = coverageOptionsQuerySchema.safeParse({ province: 'Camarines Sur', search: 'Naga' });
  assert.equal(opts.success, true);

  const bounds = boundariesQuerySchema.safeParse({ include_geometry: 'false' });
  assert.equal(bounds.success, true);
  assert.equal(bounds.data.include_geometry, false);
});
