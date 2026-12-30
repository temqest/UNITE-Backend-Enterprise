import type { SupabaseClient } from '@supabase/supabase-js';
import { getDatabaseConfig } from '../config/database.config';
import { SupabaseAuthIdentityProvider } from './supabase/auth-identity.supabase.provider';
import { SupabaseFacilityRegistrationRepository } from './supabase/facility-registration.supabase.repository';
import { SupabaseWaitlistRepository } from './supabase/waitlist.supabase.repository';
import type {
  AuthIdentityProvider,
  FacilityRegistrationRepository,
  WaitlistRepository,
} from './types';

function assertAwsAdapterReady(providerName: string): never {
  throw new Error(
    `[db-factory] Provider "${providerName}" is configured, but the AWS PostgreSQL / Cognito adapter has not been connected yet. Install "pg" (and AWS SDK if using Cognito) and implement the adapter in src/repositories/aws-postgres/.`
  );
}

export function createWaitlistRepository(supabaseClient?: SupabaseClient): WaitlistRepository {
  const config = getDatabaseConfig();
  if (config.provider === 'aws_postgres') {
    assertAwsAdapterReady('aws_postgres');
  }

  const client = supabaseClient ?? (require('../lib/supabase/supabase.client').supabaseServer as SupabaseClient);
  return new SupabaseWaitlistRepository(client);
}

export function createFacilityRegistrationRepository(
  supabaseClient?: SupabaseClient
): FacilityRegistrationRepository {
  const config = getDatabaseConfig();
  if (config.provider === 'aws_postgres') {
    assertAwsAdapterReady('aws_postgres');
  }

  const client = supabaseClient ?? (require('../lib/supabase/supabase.client').supabaseServer as SupabaseClient);
  return new SupabaseFacilityRegistrationRepository(client);
}

export function createAuthIdentityProvider(
  supabaseClient?: SupabaseClient
): AuthIdentityProvider {
  const config = getDatabaseConfig();
  if (config.authProvider === 'aws_cognito' || config.authProvider === 'local_jwt') {
    assertAwsAdapterReady(config.authProvider);
  }

  const client = supabaseClient ?? (require('../lib/supabase/supabase.client').supabaseServer as SupabaseClient);
  return new SupabaseAuthIdentityProvider(client);
}
