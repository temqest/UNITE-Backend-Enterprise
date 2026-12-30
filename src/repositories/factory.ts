import type { SupabaseClient } from '@supabase/supabase-js';
import { getDatabaseConfig } from '../config/database.config';
import { PostgresActivityLogRepository } from './aws-postgres/activity-log.pg.repository';
import { PostgresAnalyticsRepository } from './aws-postgres/analytics.pg.repository';
import { LocalPostgresAuthIdentityProvider } from './aws-postgres/auth-identity.local.provider';
import { PostgresDashboardReadRepository } from './aws-postgres/dashboard-read.pg.repository';
import { PostgresDonorRepository } from './aws-postgres/donor.pg.repository';
import { PostgresEventsRepository } from './aws-postgres/events.pg.repository';
import { PostgresFacilityRegistrationRepository } from './aws-postgres/facility-registration.pg.repository';
import { PostgresInventoryRepository } from './aws-postgres/inventory.pg.repository';
import { PostgresNotificationsRepository } from './aws-postgres/notifications.pg.repository';
import { PostgresPlottingCalendarRepository } from './aws-postgres/plotting-calendar.pg.repository';
import { PostgresRequisitionRepository } from './aws-postgres/requisitions.pg.repository';
import { PostgresSettingsRepository } from './aws-postgres/settings.pg.repository';
import { PostgresStaffRepository } from './aws-postgres/staff.pg.repository';
import { PostgresWaitlistRepository } from './aws-postgres/waitlist.pg.repository';
import { SupabaseActivityLogRepository } from './supabase/activity-log.supabase.repository';
import { SupabaseAnalyticsRepository } from './supabase/analytics.supabase.repository';
import { SupabaseAuthIdentityProvider } from './supabase/auth-identity.supabase.provider';
import { SupabaseFacilityRegistrationRepository } from './supabase/facility-registration.supabase.repository';
import { SupabaseInventoryRepository } from './supabase/inventory.supabase.repository';
import { SupabaseWaitlistRepository } from './supabase/waitlist.supabase.repository';
import type { AnalyticsRepository } from '../models/analytics/types';
import type { RequisitionRepository } from '../models/requisitions/types';
import type {
  ActivityLogRepository,
  AuthIdentityProvider,
  DashboardReadRepository,
  FacilityRegistrationRepository,
  InventoryRepository,
  WaitlistRepository,
} from './types';

function resolveSupabaseClient(supabaseClient?: SupabaseClient): SupabaseClient {
  return (
    supabaseClient ??
    (require('../lib/supabase/supabase.client').supabaseServer as SupabaseClient)
  );
}

export function createWaitlistRepository(supabaseClient?: SupabaseClient): WaitlistRepository {
  const config = getDatabaseConfig();
  if (config.provider === 'aws_postgres') {
    return new PostgresWaitlistRepository();
  }

  return new SupabaseWaitlistRepository(resolveSupabaseClient(supabaseClient));
}

export function createFacilityRegistrationRepository(
  supabaseClient?: SupabaseClient
): FacilityRegistrationRepository {
  const config = getDatabaseConfig();
  if (config.provider === 'aws_postgres') {
    return new PostgresFacilityRegistrationRepository();
  }

  return new SupabaseFacilityRegistrationRepository(resolveSupabaseClient(supabaseClient));
}

export function createAuthIdentityProvider(
  supabaseClient?: SupabaseClient
): AuthIdentityProvider {
  const config = getDatabaseConfig();
  if (config.authProvider === 'local_jwt' || config.provider === 'aws_postgres') {
    return new LocalPostgresAuthIdentityProvider();
  }

  return new SupabaseAuthIdentityProvider(resolveSupabaseClient(supabaseClient));
}

export function createInventoryRepository(supabaseClient?: SupabaseClient): InventoryRepository {
  const config = getDatabaseConfig();
  if (config.provider === 'aws_postgres') {
    return new PostgresInventoryRepository();
  }

  return new SupabaseInventoryRepository(resolveSupabaseClient(supabaseClient));
}

export function createActivityLogRepository(
  supabaseClient?: SupabaseClient
): ActivityLogRepository {
  const config = getDatabaseConfig();
  if (config.provider === 'aws_postgres') {
    return new PostgresActivityLogRepository();
  }

  return new SupabaseActivityLogRepository(resolveSupabaseClient(supabaseClient));
}

export function createDashboardReadRepository(): DashboardReadRepository {
  return new PostgresDashboardReadRepository();
}

export function createAnalyticsRepository(
  supabaseClient?: SupabaseClient
): AnalyticsRepository {
  const config = getDatabaseConfig();
  if (config.provider === 'aws_postgres') {
    return new PostgresAnalyticsRepository();
  }

  return new SupabaseAnalyticsRepository(resolveSupabaseClient(supabaseClient));
}

export function createRequisitionRepository(): RequisitionRepository {
  return new PostgresRequisitionRepository();
}

export function createEventsRepository(): PostgresEventsRepository {
  return new PostgresEventsRepository();
}

export function createPlottingCalendarRepository(): PostgresPlottingCalendarRepository {
  return new PostgresPlottingCalendarRepository();
}

export function createStaffRepository(): PostgresStaffRepository {
  return new PostgresStaffRepository();
}

export function createSettingsRepository(): PostgresSettingsRepository {
  return new PostgresSettingsRepository();
}

export function createNotificationsRepository(): PostgresNotificationsRepository {
  return new PostgresNotificationsRepository();
}

export function createDonorRepository(): PostgresDonorRepository {
  return new PostgresDonorRepository();
}
