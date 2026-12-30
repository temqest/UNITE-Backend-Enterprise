process.env.NODE_ENV = 'test';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'dummy-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'dummy-service-role-key';
process.env.BREVO_SMPT_Login = process.env.BREVO_SMPT_Login || 'test-smtp-login';
process.env.BREVO_SMPT_Password = process.env.BREVO_SMPT_Password || 'test-smtp-password';

require('ts-node/register/transpile-only');

const test = require('node:test');
const assert = require('node:assert/strict');

const { validateJoinWaitlist } = require('../src/api/v1/validators/waitlist/waitlist.validator.ts');
const { WaitlistService } = require('../src/services/waitlist/waitlist.service.ts');
const {
  validateRegisterFacility,
  validateReviewFacilityRegistration,
} = require('../src/api/v1/validators/facilities/facility-registration.validator.ts');
const { FacilityRegistrationService } = require('../src/services/facilities/facility-registration.service.ts');
const {
  validateListPublicDonorEventsQuery,
  validateApplyDonorEventBody,
} = require('../src/api/v1/validators/donor/donor.validator.ts');
const { DonorService } = require('../src/services/users/donor.service.ts');
const { getDatabaseConfig } = require('../src/config/database.config.ts');

test('Database config supports switching between supabase and aws_postgres via env', () => {
  const prevDb = process.env.DB_PROVIDER;
  const prevAuth = process.env.AUTH_PROVIDER;
  const prevUrl = process.env.DATABASE_URL;

  try {
    delete process.env.DB_PROVIDER;
    delete process.env.AUTH_PROVIDER;
    const defaultCfg = getDatabaseConfig();
    assert.equal(defaultCfg.provider, 'supabase');
    assert.equal(defaultCfg.authProvider, 'supabase');

    process.env.DB_PROVIDER = 'aws_postgres';
    process.env.DATABASE_URL = 'postgresql://user:pass@rds.example.amazonaws.com:5432/unite';
    const awsCfg = getDatabaseConfig();
    assert.equal(awsCfg.provider, 'aws_postgres');
    assert.equal(awsCfg.authProvider, 'aws_cognito');
    assert.equal(awsCfg.awsPostgres.connectionString, 'postgresql://user:pass@rds.example.amazonaws.com:5432/unite');
    assert.equal(awsCfg.awsPostgres.ssl, true);
  } finally {
    if (prevDb === undefined) delete process.env.DB_PROVIDER;
    else process.env.DB_PROVIDER = prevDb;
    if (prevAuth === undefined) delete process.env.AUTH_PROVIDER;
    else process.env.AUTH_PROVIDER = prevAuth;
    if (prevUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevUrl;
  }
});

test('WaitlistService works with a provider-agnostic WaitlistRepository (AWS-ready)', async () => {
  const customRepo = {
    async insert({ email }) {
      return {
        status: 'created',
        record: { id: `aws-${email}`, created_at: '2026-12-30T00:00:00Z' },
      };
    },
  };
  const svc = new WaitlistService(customRepo);
  const res = await svc.addToWaitlist({ email: 'AWS@Example.com' });
  assert.equal(res.error, undefined);
  assert.equal(res.data.status, 'registered');
  assert.equal(res.data.record.id, 'aws-aws@example.com');
});

// --- Waitlist Tests ---

test('Waitlist validator normalizes email and rejects invalid email or filled honeypot', () => {
  const ok = validateJoinWaitlist({ email: '  Hero@Example.COM ', source: 'web_waitlist', website: '' });
  assert.equal(ok.success, true);
  assert.equal(ok.data.email, 'hero@example.com');

  const invalidEmail = validateJoinWaitlist({ email: 'not-an-email' });
  assert.equal(invalidEmail.success, false);

  const botSubmission = validateJoinWaitlist({ email: 'bot@example.com', website: 'http://spam.test' });
  assert.equal(botSubmission.success, false);
});

test('WaitlistService handles new insert and idempotent duplicate without leaking DB errors', async () => {
  const mockSupabaseNew = {
    from() {
      return {
        insert() {
          return {
            select() {
              return {
                async single() {
                  return { data: { id: 'wl-1', created_at: '2026-12-30T00:00:00Z' }, error: null };
                },
              };
            },
          };
        },
      };
    },
  };

  const svcNew = new WaitlistService(mockSupabaseNew);
  const resNew = await svcNew.addToWaitlist({ email: 'Donor@Example.com' });
  assert.equal(resNew.error, undefined);
  assert.equal(resNew.data.status, 'registered');
  assert.equal(resNew.data.alreadyRegistered, false);

  const mockSupabaseDup = {
    from() {
      return {
        insert() {
          return {
            select() {
              return {
                async single() {
                  return { data: null, error: { code: '23505', message: 'duplicate key' } };
                },
              };
            },
          };
        },
      };
    },
  };

  const svcDup = new WaitlistService(mockSupabaseDup);
  const resDup = await svcDup.addToWaitlist({ email: 'donor@example.com' });
  assert.equal(resDup.error, undefined);
  assert.equal(resDup.data.status, 'registered');
  assert.equal(resDup.data.alreadyRegistered, true);
});

// --- Facility Registration Tests ---

test('Facility registration validator enforces allowed types, password strength, and review reason', () => {
  const valid = validateRegisterFacility({
    facilityName: 'Bicol Medical Center Blood Bank',
    facilityType: 'Hospital',
    representativeName: 'Dr. Maria Santos',
    email: 'bloodbank@bmc.gov.ph',
    password: 'StrongPassword1',
    licenseId: 'DOH-BB-2026-00412',
  });
  assert.equal(valid.success, true);

  const weakPassword = validateRegisterFacility({
    facilityName: 'Test Clinic',
    facilityType: 'Clinic',
    representativeName: 'Jane Doe',
    email: 'clinic@example.org',
    password: 'onlyletters',
    licenseId: 'DOH-001',
  });
  assert.equal(weakPassword.success, false);

  const badType = validateRegisterFacility({
    facilityName: 'Test Org',
    facilityType: 'Pharmacy',
    representativeName: 'Jane Doe',
    email: 'org@example.org',
    password: 'Password123',
    licenseId: 'DOH-002',
  });
  assert.equal(badType.success, false);

  const rejectWithoutReason = validateReviewFacilityRegistration({ decision: 'reject' });
  assert.equal(rejectWithoutReason.success, false);

  const rejectWithReason = validateReviewFacilityRegistration({
    decision: 'reject',
    rejectionReason: 'Accreditation ID could not be verified with DOH.',
  });
  assert.equal(rejectWithReason.success, true);
});

test('FacilityRegistrationService rolls back Supabase Auth user when DB insert fails', async () => {
  let deletedAuthId = null;

  const mockSupabase = {
    auth: {
      admin: {
        async createUser() {
          return { data: { user: { id: 'auth-rollback-1' } }, error: null };
        },
        async deleteUser(id) {
          deletedAuthId = id;
          return { data: {}, error: null };
        },
      },
    },
    from(table) {
      if (table === 'facility_registrations') {
        return {
          select() {
            return {
              ilike() {
                return {
                  in() {
                    return {
                      async maybeSingle() {
                        return { data: null, error: null };
                      },
                    };
                  },
                };
              },
            };
          },
          insert() {
            return {
              select() {
                return {
                  async single() {
                    return { data: null, error: { code: '50000', message: 'db write failure' } };
                  },
                };
              },
            };
          },
        };
      }
      // users table
      return {
        select() {
          return {
            ilike() {
              return {
                async maybeSingle() {
                  return { data: null, error: null };
                },
              };
            },
          };
        },
      };
    },
  };

  const svc = new FacilityRegistrationService(mockSupabase);
  const res = await svc.registerFacility({
    facilityName: 'Naga Blood Center',
    facilityType: 'Blood Center',
    representativeName: 'Dr. Jose Cruz',
    email: 'admin@nagablood.org',
    password: 'StrongPassword1',
    licenseId: 'DOH-BC-2026-991',
  });

  assert.equal(res.data, null);
  assert.equal(res.error.code, 'FACILITY_REGISTRATION_FAILED');
  assert.equal(deletedAuthId, 'auth-rollback-1');
});

// --- Donor Public Events & Registration Tests ---

test('Donor public events validator parses coordinates, availability, and sort modes', () => {
  const ok = validateListPublicDonorEventsQuery({
    search: 'Naga',
    availability: 'open',
    sort: 'nearest',
    lat: '13.6218',
    lng: '123.1948',
    limit: '10',
    offset: '0',
  });
  assert.equal(ok.success, true);
  assert.equal(ok.data.lat, 13.6218);
  assert.equal(ok.data.limit, 10);

  const badCoords = validateListPublicDonorEventsQuery({ lat: '200' });
  assert.equal(badCoords.success, false);

  const validEligibility = validateApplyDonorEventBody({
    eligibility: {
      ageValid: true,
      weightKg: 62,
      lastDonationDate: '2026-01-10',
      feelingWell: true,
      noRecentIllness: true,
      noRecentTattooOrSurgery: true,
    },
  });
  assert.equal(validEligibility.success, true);
});

test('DonorService.listPublicEvents filters, computes distance, sorts nearest, and paginates accurately', async () => {
  const futureDate1 = '2099-05-10';
  const futureDate2 = '2099-05-12';

  const eventsData = [
    {
      id: 'ev-legazpi',
      title: 'Legazpi City Community Drive',
      type: 'blood_drive',
      event_date: futureDate1,
      start_time: '08:00:00',
      end_time: '16:00:00',
      address: 'Legazpi City Hall',
      description: 'Albay drive',
      hosting_organization: 'PRC Albay',
      is_public: true,
      visibility: 'public',
      setup_status: 'complete',
      latitude: 13.1391,
      longitude: 123.7438,
      map_location_label: 'Legazpi City Hall',
      map_address: 'Legazpi City, Albay',
      extra_data: {
        province: 'Albay',
        city: 'Legazpi City',
        max_participants: 20,
        target_donation: 50,
        allow_donor_signup: true,
      },
    },
    {
      id: 'ev-naga',
      title: 'Naga Plaza Blood Drive',
      type: 'blood_drive',
      event_date: futureDate2,
      start_time: '09:00:00',
      end_time: '17:00:00',
      address: 'Plaza Quezon, Naga City',
      description: 'Naga drive',
      hosting_organization: 'PRC Camarines Sur',
      is_public: true,
      visibility: 'public',
      setup_status: 'complete',
      latitude: 13.6218,
      longitude: 123.1948,
      map_location_label: 'Plaza Quezon',
      map_address: 'Naga City, Camarines Sur',
      extra_data: {
        province: 'Camarines Sur',
        city: 'City of Naga',
        max_participants: 10,
        target_donation: 40,
        allow_donor_signup: true,
      },
    },
  ];

  const participantData = [
    { event_id: 'ev-naga', status: 'confirmed' },
    { event_id: 'ev-naga', status: 'applied' },
  ];

  const mockSupabase = {
    from(table) {
      if (table === 'events') {
        const chain = {
          select() { return chain; },
          eq() { return chain; },
          or() { return chain; },
          gte() { return chain; },
          lte() { return chain; },
          order() { return chain; },
          then(resolve) {
            return Promise.resolve({ data: eventsData, error: null }).then(resolve);
          },
        };
        return chain;
      }
      if (table === 'event_participants') {
        const chain = {
          select() { return chain; },
          in() { return chain; },
          neq() { return chain; },
          then(resolve) {
            return Promise.resolve({ data: participantData, error: null }).then(resolve);
          },
        };
        return chain;
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  const svc = new DonorService(mockSupabase);
  const res = await svc.listPublicEvents({
    sort: 'nearest',
    lat: 13.6218,
    lng: 123.1948,
    limit: 1,
    offset: 0,
  });

  assert.equal(res.error, null);
  assert.equal(res.data.pagination.total, 2);
  assert.equal(res.data.pagination.has_more, true);
  assert.equal(res.data.items.length, 1);
  assert.equal(res.data.items[0].id, 'ev-naga');
  assert.equal(res.data.items[0].spots_left, 8);
  assert.equal(res.data.items[0].distance_km, 0);
});

test('DonorService.applyToEventAsDonor generates QR check_in_code and enforces capacity', async () => {
  let insertedRow = null;

  const mockSupabase = {
    from(table) {
      if (table === 'users') {
        return {
          select() {
            return {
              eq() {
                return {
                  async single() {
                    return { data: { id: 'donor-1', role: { type: 'donor' } }, error: null };
                  },
                };
              },
            };
          },
        };
      }
      if (table === 'donor_profiles') {
        return {
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    return { data: { user_id: 'donor-1' }, error: null };
                  },
                };
              },
            };
          },
        };
      }
      if (table === 'events') {
        return {
          select() {
            return {
              eq() {
                return {
                  eq() {
                    return {
                      async single() {
                        return {
                          data: {
                            id: 'ev-1',
                            org_id: 'org-1',
                            title: 'Future Blood Drive',
                            event_date: '2099-08-01',
                            status: 'published',
                            is_public: true,
                            visibility: 'public',
                            extra_data: { max_participants: 5, allow_donor_signup: true },
                          },
                          error: null,
                        };
                      },
                    };
                  },
                };
              },
            };
          },
        };
      }
      if (table === 'event_participants') {
        return {
          select(_cols, opts) {
            if (opts && opts.head) {
              return {
                eq() {
                  return {
                    async neq() {
                      return { count: 2, error: null };
                    },
                  };
                },
              };
            }
            return {
              eq() {
                return {
                  eq() {
                    return {
                      eq() {
                        return {
                          async maybeSingle() {
                            return { data: null, error: null };
                          },
                        };
                      },
                    };
                  },
                };
              },
            };
          },
          insert(payload) {
            insertedRow = { id: 'part-1', ...payload };
            return {
              select() {
                return {
                  async single() {
                    return { data: insertedRow, error: null };
                  },
                };
              },
            };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  const svc = new DonorService(mockSupabase);
  const res = await svc.applyToEventAsDonor('donor-1', 'ev-1', {
    ageValid: true,
    weightKg: 65,
    feelingWell: true,
    noRecentIllness: true,
    noRecentTattooOrSurgery: true,
  });

  assert.equal(res.error, null);
  assert.match(res.data.check_in_code, /^UNITE-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(res.data.status, 'confirmed');
  assert.equal(res.data.eligibility_snapshot.cleared, true);
  assert.equal(res.data.eligibility_snapshot.weight_kg, 65);
});
