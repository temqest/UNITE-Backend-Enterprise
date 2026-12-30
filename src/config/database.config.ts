export type DatabaseProvider = 'supabase' | 'aws_postgres';
export type AuthProvider = 'supabase' | 'aws_cognito' | 'local_jwt';
export type EmailVerificationMode = 'silent_approve' | 'otp';

export interface DatabaseConfig {
  provider: DatabaseProvider;
  authProvider: AuthProvider;
  emailVerificationMode: EmailVerificationMode;
  awsPostgres: {
    connectionString?: string;
    host?: string;
    port: number;
    database?: string;
    user?: string;
    password?: string;
    ssl: boolean;
    poolMax: number;
    idleTimeoutMs: number;
    connectionTimeoutMs: number;
  };
  supabase: {
    url?: string;
    hasServiceRoleKey: boolean;
  };
}

function readEnv(name: string): string | undefined {
  const val = process.env[name];
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
}

function readInt(name: string, fallback: number): number {
  const raw = readEnv(name);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getDatabaseConfig(): DatabaseConfig {
  const rawDbProvider = (readEnv('DB_PROVIDER') ?? 'supabase').toLowerCase();
  const provider: DatabaseProvider =
    rawDbProvider === 'aws_postgres' || rawDbProvider === 'aws' || rawDbProvider === 'postgres'
      ? 'aws_postgres'
      : 'supabase';

  const rawAuthProvider = (readEnv('AUTH_PROVIDER') ?? (provider === 'aws_postgres' ? 'aws_cognito' : 'supabase')).toLowerCase();
  const authProvider: AuthProvider =
    rawAuthProvider === 'aws_cognito' || rawAuthProvider === 'cognito'
      ? 'aws_cognito'
      : rawAuthProvider === 'local_jwt' || rawAuthProvider === 'jwt'
        ? 'local_jwt'
        : 'supabase';

  const sslMode = (readEnv('PGSSLMODE') ?? 'require').toLowerCase();
  const rawVerificationMode = (readEnv('EMAIL_VERIFICATION_MODE') ?? 'silent_approve').toLowerCase();
  const emailVerificationMode: EmailVerificationMode =
    rawVerificationMode === 'otp' ? 'otp' : 'silent_approve';

  return {
    provider,
    authProvider,
    emailVerificationMode,
    awsPostgres: {
      connectionString: readEnv('DATABASE_URL') ?? readEnv('AWS_RDS_DATABASE_URL'),
      host: readEnv('PGHOST') ?? readEnv('AWS_RDS_HOST'),
      port: readInt('PGPORT', 5432),
      database: readEnv('PGDATABASE') ?? readEnv('AWS_RDS_DATABASE'),
      user: readEnv('PGUSER') ?? readEnv('AWS_RDS_USER'),
      password: readEnv('PGPASSWORD') ?? readEnv('AWS_RDS_PASSWORD'),
      ssl: sslMode !== 'disable',
      poolMax: readInt('DB_POOL_MAX', 10),
      idleTimeoutMs: readInt('DB_IDLE_TIMEOUT_MS', 30000),
      connectionTimeoutMs: readInt('DB_CONNECTION_TIMEOUT_MS', 5000),
    },
    supabase: {
      url: readEnv('SUPABASE_URL'),
      hasServiceRoleKey: Boolean(
        readEnv('SUPABASE_SERVICE_ROLE_KEY') ??
          readEnv('SUPABSE_SERVICE_ROLE_KEY') ??
          readEnv('SUPABASE_SECRET_KEY')
      ),
    },
  };
}
