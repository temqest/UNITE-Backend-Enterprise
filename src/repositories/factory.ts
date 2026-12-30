import type { SupabaseClient } from '@supabase/supabase-js';
import { getDatabaseConfig } from '../config/database.config';
import { PostgresActivityLogRepository } from './aws-postgres/activity-log.pg.repository';
import { LocalPostgresAuthIdentityProvider } from './aws-postgres/auth-identity.local.provider';
import { PostgresDashboardReadRepository } from './aws-postgres/dashboard-read.pg.repository';
import { PostgresFacilityRegistrationRepository } from './aws-postgres/facility-registration.pg.repository';
import { PostgresInventoryRepository } from './aws-postgres/inventory.pg.repository';
import { PostgresWaitlistRepository } from './aws-postgres/waitlist.pg.repository';
import { SupabaseActivityLogRepository } from './supabase/activity-log.supabase.repository';
import { SupabaseAuthIdentityProvider } from './supabase/auth-identity.supabase.provider';
import { SupabaseFacilityRegistrationRepository } from './supabase/facility-registration.supabase.repository';
import { SupabaseInventoryRepository } from './supabase/inventory.supabase.repository';
import { SupabaseWaitlistRepository } from './supabase/waitlist.supabase.repository';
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
