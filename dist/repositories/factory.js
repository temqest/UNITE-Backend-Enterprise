"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createWaitlistRepository = createWaitlistRepository;
exports.createFacilityRegistrationRepository = createFacilityRegistrationRepository;
exports.createAuthIdentityProvider = createAuthIdentityProvider;
const database_config_1 = require("../config/database.config");
const auth_identity_supabase_provider_1 = require("./supabase/auth-identity.supabase.provider");
const facility_registration_supabase_repository_1 = require("./supabase/facility-registration.supabase.repository");
const waitlist_supabase_repository_1 = require("./supabase/waitlist.supabase.repository");
function assertAwsAdapterReady(providerName) {
    throw new Error(`[db-factory] Provider "${providerName}" is configured, but the AWS PostgreSQL / Cognito adapter has not been connected yet. Install "pg" (and AWS SDK if using Cognito) and implement the adapter in src/repositories/aws-postgres/.`);
}
function createWaitlistRepository(supabaseClient) {
    const config = (0, database_config_1.getDatabaseConfig)();
    if (config.provider === 'aws_postgres') {
        assertAwsAdapterReady('aws_postgres');
    }
    const client = supabaseClient ?? require('../lib/supabase/supabase.client').supabaseServer;
    return new waitlist_supabase_repository_1.SupabaseWaitlistRepository(client);
}
function createFacilityRegistrationRepository(supabaseClient) {
    const config = (0, database_config_1.getDatabaseConfig)();
    if (config.provider === 'aws_postgres') {
        assertAwsAdapterReady('aws_postgres');
    }
    const client = supabaseClient ?? require('../lib/supabase/supabase.client').supabaseServer;
    return new facility_registration_supabase_repository_1.SupabaseFacilityRegistrationRepository(client);
}
function createAuthIdentityProvider(supabaseClient) {
    const config = (0, database_config_1.getDatabaseConfig)();
    if (config.authProvider === 'aws_cognito' || config.authProvider === 'local_jwt') {
        assertAwsAdapterReady(config.authProvider);
    }
    const client = supabaseClient ?? require('../lib/supabase/supabase.client').supabaseServer;
    return new auth_identity_supabase_provider_1.SupabaseAuthIdentityProvider(client);
}
