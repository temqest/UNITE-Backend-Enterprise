import type { SupabaseClient } from '@supabase/supabase-js';
import { getDatabaseConfig } from '../config/database.config';
import { LocalPostgresAuthIdentityProvider } from './aws-postgres/auth-identity.local.provider';
import { PostgresFacilityRegistrationRepository } from './aws-postgres/facility-registration.pg.repository';
import { PostgresWaitlistRepository } from './aws-postgres/waitlist.pg.repository';
import { SupabaseAuthIdentityProvider } from './supabase/auth-identity.supabase.provider';
import { SupabaseFacilityRegistrationRepository } from './supabase/facility-registration.supabase.repository';
import { SupabaseWaitlistRepository } from './supabase/waitlist.supabase.repository';
import type {
  AuthIdentityProvider,
  FacilityRegistrationRepository,
  WaitlistRepository,
} from './types';

export function createWaitlistRepository(supabaseClient?: SupabaseClient): WaitlistRepository {
  const config = getDatabaseConfig();
  if (config.provider === 'aws_postgres') {
    return new PostgresWaitlistRepository();
  }

  const client = supabaseClient ?? (require('../lib/supabase/supabase.client').supabaseServer as SupabaseClient);
  return new SupabaseWaitlistRepository(client);
}

export function createFacilityRegistrationRepository(
  supabaseClient?: SupabaseClient
): FacilityRegistrationRepository {
  const config = getDatabaseConfig();
  if (config.provider === 'aws_postgres') {
    return new PostgresFacilityRegistrationRepository();
  }

  const client = supabaseClient ?? (require('../lib/supabase/supabase.client').supabaseServer as SupabaseClient);
  return new SupabaseFacilityRegistrationRepository(client);
}

export function createAuthIdentityProvider(
  supabaseClient?: SupabaseClient
): AuthIdentityProvider {
  const config = getDatabaseConfig();
  if (config.authProvider === 'local_jwt' || config.provider === 'aws_postgres') {
    return new LocalPostgresAuthIdentityProvider();
  }

  const client = supabaseClient ?? (require('../lib/supabase/supabase.client').supabaseServer as SupabaseClient);
  return new SupabaseAuthIdentityProvider(client);
}
