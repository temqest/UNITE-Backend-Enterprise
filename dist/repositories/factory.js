"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createWaitlistRepository = createWaitlistRepository;
exports.createFacilityRegistrationRepository = createFacilityRegistrationRepository;
exports.createAuthIdentityProvider = createAuthIdentityProvider;
const database_config_1 = require("../config/database.config");
const auth_identity_local_provider_1 = require("./aws-postgres/auth-identity.local.provider");
const facility_registration_pg_repository_1 = require("./aws-postgres/facility-registration.pg.repository");
const waitlist_pg_repository_1 = require("./aws-postgres/waitlist.pg.repository");
const auth_identity_supabase_provider_1 = require("./supabase/auth-identity.supabase.provider");
const facility_registration_supabase_repository_1 = require("./supabase/facility-registration.supabase.repository");
const waitlist_supabase_repository_1 = require("./supabase/waitlist.supabase.repository");
function createWaitlistRepository(supabaseClient) {
    const config = (0, database_config_1.getDatabaseConfig)();
    if (config.provider === 'aws_postgres') {
        return new waitlist_pg_repository_1.PostgresWaitlistRepository();
    }
    const client = supabaseClient ?? require('../lib/supabase/supabase.client').supabaseServer;
    return new waitlist_supabase_repository_1.SupabaseWaitlistRepository(client);
}
function createFacilityRegistrationRepository(supabaseClient) {
    const config = (0, database_config_1.getDatabaseConfig)();
    if (config.provider === 'aws_postgres') {
        return new facility_registration_pg_repository_1.PostgresFacilityRegistrationRepository();
    }
    const client = supabaseClient ?? require('../lib/supabase/supabase.client').supabaseServer;
    return new facility_registration_supabase_repository_1.SupabaseFacilityRegistrationRepository(client);
}
function createAuthIdentityProvider(supabaseClient) {
    const config = (0, database_config_1.getDatabaseConfig)();
    if (config.authProvider === 'local_jwt' || config.provider === 'aws_postgres') {
        return new auth_identity_local_provider_1.LocalPostgresAuthIdentityProvider();
    }
    const client = supabaseClient ?? require('../lib/supabase/supabase.client').supabaseServer;
    return new auth_identity_supabase_provider_1.SupabaseAuthIdentityProvider(client);
}
