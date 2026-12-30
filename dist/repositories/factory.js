"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createWaitlistRepository = createWaitlistRepository;
exports.createFacilityRegistrationRepository = createFacilityRegistrationRepository;
exports.createAuthIdentityProvider = createAuthIdentityProvider;
exports.createInventoryRepository = createInventoryRepository;
exports.createActivityLogRepository = createActivityLogRepository;
exports.createDashboardReadRepository = createDashboardReadRepository;
exports.createAnalyticsRepository = createAnalyticsRepository;
exports.createRequisitionRepository = createRequisitionRepository;
exports.createEventsRepository = createEventsRepository;
exports.createPlottingCalendarRepository = createPlottingCalendarRepository;
exports.createStaffRepository = createStaffRepository;
exports.createSettingsRepository = createSettingsRepository;
exports.createNotificationsRepository = createNotificationsRepository;
exports.createDonorRepository = createDonorRepository;
const database_config_1 = require("../config/database.config");
const activity_log_pg_repository_1 = require("./aws-postgres/activity-log.pg.repository");
const analytics_pg_repository_1 = require("./aws-postgres/analytics.pg.repository");
const auth_identity_local_provider_1 = require("./aws-postgres/auth-identity.local.provider");
const dashboard_read_pg_repository_1 = require("./aws-postgres/dashboard-read.pg.repository");
const donor_pg_repository_1 = require("./aws-postgres/donor.pg.repository");
const events_pg_repository_1 = require("./aws-postgres/events.pg.repository");
const facility_registration_pg_repository_1 = require("./aws-postgres/facility-registration.pg.repository");
const inventory_pg_repository_1 = require("./aws-postgres/inventory.pg.repository");
const notifications_pg_repository_1 = require("./aws-postgres/notifications.pg.repository");
const plotting_calendar_pg_repository_1 = require("./aws-postgres/plotting-calendar.pg.repository");
const requisitions_pg_repository_1 = require("./aws-postgres/requisitions.pg.repository");
const settings_pg_repository_1 = require("./aws-postgres/settings.pg.repository");
const staff_pg_repository_1 = require("./aws-postgres/staff.pg.repository");
const waitlist_pg_repository_1 = require("./aws-postgres/waitlist.pg.repository");
const activity_log_supabase_repository_1 = require("./supabase/activity-log.supabase.repository");
const analytics_supabase_repository_1 = require("./supabase/analytics.supabase.repository");
const auth_identity_supabase_provider_1 = require("./supabase/auth-identity.supabase.provider");
const facility_registration_supabase_repository_1 = require("./supabase/facility-registration.supabase.repository");
const inventory_supabase_repository_1 = require("./supabase/inventory.supabase.repository");
const waitlist_supabase_repository_1 = require("./supabase/waitlist.supabase.repository");
function resolveSupabaseClient(supabaseClient) {
    return (supabaseClient ??
        require('../lib/supabase/supabase.client').supabaseServer);
}
function createWaitlistRepository(supabaseClient) {
    const config = (0, database_config_1.getDatabaseConfig)();
    if (config.provider === 'aws_postgres') {
        return new waitlist_pg_repository_1.PostgresWaitlistRepository();
    }
    return new waitlist_supabase_repository_1.SupabaseWaitlistRepository(resolveSupabaseClient(supabaseClient));
}
function createFacilityRegistrationRepository(supabaseClient) {
    const config = (0, database_config_1.getDatabaseConfig)();
    if (config.provider === 'aws_postgres') {
        return new facility_registration_pg_repository_1.PostgresFacilityRegistrationRepository();
    }
    return new facility_registration_supabase_repository_1.SupabaseFacilityRegistrationRepository(resolveSupabaseClient(supabaseClient));
}
function createAuthIdentityProvider(supabaseClient) {
    const config = (0, database_config_1.getDatabaseConfig)();
    if (config.authProvider === 'local_jwt' || config.provider === 'aws_postgres') {
        return new auth_identity_local_provider_1.LocalPostgresAuthIdentityProvider();
    }
    return new auth_identity_supabase_provider_1.SupabaseAuthIdentityProvider(resolveSupabaseClient(supabaseClient));
}
function createInventoryRepository(supabaseClient) {
    const config = (0, database_config_1.getDatabaseConfig)();
    if (config.provider === 'aws_postgres') {
        return new inventory_pg_repository_1.PostgresInventoryRepository();
    }
    return new inventory_supabase_repository_1.SupabaseInventoryRepository(resolveSupabaseClient(supabaseClient));
}
function createActivityLogRepository(supabaseClient) {
    const config = (0, database_config_1.getDatabaseConfig)();
    if (config.provider === 'aws_postgres') {
        return new activity_log_pg_repository_1.PostgresActivityLogRepository();
    }
    return new activity_log_supabase_repository_1.SupabaseActivityLogRepository(resolveSupabaseClient(supabaseClient));
}
function createDashboardReadRepository() {
    return new dashboard_read_pg_repository_1.PostgresDashboardReadRepository();
}
function createAnalyticsRepository(supabaseClient) {
    const config = (0, database_config_1.getDatabaseConfig)();
    if (config.provider === 'aws_postgres') {
        return new analytics_pg_repository_1.PostgresAnalyticsRepository();
    }
    return new analytics_supabase_repository_1.SupabaseAnalyticsRepository(resolveSupabaseClient(supabaseClient));
}
function createRequisitionRepository() {
    return new requisitions_pg_repository_1.PostgresRequisitionRepository();
}
function createEventsRepository() {
    return new events_pg_repository_1.PostgresEventsRepository();
}
function createPlottingCalendarRepository() {
    return new plotting_calendar_pg_repository_1.PostgresPlottingCalendarRepository();
}
function createStaffRepository() {
    return new staff_pg_repository_1.PostgresStaffRepository();
}
function createSettingsRepository() {
    return new settings_pg_repository_1.PostgresSettingsRepository();
}
function createNotificationsRepository() {
    return new notifications_pg_repository_1.PostgresNotificationsRepository();
}
function createDonorRepository() {
    return new donor_pg_repository_1.PostgresDonorRepository();
}
